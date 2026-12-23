"use client";
import { useEffect, useRef, useState } from "react";
import { QRCodeCanvas, QRCodeSVG } from "qrcode.react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { useI18n, type Lang } from "@/lib/i18n";
import { useDocTitle } from "@/components/useDocTitle";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CheckIcon, CopyIcon, DownloadIcon, MessageIcon, PhoneIcon, PrinterIcon, StarIcon, StarsRow } from "@/components/icons";
import LogoEditor from "./LogoEditor";
import WhatsAppReply from "./WhatsAppReply";
import ImpactStats from "./ImpactStats";
import GoogleLinkEditor from "./GoogleLinkEditor";
import PageLangSetting from "./PageLangSetting";
import GoogleConnectCard, { type GoogleConn } from "./GoogleConnectCard";
import GoogleReviews from "./GoogleReviews";
import type { GoogleBanner } from "@/lib/google-status";
import ClampedMessage from "./ClampedMessage";
import { FEEDBACK_PAGE, type FeedbackCounts, type Stats } from "./stats";
import { isAuthExpiredError } from "@/lib/auth";
import ErrorLine, { type ErrKey } from "./ErrorLine";
import { dialNumber, telHref, toE164 } from "@/lib/phone";
import { makeSlug } from "@/lib/slug";
import { countsAfterRemove, countsAfterResolve, isResolved, isSilent, isUnread, mergeOlderUnread, mergeServerFeedback, withOlderUnread } from "@/lib/feedback-sync";
import { feedbackView, isSortOrder, isStarFilter, STAR_VALUES, type SortOrder, type StarFilter } from "@/lib/feedback-list";

type Biz = { id: string; name: string; slug: string; google_review_url: string | null; logo_url: string | null; default_lang?: Lang | null };
type Item = { id: string; rating: number; message: string | null; contact: string | null; status: string; created_at: string };
type Tab = "unread" | "resolved" | "all";

const LEAVE_MS = 320; // durata animației de colaps (aceeași ca în globals.css)
const FLASH_MS = 1800; // cât stă afișat „Copiat ✓” / „Salvat ✓”
export const NAME_MAX = 80; // aceeași limită ca businesses_name_len (migrarea 006)
const SLUG_TRIES = 3;     // slug deja folosit (23505): încă o încercare cu alt sufix


// Data și ora (ex. „16 Dec 2026 · 14:32”), în fus orar fix, ca serverul și browserul să afișeze la fel.
// Ora ajută proprietarul să-și amintească ce client a fost.
const TZ = "Europe/Bucharest";
const fmtDateTime = (d: string, locale: string) => {
  const x = new Date(d);
  const date = x.toLocaleDateString(locale, { timeZone: TZ, day: "numeric", month: "short", year: "numeric" });
  const time = x.toLocaleTimeString(locale, { timeZone: TZ, hour: "2-digit", minute: "2-digit", hour12: false });
  return `${date} · ${time}`;
};

// Categorii disjuncte (isSilent / isUnread / isResolved din lib/feedback-sync.ts), ca numerele din file
// să se adune: necitite + rezolvate + fără mesaj = toate
const tone = (r: number) => (r >= 4 ? "good" : r === 3 ? "mid" : "bad");
const avgTone = (a: number) => (a >= 4 ? "good" : a >= 3 ? "mid" : "bad");

// Stare temporară (ex. „Copiat ✓”) care revine singură după FLASH_MS
function useFlash() {
  const [on, setOn] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const flash = () => {
    setOn(true);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setOn(false), FLASH_MS);
  };
  return [on, flash] as const;
}

export default function DashboardClient({ business, initialItems, olderUnread, origin, stats, counts: serverCounts, google, googleBanner }: {
  business: Biz | null; initialItems: Item[]; olderUnread: Item[]; origin: string; stats: Stats | null; counts: FeedbackCounts | null;
  google: GoogleConn | null; googleBanner: GoogleBanner | null;
}) {
  const { t } = useI18n();
  useDocTitle(t.docTitle.dashboard);
  const sb = supabaseBrowser();
  const router = useRouter();
  const [biz, setBiz] = useState(business);
  // Deconectare Google reușită: cardul și panoul de recenzii trec împreună (aceeași randare) la starea deconectată.
  // Datele de pe server se reîmprospătează în fundal (pentru `invited`); un răspuns întârziat care încă spune
  // „conectat” (ex. de la o sincronizare pornită înainte) e ignorat. Reconectarea e o navigare completă → stare nouă.
  const [gDisconnected, setGDisconnected] = useState(false);
  const gconn: GoogleConn | null = gDisconnected && google?.state === "connected" ? { state: "disconnected", invited: true } : google;
  // Odată ce serverul confirmă deconectarea, datele lui sunt din nou sursa (o reconectare din alt tab se vede la următoarea încărcare)
  useEffect(() => { if (gDisconnected && google?.state !== "connected") setGDisconnected(false); }, [gDisconnected, google]);
  const [items, setItems] = useState(initialItems);
  // Necititele mai vechi decât lista încărcată (lib/feedback-sync.ts); `pool` = tot ce avem, fără dubluri
  const [older, setOlder] = useState(olderUnread);
  const pool = withOlderUnread(items, older);
  // Numerele de pe server (toate rândurile); null = n-au putut fi citite → numărăm lista încărcată
  const [srvCounts, setSrvCounts] = useState(serverCounts);
  const [hasMore, setHasMore] = useState(serverCounts ? serverCounts.all > initialItems.length : initialItems.length >= FEEDBACK_PAGE);
  const [loadingMore, setLoadingMore] = useState(false);
  // Lista la zi pentru acțiunile care se termină mai târziu (nu cea din randarea în care au pornit)
  const itemsRef = useRef(items);
  const olderRef = useRef(older);
  useEffect(() => { itemsRef.current = items; olderRef.current = older; }, [items, older]);
  const findRow = (id: string) => itemsRef.current.find((i) => i.id === id) ?? olderRef.current.find((i) => i.id === id);
  // O singură cerere în curs pe rând (Rezolvat / Șterge): un ref, fiindcă un dublu-clic vine înaintea randării
  const inFlight = useRef(new Set<string>());
  const removed = useRef(new Set<string>());
  // Date noi de la server (router.refresh() după o sincronizare Google): le îmbinăm cu lista locală
  const serverItems = useRef(initialItems);
  useEffect(() => {
    if (serverItems.current === initialItems) return;
    serverItems.current = initialItems;
    const m = mergeServerFeedback({ local: itemsRef.current, fresh: initialItems, counts: serverCounts, removed: removed.current, pageSize: FEEDBACK_PAGE, hadMore: hasMore });
    const o = mergeOlderUnread({ local: withOlderUnread(itemsRef.current, olderRef.current), fresh: olderUnread, counts: m.counts, removed: removed.current });
    setItems(m.items);
    setOlder(o.items);
    setSrvCounts(o.counts);
    setHasMore(m.hasMore);
  }, [initialItems, olderUnread, serverCounts, hasMore]);
  const [confirmDel, setConfirmDel] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [err, setErr] = useState<ErrKey | "">("");
  const [listErr, setListErr] = useState<ErrKey | "">("");
  const [creating, setCreating] = useState(false);
  const [copied, flashCopied] = useFlash();
  const [invited, flashInvited] = useFlash();
  const [copyErr, setCopyErr] = useState(false);
  const [tab, setTab] = useState<Tab>("unread");
  // Filtrul pe stele și sortarea rămân la schimbarea filei; pagina revine la 1 (vezi pickTab / setStars / setSort)
  const [stars, setStars] = useState<StarFilter>("all");
  const [sort, setSort] = useState<SortOrder>("newest");
  const [page, setPage] = useState(1);
  const listCardRef = useRef<HTMLDivElement>(null);
  const [leaving, setLeaving] = useState<Set<string>>(new Set());
  const urlRef = useRef<HTMLInputElement>(null);
  const qrRef = useRef<HTMLCanvasElement>(null);

  // Gardă „busy”: dublu-click sau Enter repetat nu pot crea două afaceri
  async function create(e?: React.FormEvent) {
    e?.preventDefault();
    if (creating || !name.trim()) return;
    setErr("");
    setCreating(true);
    try {
      const { data: { user } } = await sb.auth.getUser();
      if (!user) return setErr("sessionExpired");
      for (let i = 0; i < SLUG_TRIES; i++) {
        const { data, error } = await sb.from("businesses")
          .insert({ owner_id: user.id, name: name.trim().slice(0, NAME_MAX), slug: makeSlug(name) }).select().single();
        if (!error) return setBiz(data);
        // O afacere pe cont (migrarea 011, businesses_owner_id_key): dacă alt tab a creat-o deja, o arătăm pe aceea
        if (error.code === "23505" && /businesses_owner_id_key/.test(`${error.message} ${error.details ?? ""}`)) {
          const { data: existing } = await sb.from("businesses").select("*").order("created_at").limit(1).maybeSingle();
          if (existing) return setBiz(existing);
        }
        if (error.code === "23505" && i < SLUG_TRIES - 1) continue;
        console.error("business_create", error.code, error.message);
        return setErr(isAuthExpiredError(error) ? "sessionExpired" : "createError");
      }
    } catch (e) {
      console.error("business_create", e);
      setErr("createError");
    } finally {
      setCreating(false);
    }
  }

  // true doar dacă textul chiar a ajuns în clipboard; altfel arătăm o eroare, nu „Copiat ✓”
  async function copyText(text: string): Promise<boolean> {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fallback pentru browsere fără Clipboard API (ex. HTTP pe rețeaua locală)
      try {
        const ta = document.createElement("textarea");
        ta.value = text; ta.setAttribute("readonly", ""); ta.style.position = "fixed"; ta.style.opacity = "0";
        document.body.appendChild(ta); ta.select();
        const ok = document.execCommand("copy");
        ta.remove();
        return ok;
      } catch {
        return false;
      }
    }
  }
  async function copyLink() {
    const ok = await copyText(urlRef.current?.value ?? "");
    setCopyErr(!ok);
    if (ok) flashCopied(); else urlRef.current?.select(); // linkul rămâne selectat pentru copiere manuală
  }
  async function copyInvite() {
    if (!biz) return;
    const ok = await copyText(t.inviteMsg(biz.name, `${origin}/r/${biz.slug}`));
    setCopyErr(!ok);
    if (ok) flashInvited();
  }

  function downloadQr() {
    const canvas = qrRef.current;
    if (!canvas || !biz) return;
    const a = document.createElement("a");
    a.href = canvas.toDataURL("image/png");
    a.download = `qr-${biz.slug}.png`;
    a.click();
  }

  // Ștergere definitivă (2 pași), ex. la cererea clientului de a-i șterge mesajul / telefonul.
  // Politica „owner delete” vine din migrarea 010; fără ea (sau fără sesiune) RLS șterge 0 rânduri.
  async function remove(id: string) {
    if (inFlight.current.has(id)) return;
    inFlight.current.add(id);
    setListErr("");
    setConfirmDel(null);
    setLeaving((s) => new Set(s).add(id));
    const started = Date.now();
    let fail: ErrKey | "" = "";
    try {
      const { data, error } = await sb.from("feedback").delete().eq("id", id).select("id");
      if (error) { console.error("feedback_delete", error.code, error.message); fail = isAuthExpiredError(error) ? "sessionExpired" : "deleteError"; }
      else if (!data?.length) fail = "deleteError";
    } catch (e) {
      console.error("feedback_delete", e);
      fail = "deleteError";
    }
    const done = () => {
      setLeaving((s) => { const n = new Set(s); n.delete(id); return n; });
      if (!fail) {
        const gone = findRow(id);
        removed.current.add(id);
        setItems((l) => l.filter((i) => i.id !== id));
        setOlder((l) => l.filter((i) => i.id !== id));
        setSrvCounts((c) => c && countsAfterRemove(c, gone));
      }
      inFlight.current.delete(id);
    };
    if (fail) { setListErr(fail); return done(); }
    setTimeout(done, Math.max(0, LEAVE_MS - (Date.now() - started)));
  }

  async function resolve(id: string) {
    if (inFlight.current.has(id)) return;
    inFlight.current.add(id);
    setListErr("");
    const collapse = tab === "unread"; // în „Toate” elementul rămâne, doar își schimbă starea
    if (collapse) setLeaving((s) => new Set(s).add(id));
    const started = Date.now();
    // .select("id"): fără sesiune validă RLS nu dă eroare, doar nu modifică nimic (0 rânduri)
    let fail: ErrKey | "" = "";
    try {
      const { data, error } = await sb.from("feedback").update({ status: "resolved" }).eq("id", id).select("id");
      if (error) { console.error("feedback_resolve", error.code, error.message); fail = isAuthExpiredError(error) ? "sessionExpired" : "resolveError"; }
      else if (!data?.length) fail = "sessionExpired";
    } catch (e) {
      console.error("feedback_resolve", e);
      fail = "resolveError";
    }
    const done = () => {
      setLeaving((s) => { const n = new Set(s); n.delete(id); return n; });
      if (!fail) {
        const was = findRow(id);
        const mark = (l: Item[]) => l.map((i) => (i.id === id ? { ...i, status: "resolved" } : i));
        setItems(mark);
        setOlder(mark);
        setSrvCounts((c) => c && countsAfterResolve(c, was));
      }
      inFlight.current.delete(id);
    };
    if (fail) { setListErr(fail); return done(); }
    // Așteaptă finalul animației înainte să scoată elementul din listă
    setTimeout(done, collapse ? Math.max(0, LEAVE_MS - (Date.now() - started)) : 0);
  }

  // Pagina următoare, după cel mai vechi rând încărcat. `lte` + eliminarea dublurilor: rândurile cu
  // exact aceeași dată ca ultimul nu se pierd, iar un rând nou sosit între timp nu decalează lista.
  async function loadMore() {
    const last = items[items.length - 1];
    if (!biz || !last || loadingMore) return;
    setListErr("");
    setLoadingMore(true);
    try {
      const { data, error } = await sb.from("feedback").select("*").eq("business_id", biz.id)
        .lte("created_at", last.created_at)
        .order("created_at", { ascending: false }).order("id", { ascending: false }).limit(FEEDBACK_PAGE);
      if (error) { console.error("feedback_load_more", error.code, error.message); setListErr(isAuthExpiredError(error) ? "sessionExpired" : "loadMoreError"); return; }
      const rows = (data ?? []) as Item[];
      setItems((l) => {
        const seen = new Set(l.map((i) => i.id));
        return [...l, ...rows.filter((r) => !seen.has(r.id))];
      });
      setHasMore(rows.length >= FEEDBACK_PAGE);
    } catch (e) {
      console.error("feedback_load_more", e);
      setListErr("loadMoreError");
    } finally {
      setLoadingMore(false);
    }
  }

  if (!biz) {
    return (
      <form className="card" onSubmit={create}>
        <h1>{t.createFirstBiz}</h1>
        <label htmlFor="n">{t.bizName}</label>
        <input id="n" value={name} maxLength={NAME_MAX} aria-describedby="n-hint" onChange={(e) => { setName(e.target.value); if (err) setErr(""); }} />
        <p id="n-hint" className="muted hint">{t.bizNameHint(NAME_MAX)}</p>
        <div className="row">
          <button type="submit" className="btn" disabled={creating || !name.trim()} aria-busy={creating}>
            {creating ? t.creating : t.create}
          </button>
        </div>
        {err && <ErrorLine k={err} />}
      </form>
    );
  }

  const publicUrl = `${origin}/r/${biz.slug}`;
  // KPI din statistici (toate notele, nu doar cele încărcate); fallback la numărul de pe server / listă
  const dist = stats?.ranges.all?.dist;
  const distTotal = dist ? dist.reduce((a, b) => a + b, 0) : 0;
  const totalRatings = stats?.ranges.all?.ratings ?? srvCounts?.all ?? items.length;
  const googleClicks30 = stats?.ranges["30"]?.google ?? null;
  const avgNum = dist && distTotal
    ? dist.reduce((s, n, i) => s + n * (i + 1), 0) / distTotal
    : items.length ? items.reduce((s, i) => s + i.rating, 0) / items.length : null;
  const counts: FeedbackCounts = srvCounts ?? {
    unread: items.filter(isUnread).length,
    resolved: items.filter(isResolved).length,
    all: items.length,
  };
  const silentCount = Math.max(0, counts.all - counts.unread - counts.resolved);
  const listLimited = counts.all > items.length; // încă nu sunt încărcate toate rândurile
  // „Toate” = doar lista fără goluri; Necitite / Rezolvate includ și rândurile mai vechi aduse separat
  const inTab = (k: Tab) => (k === "all" ? items : pool).filter((i) =>
    k === "all" ? true : k === "resolved" ? isResolved(i) : isUnread(i) || (k === tab && leaving.has(i.id)));
  // Pagina se limitează la fiecare randare: dacă „Rezolvat” / „Șterge” golește ultima pagină,
  // se afișează automat ultima pagină validă (niciodată o pagină goală)
  const view = feedbackView(inTab(tab), { stars, sort, page });
  const visible = view.items;
  // Filtrul nu găsește nimic aici, dar găsește în „Toate”: o spunem și oferim trecerea acolo
  const elsewhere = stars !== "all" && view.total === 0 && tab !== "all" ? inTab("all").filter((i) => i.rating === stars).length : 0;
  const pickTab = (k: Tab) => { setTab(k); setPage(1); };
  const goPage = (p: number) => {
    setPage(p);
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    listCardRef.current?.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
  };
  const tabs: [Tab, string][] = [["unread", t.tabUnread], ["resolved", t.tabResolved], ["all", t.tabAll]];
  // Model ARIA „tabs”: un singur Tab în listă, săgețile / Home / End schimbă fila și mută focusul
  function onTabKey(e: React.KeyboardEvent<HTMLButtonElement>, i: number) {
    const last = tabs.length - 1;
    const to = e.key === "ArrowRight" ? (i === last ? 0 : i + 1)
      : e.key === "ArrowLeft" ? (i === 0 ? last : i - 1)
      : e.key === "Home" ? 0 : e.key === "End" ? last : -1;
    if (to < 0) return;
    e.preventDefault();
    pickTab(tabs[to][0]);
    document.getElementById(`fb-tab-${tabs[to][0]}`)?.focus();
  }
  // Fila are rânduri pe server, dar niciunul încărcat: nu spunem „Ești la zi”
  const notLoaded = tab !== "all" && counts[tab] > 0 && hasMore;
  const empty = notLoaded ? t.fbNotLoaded(counts[tab]) : tab === "unread" ? t.emptyUnread : tab === "resolved" ? t.emptyResolved : t.noFeedback;

  return (
    <div>
      <div className="dash-head">
        <LogoEditor biz={biz} onChange={(logo_url) => setBiz({ ...biz, logo_url })} />
        <h1>{biz.name}</h1>
      </div>

      <div className="kpis">
        <div className="kpi">
          <span className="kpi-label">{t.kpiTotal}</span>
          <span className="kpi-value">{totalRatings}</span>
        </div>
        <div className={`kpi${avgNum === null ? "" : ` ${avgTone(avgNum)}`}`}>
          <span className="kpi-label">{t.kpiAvg}</span>
          <span className="kpi-value">
            {avgNum === null ? "–" : avgNum.toFixed(1)}
            {avgNum !== null && <StarIcon size={20} className="on" />}
          </span>
        </div>
        {/* Dovada de valoare: câți clienți au deschis pagina de recenzii Google (30 de zile, business_stats) */}
        <div className="kpi">
          <span className="kpi-label">{t.kpiGoogle30}</span>
          <span className="kpi-value">{googleClicks30 ?? "–"}</span>
        </div>
        <div className={`kpi${counts.unread ? " attention" : ""}`}>
          <span className="kpi-label">{t.kpiUnread}</span>
          <span className="kpi-value">{counts.unread}</span>
        </div>
      </div>

      {stats && <ImpactStats stats={stats} hasGoogleLink={!!biz.google_review_url} />}

      <div className="card">
        <h2>{t.linkAndQr}</h2>
        <div className="share">
          <div className="qr-frame">
            <QRCodeSVG value={publicUrl} size={164} marginSize={4} title={t.qrAlt} />
          </div>
          {/* Versiune mare, ascunsă, pentru descărcarea PNG */}
          <QRCodeCanvas ref={qrRef} value={publicUrl} size={1024} marginSize={4} hidden aria-hidden="true" />
          <div className="share-body">
            <label htmlFor="u">{t.publicLink}</label>
            <div className="url-box">
              <input id="u" ref={urlRef} readOnly value={publicUrl} onFocus={(e) => e.currentTarget.select()} />
              <button type="button" className={`btn btn-sm${copied ? " is-done" : ""}`} onClick={copyLink} aria-live="polite">
                {copied ? <><CheckIcon /> {t.copied}</> : <><CopyIcon /> {t.copyLink}</>}
              </button>
            </div>
            <div className="share-actions">
              <button type="button" className={`btn alt btn-sm${invited ? " is-done" : ""}`} onClick={copyInvite} aria-live="polite">
                {invited ? <><CheckIcon /> {t.copied}</> : <><MessageIcon /> {t.copyInvite}</>}
              </button>
              <Link className="btn alt btn-sm" href="/dashboard/print"><PrinterIcon /> {t.printCard}</Link>
              <button type="button" className="btn alt btn-sm" onClick={downloadQr}>
                <DownloadIcon /> {t.downloadQr}
              </button>
            </div>
            {copyErr && <p role="alert" className="err copy-err">{t.copyFailed}</p>}
          </div>
        </div>

        <GoogleLinkEditor bizId={biz.id} saved={biz.google_review_url}
          onSaved={(url) => setBiz((b) => (b ? { ...b, google_review_url: url } : b))} />
        <PageLangSetting bizId={biz.id} value={biz.default_lang ?? null}
          onSaved={(v) => setBiz((b) => (b ? { ...b, default_lang: v } : b))} />
      </div>

      {gconn && (
        <GoogleConnectCard conn={gconn} banner={googleBanner}
          onDisconnected={() => { setGDisconnected(true); router.refresh(); }} />
      )}
      {gconn?.state === "connected" && gconn.location && (
        <GoogleReviews key={gconn.location.name} reviews={gconn.reviews} syncedAt={gconn.syncedAt} total={gconn.total} average={gconn.average} />
      )}

      <div className="card fb-card" ref={listCardRef}>
        <div className="list-head">
          <h2>{t.feedback}</h2>
          <div className="tabs" role="tablist" aria-label={t.tabsLabel}>
            {tabs.map(([k, label], idx) => (
              <button key={k} id={`fb-tab-${k}`} type="button" role="tab" aria-selected={tab === k}
                aria-controls="fb-panel" tabIndex={tab === k ? 0 : -1} onKeyDown={(e) => onTabKey(e, idx)}
                className={tab === k ? "on" : ""} onClick={() => pickTab(k)}>
                <span>{label}</span> <span className="count">{counts[k]}</span>
              </button>
            ))}
          </div>
        </div>
        {(silentCount > 0 || listLimited) && (
          <p className="muted list-note">
            {silentCount > 0 && t.listBreakdown(counts.unread, counts.resolved, silentCount, counts.all)}
            {silentCount > 0 && listLimited && " · "}
            {listLimited && t.showingLatest(items.length, counts.all)}
          </p>
        )}
        {counts.all > 0 && (
          <div className="fb-controls">
            <div className="fb-control">
              <label htmlFor="fb-stars">{t.fbStarsLabel}</label>
              <select id="fb-stars" className="pt-select" value={String(stars)} aria-controls="fb-panel"
                onChange={(e) => { const v = e.target.value === "all" ? "all" : Number(e.target.value); if (isStarFilter(v)) { setStars(v); setPage(1); } }}>
                <option value="all">{t.fbStarsAll(view.counts.reduce((a, b) => a + b, 0))}</option>
                {STAR_VALUES.map((s) => <option key={s} value={s}>{t.fbStarsOne(s, view.counts[s - 1])}</option>)}
              </select>
            </div>
            <div className="fb-control">
              <label htmlFor="fb-sort">{t.fbSortLabel}</label>
              <select id="fb-sort" className="pt-select" value={sort} aria-controls="fb-panel"
                onChange={(e) => { if (isSortOrder(e.target.value)) { setSort(e.target.value); setPage(1); } }}>
                <option value="newest">{t.fbSortNewest}</option>
                <option value="oldest">{t.fbSortOldest}</option>
                <option value="rating_asc">{t.fbSortRatingAsc}</option>
                <option value="rating_desc">{t.fbSortRatingDesc}</option>
              </select>
            </div>
          </div>
        )}
        {(view.total > 0 && (view.pages > 1 || stars !== "all")) && (
          <p className="muted fb-range" aria-live="polite">
            <span>{t.fbRange(view.start, view.end, view.total)}</span>
            {stars !== "all" && <button type="button" className="gl-text" onClick={() => { setStars("all"); setPage(1); }}>{t.fbClearFilter}</button>}
          </p>
        )}
        {listErr && <ErrorLine k={listErr} />}
        <div className="fb-list" role="tabpanel" id="fb-panel" aria-labelledby={`fb-tab-${tab}`}>
          {visible.length === 0 && (stars === "all" ? <p className="muted empty">{empty}</p> : (
            <div className="muted empty fb-filter-empty" role="status">
              <p>{t.fbFilterEmpty(stars)}</p>
              <div className="fb-filter-actions">
                <button type="button" className="btn alt btn-sm" onClick={() => { setStars("all"); setPage(1); }}>{t.fbClearFilter}</button>
                {elsewhere > 0 && <button type="button" className="gl-text" onClick={() => pickTab("all")}>{t.fbFilterInAll(elsewhere, t.tabAll)}</button>}
              </div>
            </div>
          ))}
          {visible.map((i) => (
            <div key={i.id} className={`fb-wrap${leaving.has(i.id) ? " leaving" : ""}`}>
              <div className="fb-clip">
                <article className={`fb ${tone(i.rating)}${isResolved(i) ? " resolved" : ""}${isSilent(i) ? " silent" : ""}`}>
                  <div className="fb-head">
                    <StarsRow value={i.rating} />
                    <time className="muted fb-date" dateTime={i.created_at}>{fmtDateTime(i.created_at, t.dateLocale)}</time>
                    {isResolved(i) && <span className="tag"><CheckIcon size={12} /> {t.resolvedBadge}</span>}
                    {isSilent(i) && <span className="muted fb-nomsg">{t.noMessage}</span>}
                  </div>
                  {!isSilent(i) && <ClampedMessage text={i.message ?? ""} />}
                  <div className="fb-foot">
                    {i.contact && (
                      // +40… / +44… doar când țara e sigură (lib/phone.ts); altfel cifrele exact cum au fost scrise
                      <span className="phone-wrap">
                        <a className="pill" href={telHref(i.contact)} aria-label={t.callPhone(dialNumber(i.contact))}>
                          <PhoneIcon /> {dialNumber(i.contact)}
                        </a>
                        {!toE164(i.contact) && <span className="muted phone-hint" title={t.phoneNoCountryTip}>{t.phoneNoCountry}</span>}
                      </span>
                    )}
                    <div className="fb-actions">
                      {isUnread(i) && (
                        <button className="btn alt btn-sm" disabled={leaving.has(i.id)} onClick={() => resolve(i.id)}>
                          <CheckIcon size={14} /> {t.markResolved}
                        </button>
                      )}
                      {confirmDel === i.id ? (
                        <>
                          <button type="button" className="gl-text danger" disabled={leaving.has(i.id)} onClick={() => remove(i.id)}>
                            {t.fbConfirmDelete}
                          </button>
                          <button type="button" className="gl-text" onClick={() => setConfirmDel(null)}>{t.glCancel}</button>
                        </>
                      ) : (
                        <button type="button" className="gl-text" disabled={leaving.has(i.id)} aria-label={t.fbDeleteAria}
                          onClick={() => setConfirmDel(i.id)}>
                          {t.fbDelete}
                        </button>
                      )}
                    </div>
                  </div>
                  {/* Faza 2: aici se poate pasa actions={...} cu butonul „Generează cu AI” */}
                  {i.contact && <WhatsAppReply rating={i.rating} phone={i.contact} businessName={biz.name} />}
                </article>
              </div>
            </div>
          ))}
        </div>
        {view.pages > 1 && (
          <nav className="fb-pager" aria-label={t.fbPagerLabel}>
            <button type="button" className="btn alt btn-sm" disabled={view.page <= 1} onClick={() => goPage(view.page - 1)}>← {t.fbPrev}</button>
            <span className="fb-page" aria-current="page">{t.fbPageOf(view.page, view.pages)}</span>
            <button type="button" className="btn alt btn-sm" disabled={view.page >= view.pages} onClick={() => goPage(view.page + 1)}>{t.fbNext} →</button>
          </nav>
        )}
        {/* Rânduri mai vechi decât cele 200 încărcate: butonul apare doar pe ultima pagină a listei */}
        {hasMore && items.length > 0 && view.page === view.pages && (
          <div className="load-more">
            <button type="button" className="btn alt btn-sm" onClick={loadMore} disabled={loadingMore} aria-busy={loadingMore}>
              {loadingMore ? t.loading : t.loadMore}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}


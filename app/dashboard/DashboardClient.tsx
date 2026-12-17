"use client";
import { useEffect, useRef, useState } from "react";
import { QRCodeCanvas, QRCodeSVG } from "qrcode.react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { useI18n } from "@/lib/i18n";
import Link from "next/link";
import { CheckIcon, CopyIcon, DownloadIcon, MessageIcon, PhoneIcon, PrinterIcon, StarIcon, StarsRow } from "@/components/icons";
import LogoEditor from "./LogoEditor";
import WhatsAppReply from "./WhatsAppReply";
import ImpactStats from "./ImpactStats";
import type { Stats } from "./stats";

type Biz = { id: string; name: string; slug: string; google_review_url: string | null; logo_url: string | null };
type Item = { id: string; rating: number; message: string | null; contact: string | null; status: string; created_at: string };
type Tab = "unread" | "resolved" | "all";

const LEAVE_MS = 320; // durata animației de colaps (aceeași ca în globals.css)
const FLASH_MS = 1800; // cât stă afișat „Copiat ✓” / „Salvat ✓”

const slugify = (s: string) =>
  s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

// Fus orar fix, ca serverul și browserul să afișeze aceeași dată
const fmtDate = (d: string, locale: string) =>
  new Date(d).toLocaleDateString(locale, { timeZone: "Europe/Bucharest" });

const isUnread = (i: Item) => !!i.message && i.status === "new";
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

export default function DashboardClient({ business, initialItems, origin, stats }: { business: Biz | null; initialItems: Item[]; origin: string; stats: Stats | null }) {
  const { t } = useI18n();
  const sb = supabaseBrowser();
  const [biz, setBiz] = useState(business);
  const [items, setItems] = useState(initialItems);
  const [name, setName] = useState("");
  const [link, setLink] = useState(business?.google_review_url ?? "");
  const [err, setErr] = useState("");
  const [listErr, setListErr] = useState("");
  const [saving, setSaving] = useState(false);
  const [creating, setCreating] = useState(false);
  const [saved, flashSaved] = useFlash();
  const [copied, flashCopied] = useFlash();
  const [invited, flashInvited] = useFlash();
  const [tab, setTab] = useState<Tab>("unread");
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
      if (!user) return;
      const slug = `${slugify(name)}-${Math.random().toString(36).slice(2, 6)}`;
      const { data, error } = await sb.from("businesses").insert({ owner_id: user.id, name: name.trim(), slug }).select().single();
      if (error) return setErr(error.message);
      setBiz(data);
    } finally {
      setCreating(false);
    }
  }

  async function saveLink() {
    if (!biz) return;
    setSaving(true);
    const { error } = await sb.from("businesses").update({ google_review_url: link.trim() || null }).eq("id", biz.id);
    setSaving(false);
    setErr(error ? error.message : "");
    if (!error) { flashSaved(); setBiz({ ...biz, google_review_url: link.trim() || null }); }
  }

  async function copyText(text: string) {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // Fallback pentru browsere fără Clipboard API (ex. HTTP pe rețeaua locală)
      const ta = document.createElement("textarea");
      ta.value = text; ta.setAttribute("readonly", ""); ta.style.position = "fixed"; ta.style.opacity = "0";
      document.body.appendChild(ta); ta.select(); document.execCommand("copy"); ta.remove();
    }
  }
  async function copyLink() { await copyText(urlRef.current?.value ?? ""); flashCopied(); }
  async function copyInvite() { if (biz) { await copyText(t.inviteMsg(biz.name, `${origin}/r/${biz.slug}`)); flashInvited(); } }

  function downloadQr() {
    const canvas = qrRef.current;
    if (!canvas || !biz) return;
    const a = document.createElement("a");
    a.href = canvas.toDataURL("image/png");
    a.download = `qr-${biz.slug}.png`;
    a.click();
  }

  async function resolve(id: string) {
    setListErr("");
    const collapse = tab === "unread"; // în „Toate” elementul rămâne, doar își schimbă starea
    if (collapse) setLeaving((s) => new Set(s).add(id));
    const started = Date.now();
    const { error } = await sb.from("feedback").update({ status: "resolved" }).eq("id", id);
    const done = () => {
      setLeaving((s) => { const n = new Set(s); n.delete(id); return n; });
      if (!error) setItems((l) => l.map((i) => (i.id === id ? { ...i, status: "resolved" } : i)));
    };
    if (error) { setListErr(t.resolveError); return done(); }
    // Așteaptă finalul animației înainte să scoată elementul din listă
    setTimeout(done, collapse ? Math.max(0, LEAVE_MS - (Date.now() - started)) : 0);
  }

  if (!biz) {
    return (
      <form className="card" onSubmit={create}>
        <h1>{t.createFirstBiz}</h1>
        <label htmlFor="n">{t.bizName}</label>
        <input id="n" value={name} onChange={(e) => setName(e.target.value)} />
        <div className="row">
          <button type="submit" className="btn" disabled={creating || !name.trim()} aria-busy={creating}>
            {creating ? t.creating : t.create}
          </button>
        </div>
        {err && <p role="alert" className="err">{err}</p>}
      </form>
    );
  }

  const publicUrl = `${origin}/r/${biz.slug}`;
  // KPI din statistici (toate notele, nu doar cele 200 încărcate); fallback la listă dacă lipsesc
  const dist = stats?.ranges.all?.dist;
  const distTotal = dist ? dist.reduce((a, b) => a + b, 0) : 0;
  const totalRatings = stats?.ranges.all?.ratings ?? items.length;
  const avgNum = dist && distTotal
    ? dist.reduce((s, n, i) => s + n * (i + 1), 0) / distTotal
    : items.length ? items.reduce((s, i) => s + i.rating, 0) / items.length : null;
  const counts = {
    unread: items.filter(isUnread).length,
    resolved: items.filter((i) => i.status === "resolved").length,
    all: items.length,
  };
  const visible = items.filter((i) =>
    tab === "all" ? true : tab === "resolved" ? i.status === "resolved" : isUnread(i) || leaving.has(i.id));
  const tabs: [Tab, string][] = [["unread", t.tabUnread], ["resolved", t.tabResolved], ["all", t.tabAll]];
  const empty = tab === "unread" ? t.emptyUnread : tab === "resolved" ? t.emptyResolved : t.noFeedback;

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
          </div>
        </div>

        {!biz.google_review_url && <p className="notice google-missing" role="note">{t.googleMissing}</p>}
        <label htmlFor="g">{t.googleLink}</label>
        <input id="g" value={link} placeholder={t.googlePlaceholder} onChange={(e) => setLink(e.target.value)} />
        <div className="row">
          <button className={`btn${saved ? " is-done" : ""}`} onClick={saveLink} disabled={saving} aria-live="polite">
            {saved ? <><CheckIcon /> {t.saved}</> : t.saveLink}
          </button>
        </div>
        {err && <p role="alert" className="err">{err}</p>}
      </div>

      <div className="card">
        <div className="list-head">
          <h2>{t.feedback}</h2>
          <div className="tabs" role="tablist" aria-label={t.tabsLabel}>
            {tabs.map(([k, label]) => (
              <button key={k} type="button" role="tab" aria-selected={tab === k}
                className={tab === k ? "on" : ""} onClick={() => setTab(k)}>
                {label} <span className="count">{counts[k]}</span>
              </button>
            ))}
          </div>
        </div>
        {listErr && <p role="alert" className="err">{listErr}</p>}
        {visible.length === 0 && <p className="muted empty">{empty}</p>}
        <div className="fb-list" role="tabpanel">
          {visible.map((i) => (
            <div key={i.id} className={`fb-wrap${leaving.has(i.id) ? " leaving" : ""}`}>
              <div className="fb-clip">
                <article className={`fb ${tone(i.rating)}${i.status === "resolved" ? " resolved" : ""}`}>
                  <div className="fb-head">
                    <StarsRow value={i.rating} />
                    <span className="muted fb-date">{fmtDate(i.created_at, t.dateLocale)}</span>
                    {i.status === "resolved" && <span className="tag"><CheckIcon size={12} /> {t.resolvedBadge}</span>}
                  </div>
                  {i.message
                    ? <p className="msg">{i.message}</p>
                    : <p className="muted fb-empty">{t.ratingOnly}</p>}
                  {(i.contact || isUnread(i)) && (
                    <div className="fb-foot">
                      {i.contact && (
                        <a className="pill" href={`tel:${i.contact}`} aria-label={t.callPhone(i.contact)}>
                          <PhoneIcon /> {i.contact}
                        </a>
                      )}
                      {isUnread(i) && (
                        <button className="btn alt btn-sm" disabled={leaving.has(i.id)} onClick={() => resolve(i.id)}>
                          <CheckIcon size={14} /> {t.markResolved}
                        </button>
                      )}
                    </div>
                  )}
                  {/* Faza 2: aici se poate pasa actions={...} cu butonul „Generează cu AI” */}
                  {i.contact && <WhatsAppReply rating={i.rating} phone={i.contact} businessName={biz.name} />}
                </article>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

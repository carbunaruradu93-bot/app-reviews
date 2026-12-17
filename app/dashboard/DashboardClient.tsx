"use client";
import { useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { useI18n } from "@/lib/i18n";

type Biz = { id: string; name: string; slug: string; google_review_url: string | null };
type Item = { id: string; rating: number; message: string | null; contact: string | null; status: string; created_at: string };

const slugify = (s: string) =>
  s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

// Fus orar fix, ca serverul și browserul să afișeze aceeași dată
const fmtDate = (d: string, locale: string) =>
  new Date(d).toLocaleDateString(locale, { timeZone: "Europe/Bucharest" });

export default function DashboardClient({ business, initialItems, origin }: { business: Biz | null; initialItems: Item[]; origin: string }) {
  const { t } = useI18n();
  const sb = supabaseBrowser();
  const [biz, setBiz] = useState(business);
  const [items, setItems] = useState(initialItems);
  const [name, setName] = useState("");
  const [link, setLink] = useState(business?.google_review_url ?? "");
  const [err, setErr] = useState("");
  const [saved, setSaved] = useState(false);

  async function create() {
    setErr("");
    const { data: { user } } = await sb.auth.getUser();
    if (!user || !name.trim()) return;
    const slug = `${slugify(name)}-${Math.random().toString(36).slice(2, 6)}`;
    const { data, error } = await sb.from("businesses").insert({ owner_id: user.id, name: name.trim(), slug }).select().single();
    if (error) return setErr(error.message);
    setBiz(data);
  }

  async function saveLink() {
    if (!biz) return;
    const { error } = await sb.from("businesses").update({ google_review_url: link.trim() || null }).eq("id", biz.id);
    setErr(error ? error.message : "");
    setSaved(!error);
  }

  async function resolve(id: string) {
    await sb.from("feedback").update({ status: "resolved" }).eq("id", id);
    setItems((l) => l.map((i) => (i.id === id ? { ...i, status: "resolved" } : i)));
  }

  if (!biz) {
    return (
      <div className="card">
        <h1>{t.createFirstBiz}</h1>
        <label htmlFor="n">{t.bizName}</label>
        <input id="n" value={name} onChange={(e) => setName(e.target.value)} />
        <div className="row"><button className="btn" onClick={create}>{t.create}</button></div>
        {err && <p className="err">{err}</p>}
      </div>
    );
  }

  const publicUrl = `${origin}/r/${biz.slug}`;
  const avg = items.length ? (items.reduce((s, i) => s + i.rating, 0) / items.length).toFixed(1) : "–";
  const open = items.filter((i) => i.message && i.status === "new").length;

  return (
    <div>
      <h1>{biz.name}</h1>
      <p className="muted">{t.summary(items.length, avg, open)}</p>

      <div className="card">
        <h2>{t.linkAndQr}</h2>
        <p className="wrap"><a href={publicUrl}>{publicUrl}</a></p>
        <QRCodeSVG value={publicUrl} size={160} />
        <label htmlFor="g">{t.googleLink}</label>
        <input id="g" value={link} placeholder={t.googlePlaceholder} onChange={(e) => { setLink(e.target.value); setSaved(false); }} />
        <div className="row"><button className="btn" onClick={saveLink}>{t.saveLink}</button></div>
        {saved && <p role="status" className="muted">{t.linkSaved}</p>}
        {err && <p role="alert" className="err">{err}</p>}
      </div>

      <div className="card">
        <h2>{t.feedback}</h2>
        {items.length === 0 && <p className="muted">{t.noFeedback}</p>}
        {items.map((i) => (
          <div className="item" key={i.id}>
            <div>{"★".repeat(i.rating)}{"☆".repeat(5 - i.rating)} <span className="muted">{fmtDate(i.created_at, t.dateLocale)}</span></div>
            {i.message && <p className="msg">{i.message}</p>}
            {i.contact && <p className="muted wrap">{t.contactLabel}: {i.contact}</p>}
            {i.message && i.status === "new" && <button className="btn alt" onClick={() => resolve(i.id)}>{t.markResolved}</button>}
          </div>
        ))}
      </div>
    </div>
  );
}

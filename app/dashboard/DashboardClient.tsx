"use client";
import { useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { supabaseBrowser } from "@/lib/supabase/client";

type Biz = { id: string; name: string; slug: string; google_review_url: string | null };
type Item = { id: string; rating: number; message: string | null; contact: string | null; status: string; created_at: string };

const slugify = (s: string) =>
  s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

const fmtDate = (d: string) =>
  new Date(d).toLocaleDateString("ro-RO", { timeZone: "Europe/Bucharest" });

export default function DashboardClient({ business, initialItems, origin }: { business: Biz | null; initialItems: Item[]; origin: string }) {
  const sb = supabaseBrowser();
  const [biz, setBiz] = useState(business);
  const [items, setItems] = useState(initialItems);
  const [name, setName] = useState("");
  const [link, setLink] = useState(business?.google_review_url ?? "");
  const [err, setErr] = useState("");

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
  }

  async function resolve(id: string) {
    await sb.from("feedback").update({ status: "resolved" }).eq("id", id);
    setItems((l) => l.map((i) => (i.id === id ? { ...i, status: "resolved" } : i)));
  }

  if (!biz) {
    return (
      <div className="card">
        <h1>Creează prima afacere</h1>
        <label htmlFor="n">Numele afacerii</label>
        <input id="n" value={name} onChange={(e) => setName(e.target.value)} />
        <div className="row"><button className="btn" onClick={create}>Creează</button></div>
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
      <p className="muted">{items.length} note · media {avg} · {open} feedback de citit</p>

      <div className="card">
        <h2>Link și cod QR</h2>
        <p><a href={publicUrl}>{publicUrl}</a></p>
        <QRCodeSVG value={publicUrl} size={160} />
        <label htmlFor="g">Link recenzie Google</label>
        <input id="g" value={link} placeholder="https://g.page/r/.../review" onChange={(e) => setLink(e.target.value)} />
        <div className="row"><button className="btn" onClick={saveLink}>Salvează linkul</button></div>
        {err && <p className="err">{err}</p>}
      </div>

      <div className="card">
        <h2>Feedback</h2>
        {items.length === 0 && <p className="muted">Nimic încă. Deschide linkul de mai sus și dă o notă de test.</p>}
        {items.map((i) => (
          <div className="item" key={i.id}>
            <div>{"★".repeat(i.rating)}{"☆".repeat(5 - i.rating)} <span className="muted">{fmtDate(i.created_at)}</span></div>
            {i.message && <p>{i.message}</p>}
            {i.contact && <p className="muted">Contact: {i.contact}</p>}
            {i.message && i.status === "new" && <button className="btn alt" onClick={() => resolve(i.id)}>Marchează rezolvat</button>}
          </div>
        ))}
      </div>
    </div>
  );
}

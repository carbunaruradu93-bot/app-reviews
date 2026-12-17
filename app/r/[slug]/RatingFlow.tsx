"use client";
import { useRef, useState } from "react";
import { supabaseBrowser } from "@/lib/supabase/client";

type Props = { slug: string; name: string; googleUrl: string | null };

export default function RatingFlow({ slug, name, googleUrl }: Props) {
  const [rating, setRating] = useState(0);
  const [msg, setMsg] = useState("");
  const [contact, setContact] = useState("");
  const [sent, setSent] = useState(false);
  const [err, setErr] = useState("");
  // O singură înregistrare pe vizită: prima notă o creează, restul o actualizează
  const fid = useRef<string | null>(null);
  const queue = useRef<Promise<void>>(Promise.resolve());

  function save(r: number, message: string | null, ct: string | null) {
    const run = queue.current.then(async () => {
      const { data, error } = await supabaseBrowser().rpc("submit_feedback", {
        p_slug: slug, p_rating: r, p_message: message, p_contact: ct, p_id: fid.current,
      });
      if (error) {
        console.error("submit_feedback", { code: error.code, message: error.message, details: error.details, hint: error.hint });
        setErr(`Nu am putut salva nota. Încearcă din nou. (${error.message})`);
        throw error;
      }
      setErr("");
      fid.current = data as string;
    });
    queue.current = run.catch(() => {});
    return run;
  }

  function pick(n: number) {
    setRating(n);
    setSent(false);
    save(n, null, null).catch(() => {});
  }

  // Aceeași vizibilitate pentru toate notele, conform politicii Google
  const google = googleUrl && (
    <a className="btn" href={googleUrl} target="_blank" rel="noopener">
      Lasă recenzia pe Google
    </a>
  );

  return (
    <div>
      <h1>Cum a fost vizita ta la {name}?</h1>
      <p className="muted">Durează zece secunde.</p>
      <div className="stars" role="radiogroup" aria-label="Nota de la 1 la 5">
        {[1, 2, 3, 4, 5].map((n) => (
          <button key={n} role="radio" aria-checked={n === rating} aria-label={`${n} stele`}
            className={n <= rating ? "on" : ""} onClick={() => pick(n)}>★</button>
        ))}
      </div>

      {rating >= 4 && (
        <div className="card">
          <h2>Mulțumim!</h2>
          <p>Ne bucurăm că ți-a plăcut. O recenzie pe Google îi ajută pe alții să ne găsească.</p>
          <div className="row">{google}</div>
        </div>
      )}

      {rating > 0 && rating <= 3 && (
        <div className="card">
          <h2>Ne pare rău că nu a fost cum te așteptai.</h2>
          <p>Spune-ne ce a mers prost; mesajul ajunge direct la proprietar. Poți lăsa oricând și o recenzie publică pe Google.</p>
          <label htmlFor="m">Ce putem face mai bine?</label>
          <textarea id="m" rows={4} value={msg} onChange={(e) => setMsg(e.target.value)} />
          <label htmlFor="c">Telefon sau email (opțional)</label>
          <input id="c" value={contact} onChange={(e) => setContact(e.target.value)} />
          <div className="row">
            <button className="btn" disabled={sent || !msg.trim()}
              onClick={async () => {
                try { await save(rating, msg.trim(), contact.trim() || null); setSent(true); } catch {}
              }}>
              Trimite feedbackul
            </button>
            {googleUrl && (
              <a className="btn alt" href={googleUrl} target="_blank" rel="noopener">
                Lasă recenzia pe Google
              </a>
            )}
          </div>
          {sent && <p role="status">Feedback trimis. Mulțumim!</p>}
        </div>
      )}

      {err && <p role="alert" className="err">{err}</p>}
    </div>
  );
}

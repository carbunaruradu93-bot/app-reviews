"use client";
import { useRef, useState } from "react";
import { supabaseBrowser } from "@/lib/supabase/client";

type Props = { slug: string; name: string; googleUrl: string | null };

export default function RatingFlow({ slug, name, googleUrl }: Props) {
  const [rating, setRating] = useState(0);
  const [msg, setMsg] = useState("");
  const [contact, setContact] = useState("");
  const [sent, setSent] = useState(false);
  const logged = useRef(false);

  async function log(message: string | null, ct: string | null) {
    if (logged.current) return;
    logged.current = true;
    await supabaseBrowser().rpc("submit_feedback", {
      p_slug: slug, p_rating: rating, p_message: message, p_contact: ct,
    });
  }

  // Aceeași vizibilitate pentru toate notele, conform politicii Google
  const google = googleUrl && (
    <a className="btn" href={googleUrl} target="_blank" rel="noopener" onClick={() => log(null, null)}>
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
            className={n <= rating ? "on" : ""} onClick={() => setRating(n)}>★</button>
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
              onClick={async () => { await log(msg.trim(), contact.trim() || null); setSent(true); }}>
              Trimite feedbackul
            </button>
            {googleUrl && (
              <a className="btn alt" href={googleUrl} target="_blank" rel="noopener" onClick={() => log(null, null)}>
                Lasă recenzia pe Google
              </a>
            )}
          </div>
          {sent && <p role="status">Feedback trimis. Mulțumim!</p>}
        </div>
      )}
    </div>
  );
}

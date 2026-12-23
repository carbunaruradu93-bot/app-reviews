"use client";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { useI18n } from "@/lib/i18n";
import { dialNumber, whatsAppLink } from "@/lib/phone";
import { ExternalIcon, ChatIcon } from "@/components/icons";

type Props = {
  rating: number;
  phone: string;
  businessName: string;
  /**
   * Loc pentru acțiuni suplimentare lângă textarea (Faza 2: butonul „Generează cu AI”).
   * Primește setter-ul mesajului, ca un generator să poată completa ciorna fără să știe de UI.
   */
  actions?: (api: { setDraft: (text: string) => void; draft: string }) => ReactNode;
};

// Sertar de răspuns: buton discret → textarea editabilă cu un șablon potrivit notei → wa.me
export default function WhatsAppReply({ rating, phone, businessName, actions }: Props) {
  const { t, lang } = useI18n();
  const id = useId();
  const [open, setOpen] = useState(false);
  const template = t.replyTemplate(rating, businessName);
  const [draft, setDraftState] = useState(template);
  const [edited, setEdited] = useState(false);
  const refocus = useRef(false);
  const close = () => { refocus.current = true; setOpen(false); };

  // Cât timp textul nu a fost editat, urmează limba aleasă
  useEffect(() => { if (!edited) setDraftState(template); }, [template, edited, lang]);

  const setDraft = (text: string) => { setDraftState(text); setEdited(true); };
  const reset = () => { setDraftState(template); setEdited(false); };

  // null = țara numărului nu e sigură
  const direct = whatsAppLink(phone, draft.trim());

  if (!open) {
    return (
      // La închidere (buton sau Esc) focusul se întoarce aici; la deschidere trece în textarea
      <button type="button" className="btn alt btn-sm wa-trigger" onClick={() => setOpen(true)} aria-expanded={false}
        ref={(el) => { if (el && refocus.current) { refocus.current = false; el.focus(); } }}>
        <ChatIcon /> {t.replyWhatsApp}
      </button>
    );
  }

  return (
    <div className="wa-drawer reveal" id={id} onKeyDown={(e) => { if (e.key === "Escape") { e.preventDefault(); close(); } }}>
      <label htmlFor={`${id}-msg`}>{t.replyLabel}</label>
      <textarea id={`${id}-msg`} rows={4} autoFocus value={draft} onChange={(e) => setDraft(e.target.value)} />
      <p className="muted hint">{t.replyHint}</p>
      {/* Țara numărului nu e sigură (lib/phone.ts): niciun wa.me/<număr> ghicit, doar alegerea contactului în WhatsApp */}
      {!direct && <p className="muted hint">{t.waNoCountry(dialNumber(phone))}</p>}
      <div className="wa-actions">
        {actions?.({ setDraft, draft })}
        {edited && <button type="button" className="btn-text" onClick={reset}>{t.resetTemplate}</button>}
        <span className="spacer" />
        <button type="button" className="btn-text" onClick={close} aria-expanded={true} aria-controls={id}>
          {t.closeReply}
        </button>
        <a className={`btn btn-sm${draft.trim() ? "" : " is-disabled"}`} target="_blank" rel="noopener noreferrer"
          href={direct ?? `https://wa.me/?text=${encodeURIComponent(draft.trim())}`} aria-disabled={!draft.trim()}
          onClick={(e) => { if (!draft.trim()) e.preventDefault(); }}>
          <ChatIcon /> {direct ? t.openWhatsApp : t.openWhatsAppPick} <ExternalIcon size={14} />
        </a>
      </div>
    </div>
  );
}

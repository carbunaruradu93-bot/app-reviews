"use client";
import { useState } from "react";
import { useI18n } from "@/lib/i18n";
import { confirmGuard } from "@/lib/confirm-guard";
import { useInlineConfirm } from "@/components/useInlineConfirm";

// „Șterge” cu confirmare în 2 pași pentru un feedback; starea stă în listă (o singură confirmare deschisă odată).
// Ștergerea e definitivă, iar pe unele telefoane „Ștergi definitiv?” apare exact sub deget: fără pauza din
// lib/confirm-guard.ts, o dublă atingere pe „Șterge” ar confirma singură.
export default function FeedbackDelete({ open, disabled, onAsk, onCancel, onConfirm }: {
  open: boolean; disabled: boolean; onAsk: () => void; onCancel: () => void; onConfirm: () => void;
}) {
  const { t } = useI18n();
  const { box, onKeyDown } = useInlineConfirm<HTMLSpanElement>(open, onCancel);
  const [guard] = useState(() => confirmGuard());
  return (
    <span className="confirm" ref={box} onKeyDown={onKeyDown}>
      {open ? (
        <>
          <button key="confirm" type="button" className="gl-text danger" disabled={disabled} onClick={() => { if (guard.ready()) onConfirm(); }}>{t.fbConfirmDelete}</button>
          <button key="cancel" type="button" className="gl-text" data-cancel onClick={onCancel}>{t.glCancel}</button>
        </>
      ) : (
        <button key="ask" type="button" className="gl-text" data-ask disabled={disabled} aria-label={t.fbDeleteAria} onClick={() => { onAsk(); guard.open(); }}>{t.fbDelete}</button>
      )}
    </span>
  );
}

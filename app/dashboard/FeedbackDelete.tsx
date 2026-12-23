"use client";
import { useI18n } from "@/lib/i18n";
import { useInlineConfirm } from "@/components/useInlineConfirm";

// „Șterge” cu confirmare în 2 pași pentru un feedback; starea stă în listă (o singură confirmare deschisă odată)
export default function FeedbackDelete({ open, disabled, onAsk, onCancel, onConfirm }: {
  open: boolean; disabled: boolean; onAsk: () => void; onCancel: () => void; onConfirm: () => void;
}) {
  const { t } = useI18n();
  const { box, onKeyDown } = useInlineConfirm<HTMLSpanElement>(open, onCancel);
  return (
    <span className="confirm" ref={box} onKeyDown={onKeyDown}>
      {open ? (
        <>
          <button key="confirm" type="button" className="gl-text danger" disabled={disabled} onClick={onConfirm}>{t.fbConfirmDelete}</button>
          <button key="cancel" type="button" className="gl-text" data-cancel onClick={onCancel}>{t.glCancel}</button>
        </>
      ) : (
        <button key="ask" type="button" className="gl-text" data-ask disabled={disabled} aria-label={t.fbDeleteAria} onClick={onAsk}>{t.fbDelete}</button>
      )}
    </span>
  );
}

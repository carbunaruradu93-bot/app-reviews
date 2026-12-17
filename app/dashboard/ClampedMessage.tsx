"use client";
import { useEffect, useId, useRef, useState } from "react";
import { useI18n } from "@/lib/i18n";

// Mesajul clientului, tăiat la ~4 rânduri (CSS line-clamp), cu „Arată mai mult” doar dacă
// textul chiar depășește. Măsurăm după montare și la redimensionare (lățimea cardului contează).
// Prima randare (SSR) e mereu tăiată și fără buton: identică pe server și pe client.
export default function ClampedMessage({ text }: { text: string }) {
  const { t } = useI18n();
  const id = useId();
  const ref = useRef<HTMLParagraphElement>(null);
  const [expanded, setExpanded] = useState(false);
  const [overflows, setOverflows] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el || expanded) return;
    const measure = () => setOverflows(el.scrollHeight > el.clientHeight + 1);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [expanded, text]);

  return (
    <>
      <p ref={ref} id={id} className={`msg${expanded ? "" : " clamped"}`}>{text}</p>
      {(overflows || expanded) && (
        <button type="button" className="msg-more" aria-expanded={expanded} aria-controls={id}
          onClick={() => setExpanded((e) => !e)}>
          {expanded ? t.showLess : t.showMore}
        </button>
      )}
    </>
  );
}

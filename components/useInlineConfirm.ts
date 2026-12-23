"use client";
import { useEffect, useRef } from "react";
import { ignoreKeyRepeat } from "@/lib/confirm-guard";

// Confirmarea în 2 pași pe loc („Șterge” → „Ștergi definitiv?” + „Anulează”), din tastatură: butonul apăsat dispare, deci
// focusul s-ar pierde pe <body>. La deschidere trece pe butonul de renunțare (data-cancel), niciodată pe cel care
// confirmă; la renunțare (buton sau Esc) se întoarce pe cel care a deschis (data-ask).
// `box` și `onKeyDown` merg pe containerul care rămâne în pagină în ambele stări.
export function useInlineConfirm<T extends HTMLElement>(open: boolean, cancel: () => void) {
  const box = useRef<T>(null);
  const was = useRef(open);
  useEffect(() => {
    if (was.current === open) return;
    was.current = open;
    // La închidere nu luăm focusul de pe altceva (ex. s-a deschis confirmarea altui rând)
    const at = document.activeElement;
    if (!open && at && at !== document.body && !box.current?.contains(at)) return;
    box.current?.querySelector<HTMLElement>(open ? "[data-cancel]" : "[data-ask]")?.focus();
  }, [open]);
  const onKeyDown = (e: React.KeyboardEvent) => {
    ignoreKeyRepeat(e);
    if (open && e.key === "Escape") { e.preventDefault(); e.stopPropagation(); cancel(); }
  };
  return { box, onKeyDown };
}

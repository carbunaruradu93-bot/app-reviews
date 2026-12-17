"use client";
import { useEffect } from "react";
import { APP_NAME } from "@/lib/site-config";

// Titlul filei urmează limba aleasă. Serverul trimite mereu titlul englezesc din `metadata`
// (prima randare e EN); după montare, și la fiecare schimbare EN/RO, îl rescriem aici.
// Next poate aplica <title>-ul din `metadata` DUPĂ efectul nostru (metadate transmise în flux la
// încărcarea completă a paginii), așa că urmărim <head> cât timp pagina e montată și refacem titlul.
export function useDocTitle(title: string, absolute = false) {
  useEffect(() => {
    const want = absolute ? title : `${title} · ${APP_NAME}`;
    const apply = () => { if (document.title !== want) document.title = want; };
    apply();
    const mo = new MutationObserver(apply);
    mo.observe(document.head, { childList: true, subtree: true, characterData: true });
    return () => mo.disconnect();
  }, [title, absolute]);
}

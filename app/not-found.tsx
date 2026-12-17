"use client";
import Link from "next/link";
import { useI18n } from "@/lib/i18n";
import { useDocTitle } from "@/components/useDocTitle";

export default function NotFound() {
  const { t } = useI18n();
  useDocTitle(t.docTitle.notFound);
  return (
    <div className="card">
      <h1>{t.notFoundTitle}</h1>
      <p className="muted">{t.notFoundText}</p>
      <Link className="btn" href="/">{t.notFoundHome}</Link>
    </div>
  );
}

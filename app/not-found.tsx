"use client";
import { useI18n } from "@/lib/i18n";

export default function NotFound() {
  const { t } = useI18n();
  return (
    <div className="card">
      <h1>{t.notFoundTitle}</h1>
      <p className="muted">{t.notFoundText}</p>
    </div>
  );
}

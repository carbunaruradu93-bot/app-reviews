"use client";
import { useI18n } from "@/lib/i18n";

// Schelet afișat cât timp serverul pregătește pagina (loading.tsx): fără text vizibil,
// ca să nu apară în limba greșită înainte ca pagina să-și aleagă limba.
export default function PageSkeleton({ rows = 3 }: { rows?: number }) {
  const { t } = useI18n();
  return (
    <div className="card skeleton" role="status" aria-busy="true" aria-label={t.loading}>
      <span className="sk sk-title" />
      {Array.from({ length: rows }, (_, i) => <span key={i} className="sk sk-line" />)}
      <span className="sk sk-btn" />
    </div>
  );
}

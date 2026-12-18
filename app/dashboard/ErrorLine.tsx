"use client";
import Link from "next/link";
import { useI18n } from "@/lib/i18n";

export type ErrKey = "createError" | "resolveError" | "deleteError" | "loadMoreError" | "sessionExpired";

// Mesaj de eroare tradus (EN/RO la randare); la sesiune expirată oferim direct drumul spre autentificare
export default function ErrorLine({ k, id }: { k: ErrKey; id?: string }) {
  const { t } = useI18n();
  return (
    <p id={id} role="alert" className="err">
      {t[k]}
      {k === "sessionExpired" && <> <Link href="/login?next=/dashboard">{t.signInAgain}</Link></>}
    </p>
  );
}

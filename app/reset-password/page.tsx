import { cookies } from "next/headers";
import { supabaseServer } from "@/lib/supabase/server";
import { RECOVERY_COOKIE, readRecovery } from "@/lib/recovery";
import ResetClient from "./ResetClient";

export const dynamic = "force-dynamic";

// Formularul apare doar după un link de resetare real: cookie-ul pus de /auth/callback sau
// /auth/confirm trebuie să aparțină sesiunii curente și să fie din ultimele 15 minute
// (lib/recovery.ts). Sesiunile de resetare expirate sunt închise deja de middleware.
export default async function ResetPasswordPage() {
  const marker = (await cookies()).get(RECOVERY_COOKIE)?.value;
  const { state } = await readRecovery(await supabaseServer(), marker);
  return <ResetClient allowed={state === "active"} />;
}

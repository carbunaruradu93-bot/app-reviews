import { cookies } from "next/headers";
import { supabaseServer } from "@/lib/supabase/server";
import { RECOVERY_COOKIE } from "@/lib/auth";
import ResetClient from "./ResetClient";

export const dynamic = "force-dynamic";

// Formularul apare doar după un link de resetare real: cookie-ul pus de /auth/callback
// trebuie să aparțină utilizatorului din sesiunea curentă.
export default async function ResetPasswordPage() {
  const flag = (await cookies()).get(RECOVERY_COOKIE)?.value;
  const { data: { user } } = await (await supabaseServer()).auth.getUser().catch(() => ({ data: { user: null } }));
  return <ResetClient allowed={!!user && !!flag && flag === user.id} />;
}

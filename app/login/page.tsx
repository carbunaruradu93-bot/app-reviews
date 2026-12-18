import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { supabaseServer } from "@/lib/supabase/server";
import { CALLBACK_ERRORS, DEFAULT_NEXT, safeNext } from "@/lib/auth";
import LoginClient, { type Mode } from "./LoginClient";

export const metadata: Metadata = { title: "Sign in", robots: { index: false, follow: true } };

type SP = Promise<{ mode?: string; next?: string; error?: string; reset?: string }>;

export default async function LoginPage({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const next = safeNext(sp.next);
  // Deja autentificat: direct în aplicație (sau la `next`, doar dacă e o cale internă)
  const { data: { user } } = await (await supabaseServer()).auth.getUser().catch(() => ({ data: { user: null } }));
  if (user) redirect(next);
  const mode: Mode = sp.mode === "signup" || sp.mode === "forgot" ? sp.mode : "signin";
  const error = sp.error && CALLBACK_ERRORS[sp.error] ? CALLBACK_ERRORS[sp.error] : null;
  // `next` merge mai departe doar dacă e o cale internă diferită de cea implicită
  return <LoginClient initialMode={mode} next={next !== DEFAULT_NEXT ? next : null} initialError={error}
    resetDone={sp.reset === "done" && mode === "signin"} />;
}

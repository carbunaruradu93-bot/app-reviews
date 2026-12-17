"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { supabaseBrowser } from "@/lib/supabase/client";
import { useI18n } from "@/lib/i18n";

// Mesajul e ținut ca tip + text brut, ca să se traducă la schimbarea limbii
type Msg = { kind: "error"; text: string } | { kind: "signedUp" } | null;

export default function Login() {
  const { t } = useI18n();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [msg, setMsg] = useState<Msg>(null);
  const router = useRouter();

  async function go(mode: "in" | "up") {
    const sb = supabaseBrowser();
    const { error } = mode === "in"
      ? await sb.auth.signInWithPassword({ email, password })
      : await sb.auth.signUp({ email, password });
    if (error) return setMsg({ kind: "error", text: error.message });
    if (mode === "up") return setMsg({ kind: "signedUp" });
    router.push("/dashboard"); router.refresh();
  }

  return (
    <div className="card">
      <h1>{t.loginTitle}</h1>
      <label htmlFor="e">{t.email}</label>
      <input id="e" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
      <label htmlFor="p">{t.password}</label>
      <input id="p" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
      <div className="row">
        <button className="btn" onClick={() => go("in")}>{t.signIn}</button>
        <button className="btn alt" onClick={() => go("up")}>{t.signUp}</button>
      </div>
      {msg?.kind === "error" && <p role="alert" className="err">{msg.text}</p>}
      {msg?.kind === "signedUp" && <p role="status" className="muted">{t.signUpDone}</p>}
    </div>
  );
}

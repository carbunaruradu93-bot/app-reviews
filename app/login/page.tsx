"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { supabaseBrowser } from "@/lib/supabase/client";

export default function Login() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [msg, setMsg] = useState("");
  const router = useRouter();

  async function go(mode: "in" | "up") {
    const sb = supabaseBrowser();
    const { error } = mode === "in"
      ? await sb.auth.signInWithPassword({ email, password })
      : await sb.auth.signUp({ email, password });
    if (error) return setMsg(error.message);
    if (mode === "up") return setMsg("Cont creat. Verifică emailul dacă ai confirmarea activă, apoi autentifică-te.");
    router.push("/dashboard"); router.refresh();
  }

  return (
    <div className="card">
      <h1>Autentificare</h1>
      <label htmlFor="e">Email</label>
      <input id="e" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
      <label htmlFor="p">Parolă</label>
      <input id="p" type="password" value={password} onChange={(e) => setPassword(e.target.value)} />
      <div className="row">
        <button className="btn" onClick={() => go("in")}>Intră în cont</button>
        <button className="btn alt" onClick={() => go("up")}>Creează cont</button>
      </div>
      {msg && <p role="status" className="muted">{msg}</p>}
    </div>
  );
}

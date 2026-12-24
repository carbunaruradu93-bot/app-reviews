"use client";
import { useRef, useState } from "react";
import Link from "next/link";
import { useI18n } from "@/lib/i18n";
import { useDocTitle } from "@/components/useDocTitle";
import { BackIcon } from "@/components/icons";
import LaunchShell, { Finder } from "@/app/lansare/LaunchShell";

type Err = "invalid" | "unavailable" | "network";

export default function AccessForm({ open }: { open: boolean }) {
  const { t } = useI18n();
  const a = t.access;
  useDocTitle(t.docTitle.access);
  return (
    <LaunchShell>
      <div className="site-wrap access">
        <Finder>
          <div className="card access-card">
            <h1>{a.title}</h1>
            {open ? (
              <>
                <p className="muted">{a.openText}</p>
                {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- navigare completă, prin middleware */}
                <a className="btn btn-block" href="/">{a.openSite}</a>
                <form method="post" action="/api/preview/lock"><button type="submit" className="btn alt btn-block">{a.leave}</button></form>
              </>
            ) : <PinForm />}
          </div>
        </Finder>
        <Link href="/lansare" prefetch={false} className="back-link"><BackIcon />{a.back}</Link>
      </div>
    </LaunchShell>
  );
}

// PIN-ul e verificat doar pe server. `action` rămâne pe formular: PIN-ul corect merge și fără JavaScript
function PinForm() {
  const { t } = useI18n();
  const a = t.access;
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<Err | null>(null);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const body = new URLSearchParams({ pin: input.current?.value ?? "" });
    setBusy(true);
    setErr(null);
    let failed: Err;
    try {
      // PIN corect = 303 spre „/”: nu urmăm redirectul din fetch, ci navigăm (cookie-ul e deja salvat)
      const res = await fetch("/api/preview/unlock", { method: "POST", body, redirect: "manual" });
      if (res.type === "opaqueredirect") { window.location.assign("/"); return; }
      failed = res.status === 401 ? "invalid" : res.status === 503 ? "unavailable" : "network";
    } catch {
      failed = "network";
    }
    setErr(failed);
    setBusy(false);
    if (input.current) { input.current.value = ""; input.current.focus(); }
  }

  return (
    <form method="post" action="/api/preview/unlock" onSubmit={submit}>
      <p className="muted">{a.text}</p>
      <label htmlFor="pin">{a.pin}</label>
      <input ref={input} id="pin" name="pin" type="password" inputMode="numeric" pattern="[0-9]*" maxLength={8} required
        autoComplete="off" className="access-pin" aria-invalid={err === "invalid" || undefined} aria-describedby={err ? "pin-err" : undefined} />
      {err && <p id="pin-err" role="alert" className="err field-err">{a.errors[err]}</p>}
      <button type="submit" className="btn btn-block" aria-busy={busy}>{busy ? a.busy : a.enter}</button>
    </form>
  );
}

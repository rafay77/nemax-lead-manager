"use client";
import { useState, useTransition } from "react";
import { startCode, checkCode } from "@/app/actions";

type Setup = { id: string; qr: string; secret: string };

// First sign-in: link an authenticator app, then enter its code. After that: only the code.
export function CodeForm({ factorId }: { factorId: string | null }) {
  const [setup, setSetup] = useState<Setup | null>(null);
  const [err, setErr] = useState("");
  const [busy, start] = useTransition();
  const id = factorId ?? setup?.id;

  if (!id) return (
    <>
      <h1>Protect your login</h1>
      <p className="muted">Install Google Authenticator on your phone, then link it here. You need its 6-digit code to sign in, so a stolen password is not enough.</p>
      {err && <p className="lm-err">{err}</p>}
      <button className="btn btn-pri btn-wide" disabled={busy} onClick={() => start(async () => {
        const r = await startCode();
        if ("err" in r) setErr(r.err); else { setErr(""); setSetup(r); }
      })}>{busy ? "One moment" : "Link my phone"}</button>
    </>
  );

  return (
    <form className="lm-code" action={(f) => start(async () => {
      const r = await checkCode(id, String(f.get("code") ?? ""));
      if (r?.err) setErr(r.err);
    })}>
      <h1>{setup ? "Scan this code" : "Enter your code"}</h1>
      {setup ? (
        <>
          <p className="muted">In Google Authenticator tap +, then Scan a QR code.</p>
          <img src={setup.qr} alt="QR code for your authenticator app" width={200} height={200} className="lm-qr" />
          <details><summary>On this phone, or can&apos;t scan?</summary><p className="muted">Choose Enter a setup key and paste:</p><code>{setup.secret}</code></details>
        </>
      ) : <p className="muted">Open your authenticator app and type the 6 digits for Nemax Leads.</p>}
      {err && <p className="lm-err">{err}</p>}
      <input name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9 ]{6,7}" maxLength={7} placeholder="6-digit code" aria-label="6-digit code" required autoFocus />
      <button className="btn btn-pri btn-wide" disabled={busy}>{busy ? "Checking" : "Continue"}</button>
    </form>
  );
}

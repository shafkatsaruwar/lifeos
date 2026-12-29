"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Lock } from "lucide-react";
import { getClientAuth } from "@/lib/firebase";
import { closeLock, enterPin, isOpen, PIN_LENGTH, PIN_PROMPT, signedInJustNow, startPin, touchLock, WEB_IDLE_MS, type FinanceLock, type FinancePatch, type PinTask } from "@/lib/finance";

const digest = async (text: string) => {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(bytes), (byte) => byte.toString(16).padStart(2, "0")).join("");
};

/** Open until five quiet minutes pass, on this page or away from it. */
export function useFinanceLock(lock: FinanceLock | undefined) {
  const [, redraw] = useState(0);
  const refresh = useCallback(() => redraw((count) => count + 1), []);
  const open = isOpen(lock, WEB_IDLE_MS);
  useEffect(() => {
    if (!lock) return;
    const active = () => (isOpen(lock, WEB_IDLE_MS) ? touchLock() : refresh());
    const timer = window.setInterval(() => !isOpen(lock, WEB_IDLE_MS) && refresh(), 5_000);
    window.addEventListener("pointerdown", active, true);
    window.addEventListener("keydown", active, true);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("pointerdown", active, true);
      window.removeEventListener("keydown", active, true);
    };
  }, [lock, refresh]);
  return { open, refresh, lockNow: () => { closeLock(); refresh(); } };
}

export function PinEntry({ task, lock, onDone }: { task: PinTask; lock?: FinanceLock; onDone: (patch?: FinancePatch) => void }) {
  const [state, setState] = useState(() => startPin(task));
  const [pin, setPin] = useState("");
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => input.current?.focus(), [state]);
  const change = async (value: string) => {
    const next = value.replace(/\D/g, "").slice(0, PIN_LENGTH);
    setPin(next);
    if (next.length < PIN_LENGTH) return;
    const result = await enterPin(task, state, next, lock, digest);
    setPin("");
    if ("done" in result) onDone(result.patch);
    else setState(result);
  };
  return (
    <div className="fin-pin">
      <label htmlFor="fin-pin">{PIN_PROMPT[state.step]}</label>
      <input id="fin-pin" ref={input} type="password" inputMode="numeric" autoComplete="off" value={pin} disabled={pin.length === PIN_LENGTH} onChange={(event) => void change(event.target.value)} />
      <p className="fin-error" role="alert">{state.error}</p>
    </div>
  );
}

export function LockedFinance({ lock, onOpen, onReset }: { lock: FinanceLock; onOpen: () => void; onReset: () => void }) {
  const fresh = signedInJustNow(getClientAuth()?.currentUser?.metadata?.lastSignInTime);
  return (
    <section className="fin-glow fin-locked">
      <Lock size={28} />
      <h2>Finance is locked</h2>
      <PinEntry task="open" lock={lock} onDone={onOpen} />
      {fresh ? (
        <button type="button" className="fin-link" onClick={() => window.confirm("Turn off the PIN? You just signed in, so LifeOS knows it's you.") && onReset()}>Forgot it? Turn off the PIN</button>
      ) : (
        <p>Forgot it? Sign out of LifeOS and back in, then come here to turn it off.</p>
      )}
    </section>
  );
}

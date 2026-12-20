"use client";

import { useEffect, useState } from "react";
import { getClientAuth, signInWithGoogle, whenClientAuthReady } from "@/lib/firebase";

const PARAMS = ["client_id", "redirect_uri", "code_challenge", "code_challenge_method", "state"] as const;

export default function OAuthAuthorizePage() {
  const [email, setEmail] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    whenClientAuthReady().then((auth) => setEmail(auth?.currentUser?.email ?? null)).catch(() => {});
  }, []);

  async function connect() {
    setBusy(true);
    setError("");
    try {
      let user = getClientAuth()?.currentUser;
      if (!user) {
        await signInWithGoogle();
        user = getClientAuth()?.currentUser;
      }
      if (!user) throw new Error("Sign-in did not finish.");
      const query = new URLSearchParams(window.location.search);
      const body: Record<string, string> = { id_token: await user.getIdToken() };
      for (const name of PARAMS) body[name] = query.get(name) || "";
      const response = await fetch("/api/oauth/authorize", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      const result = (await response.json()) as { redirect?: string; error?: string };
      if (!response.ok || !result.redirect) throw new Error(result.error || "Could not connect.");
      window.location.href = result.redirect;
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not connect.");
      setBusy(false);
    }
  }

  return (
    <main style={{ minHeight: "100vh", display: "grid", placeItems: "center", padding: 24, fontFamily: "system-ui, sans-serif" }}>
      <div style={{ maxWidth: 380, width: "100%", textAlign: "center" }}>
        <h1 style={{ fontSize: 24, marginBottom: 8 }}>Connect LifeOS to Claude</h1>
        <p style={{ opacity: 0.7, marginBottom: 24 }}>
          Claude will be able to read your tasks, calendar, projects and notes.
          {email ? ` Signed in as ${email}.` : ""}
        </p>
        <button
          onClick={connect}
          disabled={busy}
          style={{ width: "100%", padding: "12px 16px", borderRadius: 10, border: "none", background: "#111", color: "#fff", fontSize: 16, cursor: "pointer" }}
        >
          {busy ? "Connecting…" : email ? "Allow" : "Sign in with Google"}
        </button>
        {error ? <p style={{ color: "#c0392b", marginTop: 16 }}>{error}</p> : null}
      </div>
    </main>
  );
}

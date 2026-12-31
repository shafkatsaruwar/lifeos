"use client";

import { Trash2 } from "lucide-react";
import { useState } from "react";
import { deleteAccount } from "@/lib/deleteAccount";

/** Two steps and a typed word, because there's no undo. */
export function DeleteAccount({ hasFiles }: { hasFiles: boolean }) {
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const run = async () => {
    setBusy(true);
    setError("");
    try {
      await deleteAccount({ hasFiles });
    } catch (problem) {
      const code = (problem as { code?: string })?.code ?? "";
      setError(
        /popup-closed|cancelled-popup/.test(code) ? "You didn't finish signing in, so nothing was deleted."
          : /popup-blocked/.test(code) ? "Your browser blocked the sign-in window, so nothing was deleted. Allow pop-ups and try again."
            : /login-left/.test(code) ? "Your data is gone, but the empty login is still there. Reload and try once more to remove it."
            : /user-mismatch/.test(code) ? "That's a different account, so nothing was deleted."
              : "Something went wrong, and your account is still here. Check your connection, reload, and try again.",
      );
      setBusy(false);
      return;
    }
    try {
      localStorage.clear();
      sessionStorage.clear();
      indexedDB.deleteDatabase("lifeos-files");
    } catch {
      // Private browsing keeps nothing anyway.
    }
    window.location.replace("/");
  };

  if (!open) {
    return <button type="button" className="danger-settings delete-account-open" onClick={() => setOpen(true)}><Trash2 size={15} aria-hidden /> Delete my account</button>;
  }
  return (
    <form className="delete-account" onSubmit={(event) => { event.preventDefault(); void run(); }}>
      <strong>Delete your account for good?</strong>
      <p>Every task, note, event, file and money record goes away, on all your devices. Nobody can bring it back. Want a copy? Go to Privacy &amp; data and export first.</p>
      <label>
        Type DELETE
        <input value={typed} onChange={(event) => setTyped(event.target.value)} autoComplete="off" autoCapitalize="characters" spellCheck={false} />
      </label>
      {error ? <p role="alert" className="delete-account-error">{error}</p> : null}
      <div>
        <button type="button" disabled={busy} onClick={() => { setOpen(false); setTyped(""); setError(""); }}>Keep my account</button>
        <button type="submit" className="danger-settings" disabled={busy || typed.trim() !== "DELETE"}>{busy ? "Deleting…" : "Sign in and delete"}</button>
      </div>
    </form>
  );
}

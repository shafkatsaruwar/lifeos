import { useCallback, useEffect, useMemo, useState } from "react";
import { get, onValue, ref, update } from "firebase/database";
import { applyPatch, isOpen, normalizeFinance, WEB_IDLE_MS, type FinancePatch } from "@/lib/finance";
import { getClientDatabase } from "@/lib/firebase";

const SLOW_MS = 8_000;

/**
 * Live Finance data. Each change writes only the records it touches, so a failed
 * load can't wipe anything. Nothing is written to the browser or the logs.
 */
export function useFinance(uid: string | null) {
  const [raw, setRaw] = useState<unknown>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "error">(uid ? "loading" : "ready");
  const [error, setError] = useState("");

  useEffect(() => {
    setRaw(null);
    setError("");
    setStatus(uid ? "loading" : "ready");
    const database = uid ? getClientDatabase() : null;
    if (!uid) return;
    if (!database) {
      setStatus("error");
      return;
    }
    const slow = window.setTimeout(() => setStatus((current) => (current === "loading" ? "error" : current)), SLOW_MS);
    const stop = onValue(
      ref(database, `users/${uid}/finance`),
      (snapshot) => {
        setRaw(snapshot.val());
        setStatus("ready");
      },
      () => setStatus("error"),
    );
    return () => {
      window.clearTimeout(slow);
      stop();
    };
  }, [uid]);

  const save = useCallback(
    (patch: FinancePatch) => {
      const database = uid ? getClientDatabase() : null;
      if (!uid || !database) {
        // The local test login has no account to save to.
        setRaw((current: unknown) => applyPatch(current, patch));
        return;
      }
      setError("");
      const slow = window.setTimeout(() => setError("Still saving. Check your connection and keep this page open."), SLOW_MS);
      update(ref(database, `users/${uid}/finance`), patch)
        .then(() => setError(""))
        .catch(() => setError("That didn't save. Check your connection and try again."))
        .finally(() => window.clearTimeout(slow));
    },
    [uid],
  );

  const data = useMemo(() => normalizeFinance(raw), [raw]);
  return { data, status, error, save };
}

/** Finance and the old Treasury budget, for a full export. Null while the PIN lock is closed. Throws when they can't be read. */
export async function loadMoney(uid: string): Promise<Record<string, unknown> | null> {
  const database = getClientDatabase();
  if (!database) throw new Error("No database");
  const [finance, treasuryOS] = await Promise.all(["finance", "treasuryOS"].map((key) => get(ref(database, `users/${uid}/${key}`))));
  const value = finance.val();
  if (!isOpen(normalizeFinance(value).settings.lock, WEB_IDLE_MS)) return null;
  if (value?.settings) delete value.settings.lock;
  return { finance: value, treasuryOS: treasuryOS.val() };
}

export async function eraseMoney(uid: string): Promise<void> {
  const database = getClientDatabase();
  if (!database) throw new Error("No database");
  await update(ref(database, `users/${uid}`), { finance: null, treasuryOS: null });
}

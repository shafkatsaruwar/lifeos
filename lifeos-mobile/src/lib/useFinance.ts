import { onValue, ref, update } from "firebase/database";
import { useCallback, useEffect, useMemo, useState } from "react";
import { database } from "./firebase";
import { normalizeFinance, type FinancePatch } from "./finance";

const SLOW_MS = 8_000;

/**
 * Live Finance data, read only while the Finance tab is mounted. Each change writes only
 * the records it touches, so a failed load can't wipe anything. Never logged.
 */
export function useFinance(uid: string) {
  const [raw, setRaw] = useState<unknown>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [error, setError] = useState("");

  useEffect(() => {
    setRaw(null);
    setError("");
    setStatus(database ? "loading" : "error");
    if (!database) return;
    const slow = setTimeout(() => setStatus((current) => (current === "loading" ? "error" : current)), SLOW_MS);
    const stop = onValue(
      ref(database, `users/${uid}/finance`),
      (snapshot) => {
        setRaw(snapshot.val());
        setStatus("ready");
      },
      () => setStatus("error"),
    );
    return () => {
      clearTimeout(slow);
      stop();
    };
  }, [uid]);

  const save = useCallback(
    (patch: FinancePatch) => {
      if (!database) return;
      setError("");
      const slow = setTimeout(() => setError("Still saving. Check your connection and keep LifeOS open."), SLOW_MS);
      update(ref(database, `users/${uid}/finance`), patch)
        .then(() => setError(""))
        .catch(() => setError("That didn't save. Check your connection and try again."))
        .finally(() => clearTimeout(slow));
    },
    [uid],
  );

  const data = useMemo(() => normalizeFinance(raw), [raw]);
  return { data, status, error, save };
}

import { onValue, ref, runTransaction } from "firebase/database";
import { useCallback, useEffect, useMemo, useState } from "react";
import { normalizeCareerHub } from "./career/careerHelpers";
import type { CareerHub } from "./career/careerTypes";
import type { Change } from "./careerField";
import { database } from "./firebase";

const SLOW_MS = 8_000;

/**
 * Live career data. A change is made to the cloud's own copy, not to what this phone last saw,
 * so it can't undo something added on the website a minute ago.
 */
export function useCareer(uid: string, start: unknown) {
  const [raw, setRaw] = useState<unknown>(start);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!database) return;
    return onValue(ref(database, `users/${uid}/career`), (snapshot) => setRaw(snapshot.val()), () => setError("Couldn't get the newest version. Check your connection."));
  }, [uid]);

  const change = useCallback(
    async (apply: Change): Promise<CareerHub | null> => {
      if (!database) return null;
      setError("");
      const slow = setTimeout(() => setError("Still saving. Check your connection and keep LifeOS open."), SLOW_MS);
      let problem = "";
      try {
        const result = await runTransaction(
          ref(database, `users/${uid}/career`),
          (current: Record<string, unknown> | null) => {
            // With nothing cached this first runs on null. Firebase sees that's not what it has and runs it again on the real thing.
            const next = apply(normalizeCareerHub(current));
            problem = "error" in next ? next.error : "";
            return problem ? current : JSON.parse(JSON.stringify({ ...current, ...next }));
          },
          { applyLocally: false },
        );
        setError(problem);
        return problem ? null : normalizeCareerHub(result.snapshot.val());
      } catch {
        setError("That didn't save. Check your connection and try again.");
        return null;
      } finally {
        clearTimeout(slow);
      }
    },
    [uid],
  );

  const hub = useMemo(() => normalizeCareerHub(raw), [raw]);
  return { hub, error, change };
}

import AsyncStorage from "@react-native-async-storage/async-storage";
import { onValue, ref, update } from "firebase/database";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { AppState } from "react-native";
import { biometricCheck } from "./biometrics";
import { database } from "./firebase";
import { LifeOSContext, useLifeOS } from "./LifeOSContext";
import { readSabr, type Patch, type Sabr } from "./sabr";
import { sabrTheme } from "./theme";

const SLOW_MS = 8_000;
/** Kept on this phone. Face ID is about who's holding it. */
const FACE_KEY = "lifeos-sabr-face";

type State = {
  data: Sabr;
  status: "loading" | "ready" | "error";
  error: string;
  save: (patch: Patch) => void;
  /** Body & Energy and the journal wait behind Face ID. */
  locked: boolean;
  face: boolean;
  open: () => void;
  setFace: (on: boolean) => void;
};
const SabrContext = createContext<State | null>(null);

export function useSabr(): State {
  const state = useContext(SabrContext);
  if (!state) throw new Error("Sabr has not loaded yet");
  return state;
}

/**
 * Read only while the Sabr tab is open, and each change writes only what it touches, like Finance.
 * It lives at its own path, so the website, exports and the assistant connection never load it. Never logged.
 */
export function SabrProvider({ children }: { children: ReactNode }) {
  const life = useLifeOS();
  const { uid } = life.user;
  const [raw, setRaw] = useState<unknown>(null);
  const [status, setStatus] = useState<State["status"]>("loading");
  const [error, setError] = useState("");
  const [face, setFaceOn] = useState<boolean | null>(null);
  const [opened, setOpened] = useState(false);

  useEffect(() => {
    setRaw(null);
    setError("");
    setStatus(database ? "loading" : "error");
    if (!database) return;
    const slow = setTimeout(() => setStatus((current) => (current === "loading" ? "error" : current)), SLOW_MS);
    const stop = onValue(
      ref(database, `users/${uid}/sabr`),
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
    (patch: Patch) => {
      if (!database) return;
      setError("");
      const slow = setTimeout(() => setError("Still saving. Keep LifeOS open for a moment."), SLOW_MS);
      update(ref(database, `users/${uid}/sabr`), patch)
        .then(() => setError(""))
        .catch(() => setError("That didn't save. Check your connection and try again."))
        .finally(() => clearTimeout(slow));
    },
    [uid],
  );

  useEffect(() => {
    void AsyncStorage.getItem(FACE_KEY).then((saved) => setFaceOn(saved === "on"), () => setFaceOn(false));
    // Face ID itself only makes the app inactive. Leaving it is "background".
    const sub = AppState.addEventListener("change", (next) => next === "background" && setOpened(false));
    return () => sub.remove();
  }, []);
  const ask = useCallback(() => biometricCheck({ promptMessage: "Open your private pages", cancelLabel: "Not now", disableDeviceFallback: false }), []);
  const open = useCallback(() => void ask().then((ok) => ok && setOpened(true)), [ask]);
  const setFace = useCallback(
    (on: boolean) =>
      void ask().then((ok) => {
        if (!ok) return;
        setFaceOn(on);
        setOpened(true);
        void AsyncStorage.setItem(FACE_KEY, on ? "on" : "off");
      }),
    [ask],
  );

  const data = useMemo(() => readSabr(raw), [raw]);
  const state = useMemo(
    () => ({ data, status, error, save, locked: face !== false && !opened, face: face === true, open, setFace }),
    [data, status, error, save, face, opened, open, setFace],
  );
  const themed = useMemo(() => ({ ...life, theme: sabrTheme(life.dark) }), [life]);
  return (
    <LifeOSContext.Provider value={themed}>
      <SabrContext.Provider value={state}>{children}</SabrContext.Provider>
    </LifeOSContext.Provider>
  );
}

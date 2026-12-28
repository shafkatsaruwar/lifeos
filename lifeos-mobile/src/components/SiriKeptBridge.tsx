import { useEffect, useRef } from "react";
import { Alert, AppState, Linking, type AppStateStatus } from "react-native";
import { useLifeOS } from "../lib/LifeOSContext";
import {
  drainPendingKeptCommands,
  isKeptUrl,
  parseKeptUrl,
  type PendingKeptCommand,
} from "../lib/siri/kept";
import { executeKeptCommand } from "../lib/kept/shared";
import { loadKeptHub, saveKeptHub } from "../lib/kept/store";
import { navigationRef } from "../navigation/navigationRef";

/** Handles Siri Remember/Find Kept intents via App Group + deep links. */
export function SiriKeptBridge() {
  const { user } = useLifeOS();
  const busyRef = useRef(false);

  useEffect(() => {
    const apply = async (command: PendingKeptCommand) => {
      if (busyRef.current) return;
      busyRef.current = true;
      try {
        // If this fails, stop. Saving on top of an empty hub would erase the real one.
        const hub = await loadKeptHub(user.uid);
        const result = executeKeptCommand(
          hub,
          command.kind === "SAVE"
            ? { kind: "SAVE", name: command.name, location: command.location }
            : { kind: "FIND", query: command.query },
          { includePrivate: true },
        );
        if (result.ok && (command.kind === "SAVE")) {
          await saveKeptHub(user.uid, result.hub);
        }
        Alert.alert("Kept", result.message);
        const tryNav = (attempt: number) => {
          if (navigationRef.isReady()) {
            navigationRef.navigate("KeptTab" as never);
            return;
          }
          if (attempt >= 15) return;
          setTimeout(() => tryNav(attempt + 1), 100);
        };
        tryNav(0);
      } catch (error) {
        console.warn("[siri-kept] apply failed", error);
        Alert.alert("Kept", "Couldn’t reach Kept, so nothing changed. Check your connection and try again.");
      } finally {
        busyRef.current = false;
      }
    };

    const applyUrl = (url: string | null) => {
      if (!url || !isKeptUrl(url)) return;
      const command = parseKeptUrl(url);
      if (command) void apply(command);
    };

    const drain = async () => {
      const pending = await drainPendingKeptCommands();
      for (const command of pending) await apply(command);
    };

    void Linking.getInitialURL()
      .then(applyUrl)
      .catch((error) => console.warn("[SiriKeptBridge] getInitialURL failed", error));
    void drain();

    const linkSub = Linking.addEventListener("url", ({ url }) => applyUrl(url));
    const appSub = AppState.addEventListener("change", (state: AppStateStatus) => {
      if (state === "active") void drain();
    });

    return () => {
      linkSub.remove();
      appSub.remove();
    };
  }, [user.uid]);

  return null;
}

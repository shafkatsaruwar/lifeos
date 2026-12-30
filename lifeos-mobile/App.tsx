import * as WebBrowser from "expo-web-browser";
import { onAuthStateChanged, type User } from "firebase/auth";
import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, Alert, AppState as RNAppState, StyleSheet, Text, useColorScheme } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import {
  auth,
  deleteNotebookPageRemote,
  emptyWorkspace,
  firebaseConfigured,
  loadWorkspace,
  saveNotebookPage,
  protectHubs,
  saveSettings,
  saveWorkspacePart,
  subscribeWorkspacePart,
} from "./src/lib/firebase";
import { RootErrorBoundary } from "./src/components/RootErrorBoundary";
import { normalizeTimeTracking } from "./src/lib/timeTracking";
import { readOnboardingComplete, writeOnboardingComplete } from "./src/lib/onboardingCache";
import { shouldPersistOnboardingComplete } from "./src/lib/onboardingGate";
import { mergeSettingsWithEnvironmentDefaults } from "../lib/settingsDefaults";
import { applySettings, changedSettings, unsavedSwitches } from "../lib/settingsPatch";
import { resolveDarkAppearance } from "../lib/appearancePrefs";
import { clearCachedPageInk } from "./src/lib/inkCache";
import type { NotebookPage, Task, Workspace } from "./src/types";
import { LifeOSContext, type AppState } from "./src/lib/LifeOSContext";
import { migrateLegacyNotesToNotebooks } from "./src/lib/notebooks";
import { resolveTheme } from "./src/lib/theme";
import { SignIn } from "./src/components/Auth";
import { FocusLiveActivityBridge } from "./src/components/FocusLiveActivityBridge";
import { NotificationsBridge } from "./src/components/NotificationsBridge";
import { FocusEnforcerBridge } from "./src/components/FocusEnforcerBridge";
import { ExecutiveBridge } from "./src/components/ExecutiveBridge";
import { SynapseImportBridge } from "./src/components/SynapseImportBridge";
import { IcsImportReviewHost } from "./src/components/IcsImportReviewHost";
import { ShareInboxBridge } from "./src/components/ShareInboxBridge";
import { SiriTaskBridge } from "./src/components/SiriTaskBridge";
import { WidgetsBridge } from "./src/components/WidgetsBridge";

const SILENT_SYNC_MS = 60_000;

/** Lazy so cold start does not evaluate every screen module before auth. */
function AppShell() {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { RootNavigator } = require("./src/navigation/RootNavigator") as typeof import("./src/navigation/RootNavigator");
  return (
    <>
      <SynapseImportBridge />
      <ShareInboxBridge />
      <IcsImportReviewHost />
      <FocusLiveActivityBridge />
      <NotificationsBridge />
      <FocusEnforcerBridge />
      <ExecutiveBridge />
      <WidgetsBridge />
      <SiriTaskBridge />
      <RootNavigator />
    </>
  );
}

function inkHasData(ink: NotebookPage["ink"] | undefined): boolean {
  if (!ink) return false;
  if (typeof ink.data === "string" && ink.data.length > 0) return true;
  if (typeof ink.pencilKitData === "string" && ink.pencilKitData.length > 0) return true;
  return (ink.strokes?.length ?? 0) > 0;
}

export default function App() {
  const systemDark = useColorScheme() === "dark";
  const [user, setUser] = useState<User | null>(null);
  const [workspace, setWorkspace] = useState<Workspace | null>(null);
  const [loading, setLoading] = useState(true);
  const [onboardingReplay, setOnboardingReplay] = useState(false);
  const pendingWrites = useRef(0);
  /** Wall-clock of last successful local write — silent sync must not apply a fetch that started earlier. */
  const lastWriteAt = useRef(0);
  const dark = resolveDarkAppearance({
    themeMode: workspace?.settings.themeMode,
    personality: workspace?.settings.personality,
    systemDark,
  });
  const theme = resolveTheme(dark, workspace?.settings.accent);

  // OTA disabled in native config (updates.enabled: false) until launch is stable.
  // Do not call Updates.reloadAsync() — it raced ErrorRecovery and caused SIGABRT.

  // Defer void TurboModule calls until after first paint. On RN 0.81 prebuilt,
  // an NSException inside an async void method corrupted Hermes (build 71
  // SIGSEGV). Source build patches that path; still avoid cold-start races.
  useEffect(() => {
    try {
      WebBrowser.maybeCompleteAuthSession();
    } catch (error) {
      console.warn("[LifeOS] maybeCompleteAuthSession failed", error);
    }
  }, []);

  useEffect(() => {
    if (!firebaseConfigured || !auth) {
      setLoading(false);
      setUser(null);
      setWorkspace(null);
      return;
    }
    let cancelled = false;
    // Wait until AsyncStorage persistence has restored (or confirmed null)
    // before showing SignIn — avoids a false logged-out flash on cold start.
    void auth
      .authStateReady()
      .then(() => {
        if (cancelled) return;
        setUser(auth.currentUser);
        setLoading(false);
        if (!auth.currentUser) setWorkspace(null);
      })
      .catch((error) => {
        console.warn("[LifeOS] authStateReady failed", error);
        if (cancelled) return;
        setLoading(false);
        setUser(null);
        setWorkspace(null);
      });
    const unsub = onAuthStateChanged(auth, (nextUser) => {
      if (cancelled) return;
      setUser(nextUser);
      setLoading(false);
      if (!nextUser) setWorkspace(null);
    });
    return () => {
      cancelled = true;
      unsub();
    };
  }, []);

  // Every save replaces a whole list in the cloud. Until the real data has loaded,
  // what's on screen is blank, and saving it would erase everything.
  const cloudLoaded = useRef(false);
  /** Settings as the cloud has them, before defaults. */
  const cloudSettings = useRef<Workspace["settings"]>({});
  const lastBlockedAlert = useRef(0);

  /** Prefer newer local notebook pages so a stale fetch can't wipe ink. */
  const mergeRemoteWorkspace = useCallback((local: Workspace, remote: Workspace): Workspace => {
    const mergedPages = { ...remote.notebookPages };
    for (const [id, localPage] of Object.entries(local.notebookPages)) {
      const remotePage = mergedPages[id];
      if (!remotePage) {
        mergedPages[id] = localPage;
        continue;
      }
      const localTs = localPage.updatedAt ?? "";
      const remoteTs = remotePage.updatedAt ?? "";
      // Never let a remote page without ink erase local strokes — sync races do this often.
      if (inkHasData(localPage.ink) && !inkHasData(remotePage.ink)) {
        mergedPages[id] = {
          ...remotePage,
          ...localPage,
          ink: localPage.ink,
          updatedAt: localTs > remoteTs ? localTs : remotePage.updatedAt,
        };
        continue;
      }
      if (localTs > remoteTs) {
        mergedPages[id] = localPage;
      }
    }
    return {
      ...remote,
      notebookPages: mergedPages,
      settings: {
        ...remote.settings,
        onboardingCompletedAt:
          local.settings.onboardingCompletedAt || remote.settings.onboardingCompletedAt,
        onboardingVersion: remote.settings.onboardingVersion ?? local.settings.onboardingVersion,
        onboardingStartedAt: remote.settings.onboardingStartedAt ?? local.settings.onboardingStartedAt,
      },
    };
  }, []);

  const sync = useCallback(async () => {
    if (!user) return;
    if (pendingWrites.current > 0) return;
    const startedAt = Date.now();
    try {
      const next = await loadWorkspace(user.uid);
      cloudLoaded.current = true;
      cloudSettings.current = next.settings;
      if (pendingWrites.current > 0 || lastWriteAt.current >= startedAt) return;
      setWorkspace((current) => (current ? mergeRemoteWorkspace(current, next) : next));
    } catch (error: any) {
      Alert.alert("Could not sync", error?.message || "Try again in a moment.");
    }
  }, [user, mergeRemoteWorkspace]);

  /** Pull latest Firebase data with no UI chrome — used by the 60s poll. */
  const silentSync = useCallback(async () => {
    if (!user || pendingWrites.current > 0) return;
    const startedAt = Date.now();
    try {
      const next = await loadWorkspace(user.uid);
      cloudLoaded.current = true;
      cloudSettings.current = next.settings;
      // A local write started or finished while we were fetching — keep optimistic state.
      if (pendingWrites.current > 0 || lastWriteAt.current >= startedAt) return;
      setWorkspace((current) => (current ? mergeRemoteWorkspace(current, next) : next));
    } catch {
      // Stay quiet; the next tick (or manual Sync) can retry.
    }
  }, [user, mergeRemoteWorkspace]);

  useEffect(() => {
    if (!user) return;
    cloudLoaded.current = false;
    // Initial load is a full replace (no local optimistic state yet).
    loadWorkspace(user.uid)
      .then(async (next) => {
        cloudLoaded.current = true;
        cloudSettings.current = next.settings;
        await protectHubs(user.uid, next.settings).catch((error) => console.warn("[LifeOS] hub switches not copied", error));
        next = {
          ...next,
          settings: mergeSettingsWithEnvironmentDefaults({}, next.settings),
        };
        const cachedAt = await readOnboardingComplete(user.uid);
        if (!next.settings.onboardingCompletedAt) {
          const healedAt =
            cachedAt ||
            (shouldPersistOnboardingComplete({ settings: next.settings, workspace: next, deviceCompletedAt: cachedAt })
              ? new Date().toISOString()
              : null);
          if (healedAt) {
            const settings = {
              ...next.settings,
              onboardingCompletedAt: healedAt,
              onboardingVersion: next.settings.onboardingVersion ?? 1,
            };
            next = { ...next, settings };
            pendingWrites.current += 1;
            try {
              await writeOnboardingComplete(user.uid, healedAt);
              await saveSettings(user.uid, { ...unsavedSwitches(cloudSettings.current, settings), onboardingCompletedAt: healedAt, onboardingVersion: settings.onboardingVersion });
              lastWriteAt.current = Date.now();
            } finally {
              pendingWrites.current = Math.max(0, pendingWrites.current - 1);
            }
          }
        } else {
          void writeOnboardingComplete(user.uid, next.settings.onboardingCompletedAt);
        }
        const { hub, pages, migratedIds } = migrateLegacyNotesToNotebooks(
          next.notes,
          next.notebookHub,
          next.notebookPages,
        );
        if (!migratedIds.length) {
          setWorkspace(next);
          return;
        }
        const migrated = { ...next, notebookHub: hub, notebookPages: pages };
        setWorkspace(migrated);
        pendingWrites.current += 1;
        try {
          await saveWorkspacePart(user.uid, "notebookHub", hub);
          for (const page of Object.values(pages)) {
            if (migratedIds.some((id) => hub.notebooks.find((n) => n.context?.legacyNoteId === id)?.id === page.notebookId)) {
              await saveNotebookPage(user.uid, page);
            }
          }
        } finally {
          pendingWrites.current = Math.max(0, pendingWrites.current - 1);
          lastWriteAt.current = Date.now();
        }
      })
      .catch((error) => {
        console.warn("[LifeOS] initial workspace load failed", error);
        if (cloudLoaded.current) return; // A later step failed, not the load.
        Alert.alert("Could not load LifeOS", "Your data is safe, but it can’t be shown or changed until LifeOS reconnects. Check your connection.");
        // Never leave the user stuck on the opening spinner.
        setWorkspace({
          ...emptyWorkspace,
          settings: mergeSettingsWithEnvironmentDefaults({}, emptyWorkspace.settings),
        });
      });
  }, [user]);

  // Focus pause/resume must land on the other device immediately — polling
  // every 60s left the web timer running after an iPhone pause.
  useEffect(() => {
    if (!user) return;
    return subscribeWorkspacePart(user.uid, "tasks", (value) => {
      if (pendingWrites.current > 0) return;
      const tasks: Task[] = Array.isArray(value)
        ? value
        : value && typeof value === "object"
          ? Object.values(value as Record<string, Task>)
          : [];
      setWorkspace((current) => (current ? { ...current, tasks } : current));
    });
  }, [user]);

  useEffect(() => {
    if (!user) return;
    return subscribeWorkspacePart(user.uid, "timeTracking", (value) => {
      if (pendingWrites.current > 0) return;
      setWorkspace((current) => (current ? { ...current, timeTracking: normalizeTimeTracking(value) } : current));
    });
  }, [user]);

  // Keep phone + web in step:
  // and once immediately when returning from background. No toasts/alerts.
  useEffect(() => {
    if (!user) return;
    let timer: ReturnType<typeof setInterval> | null = null;
    const start = () => {
      if (timer) return;
      timer = setInterval(() => {
        void silentSync();
      }, SILENT_SYNC_MS);
    };
    const stop = () => {
      if (!timer) return;
      clearInterval(timer);
      timer = null;
    };
    if (RNAppState.currentState === "active") start();
    const sub = RNAppState.addEventListener("change", (state) => {
      if (state === "active") {
        void silentSync();
        start();
      } else {
        stop();
      }
    });
    return () => {
      stop();
      sub.remove();
    };
  }, [user, silentSync]);

  /** False, with a warning, until the real data is here. */
  const canSave = useCallback(() => {
    if (cloudLoaded.current) return true;
    // Background writers can land here too, so don't stack alerts.
    if (Date.now() - lastBlockedAlert.current > 15_000) {
      lastBlockedAlert.current = Date.now();
      Alert.alert("Not saved", "LifeOS hasn’t loaded your data yet, so it didn’t save over it. Check your connection and try again in a moment.");
    }
    void silentSync();
    return false;
  }, [silentSync]);

  const write = useCallback(async (save: () => Promise<void>) => {
    pendingWrites.current += 1;
    try {
      await save();
      lastWriteAt.current = Date.now();
    } catch (error: any) {
      Alert.alert("Could not save", error.message);
    } finally {
      pendingWrites.current -= 1;
    }
  }, []);

  /** Screens hand over all their settings. `shown` is what they started from, so only the difference is saved. */
  const saveSettingsChange = async (shown: Workspace["settings"], value: Workspace["settings"]) => {
    if (!user || !canSave()) return;
    const change = changedSettings(shown, value);
    if (!Object.keys(change).length) return;
    const patch = { ...unsavedSwitches(cloudSettings.current, shown), ...change };
    cloudSettings.current = applySettings(cloudSettings.current, patch);
    setWorkspace((current) => (current ? { ...current, settings: applySettings(current.settings, change) } : current));
    await write(() => saveSettings(user.uid, patch));
  };

  // Optimistic-update + persist pattern: update local state immediately so
  // the UI feels instant, then write through to Firebase in the background.
  // Covers every top-level Workspace key, old and new (tasks, projects,
  // notes, settings, classes, calendar, brain, resources).
  const savePart = useCallback(
    async <K extends keyof Workspace>(key: K, value: Workspace[K]) => {
      if (!user || !workspace) return;
      if (!canSave()) return;
      setWorkspace((current) => (current ? { ...current, [key]: value } : current));
      await write(() => saveWorkspacePart(user.uid, key, value));
    },
    [user, workspace, canSave, write],
  );

  const upsertNotebookPage = useCallback(
    async (page: NotebookPage) => {
      if (!user) return;
      // Merge against latest local page so a stale caller can't drop ink/text.
      let toSave: NotebookPage = page;
      setWorkspace((current) => {
        if (!current) return current;
        const prev = current.notebookPages[page.id];
        toSave = prev ? { ...prev, ...page, id: page.id } : page;
        // Keep strokes unless the incoming page explicitly carries ink data.
        if (!inkHasData(toSave.ink) && inkHasData(prev?.ink)) {
          toSave = { ...toSave, ink: prev!.ink };
        }
        return {
          ...current,
          notebookPages: { ...current.notebookPages, [page.id]: toSave },
        };
      });
      pendingWrites.current += 1;
      try {
        await saveNotebookPage(user.uid, toSave);
        lastWriteAt.current = Date.now();
      } catch (error: any) {
        Alert.alert("Could not save page", error.message);
      } finally {
        pendingWrites.current -= 1;
      }
    },
    [user],
  );

  const deleteNotebookPage = useCallback(
    async (pageId: string) => {
      if (!user) return;
      setWorkspace((current) => {
        if (!current) return current;
        const next = { ...current.notebookPages };
        delete next[pageId];
        return { ...current, notebookPages: next };
      });
      pendingWrites.current += 1;
      try {
        await clearCachedPageInk(pageId);
        await deleteNotebookPageRemote(user.uid, pageId);
        lastWriteAt.current = Date.now();
      } catch (error: any) {
        Alert.alert("Could not delete page", error.message);
      } finally {
        pendingWrites.current -= 1;
      }
    },
    [user],
  );

  if (loading || (user && !workspace)) {
    return (
      <GestureHandlerRootView style={styles.root}>
        <SafeAreaProvider>
          <SafeAreaView style={[styles.loader, { backgroundColor: theme.bg }]}>
            <ActivityIndicator color={theme.accent} />
            <Text style={{ color: theme.muted, marginTop: 12, fontSize: 14 }}>Opening LifeOS…</Text>
          </SafeAreaView>
        </SafeAreaProvider>
      </GestureHandlerRootView>
    );
  }

  if (!user) {
    return (
      <GestureHandlerRootView style={styles.root}>
        <SafeAreaProvider>
          <SignIn />
        </SafeAreaProvider>
      </GestureHandlerRootView>
    );
  }

  const state: AppState = {
    user,
    workspace: workspace!,
    theme,
    dark,
    sync,
    updateTasks: (value) => savePart("tasks", value),
    updateProjects: (value) => savePart("projects", value),
    updateNotes: (value) => savePart("notes", value),
    updateSettings: (value) => {
      if (value.onboardingCompletedAt) {
        void writeOnboardingComplete(user.uid, value.onboardingCompletedAt);
      }
      return saveSettingsChange(workspace!.settings, value);
    },
    updateClasses: (value) => savePart("classes", value),
    updateCalendar: (value) => savePart("calendar", value),
    updateCalendars: (value) => savePart("calendars", value),
    updateBrain: (value) => savePart("brain", value),
    updateResources: (value) => savePart("resources", value),
    updateLife: (value) => savePart("life", value),
    updateSchool: (value) => savePart("school", value),
    updateWork: (value) => savePart("work", value),
    updateCareer: (value) => savePart("career", value),
    updateTimeTracking: (value) => savePart("timeTracking", value),
    updateNotebookHub: (value) => savePart("notebookHub", value),
    upsertNotebookPage,
    deleteNotebookPage,
    onboardingReplay,
    startOnboardingReplay: () => setOnboardingReplay(true),
    clearOnboardingReplay: () => setOnboardingReplay(false),
  };

  return (
    <RootErrorBoundary>
      <GestureHandlerRootView style={styles.root}>
        <SafeAreaProvider>
          <LifeOSContext.Provider value={state}>
            <AppShell />
          </LifeOSContext.Provider>
        </SafeAreaProvider>
      </GestureHandlerRootView>
    </RootErrorBoundary>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  loader: { flex: 1, alignItems: "center", justifyContent: "center" },
});

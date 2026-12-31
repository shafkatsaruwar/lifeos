import { useEffect, useMemo, useRef } from "react";
import { AppState } from "react-native";
import {
  CAREER_PREFIX,
  MONEY_PREFIX,
  Notifications,
  navigateFromNotification,
  planCareerAlerts,
  planMoneyAlerts,
  replaceNotifications,
  resolveNotificationPrefs,
  scheduleWorkspaceNotificationSync,
  type NotifPayload,
  type PlannedNotification,
} from "../lib/notifications";
import { ensureNotificationHandler } from "../lib/notifications/schedule";
import { useLifeOS } from "../lib/LifeOSContext";
import { readField } from "../lib/careerField";
import { CAREER_PAGE_ENABLED } from "../lib/careerPage";
import { toDateKey } from "../lib/helpers";
import { useMinute } from "../lib/house";
import { useCareer } from "../lib/useCareer";
import { planNoSpendAlerts } from "../lib/noSpend";
import { MOST, planPlaceAlerts } from "../lib/placePlan";
import { placesNeedBuild, replacePlaceAlerts, usePlaces, useVisits } from "../lib/places";
import { useFinance } from "../lib/useFinance";

/**
 * Keeps local schedules in sync with workspace data and routes notification taps.
 */
export function NotificationsBridge() {
  const { workspace } = useLifeOS();
  const ready = useRef(false);

  useEffect(() => {
    ensureNotificationHandler();
  }, []);

  useEffect(() => {
    scheduleWorkspaceNotificationSync(workspace);
  }, [workspace]);

  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") scheduleWorkspaceNotificationSync(workspace);
    });
    return () => sub.remove();
  }, [workspace]);

  useEffect(() => {
    const responseSub = Notifications.addNotificationResponseReceivedListener((response) => {
      const data = response.notification.request.content.data as NotifPayload | undefined;
      navigateFromNotification(data);
    });

    void Notifications.getLastNotificationResponseAsync().then((response) => {
      if (!response || ready.current) return;
      ready.current = true;
      const data = response.notification.request.content.data as NotifPayload | undefined;
      // Delay until navigation tree mounts.
      setTimeout(() => navigateFromNotification(data), 400);
    });

    return () => {
      responseSub.remove();
    };
  }, []);

  const prefs = resolveNotificationPrefs(workspace.settings);
  return (
    <>
      {prefs.enabled && prefs.money && workspace.settings.enableTreasuryOS !== false ? <MoneyAlerts details={prefs.moneyDetails} /> : null}
      {prefs.enabled && !placesNeedBuild() ? <PlaceAlerts tasks={prefs.tasks} money={prefs.money && workspace.settings.enableTreasuryOS !== false} /> : null}
      {prefs.enabled && prefs.careers && CAREER_PAGE_ENABLED ? <CareerAlerts /> : null}
    </>
  );
}

/** Keeps one kind of alert matching the data. Turning it off or signing out takes them all back. */
function useAlerts(prefix: string, planned: PlannedNotification[] | null) {
  const key = planned && JSON.stringify(planned);
  const latest = useRef(planned);
  latest.current = planned;
  useEffect(() => {
    if (key === null) return;
    void replaceNotifications(prefix, latest.current ?? []);
  }, [prefix, key]);
  useEffect(() => () => void replaceNotifications(prefix, []), [prefix]);
}

function MoneyAlerts({ details }: { details: boolean }) {
  const { user } = useLifeOS();
  const { data, status } = useFinance(user.uid);
  const today = toDateKey(useMinute());
  const planned = useMemo(() => (status === "ready" ? planMoneyAlerts(data, today, details) : null), [data, status, today, details]);
  useAlerts(MONEY_PREFIX, planned);
  return null;
}

/** The iPhone watches these places by itself. Only touched when something about them changes. */
function PlaceAlerts({ tasks, money }: { tasks: boolean; money: boolean }) {
  const { workspace } = useLifeOS();
  const places = usePlaces();
  const visits = useVisits();
  const now = useMinute();
  const planned =
    places &&
    JSON.stringify([...(money ? planNoSpendAlerts(places, visits, workspace.calendar, now) : []), ...(tasks ? planPlaceAlerts(workspace.tasks, places) : [])].slice(0, MOST));
  useEffect(() => {
    if (planned !== null) void replacePlaceAlerts(JSON.parse(planned));
  }, [planned]);
  useEffect(() => () => void replacePlaceAlerts([]), []);
  return null;
}

function CareerAlerts() {
  const { user, workspace } = useLifeOS();
  const { hub } = useCareer(user.uid, workspace.career);
  const today = toDateKey(useMinute());
  useAlerts(CAREER_PREFIX, useMemo(() => planCareerAlerts(readField(hub, today).seeds, today), [hub, today]));
  return null;
}

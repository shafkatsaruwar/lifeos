import * as Notifications from "expo-notifications";
import { Platform } from "react-native";
import type { PlannedNotification } from "./types";

let handlerReady = false;

/** Call once after first paint — avoid void TurboModule work at import. */
export function ensureNotificationHandler() {
  if (handlerReady) return;
  handlerReady = true;
  try {
    Notifications.setNotificationHandler({
      handleNotification: async () => ({
        shouldShowBanner: true,
        shouldShowList: true,
        shouldPlaySound: true,
        shouldSetBadge: false,
      }),
    });
  } catch (error) {
    console.warn("[LifeOS] setNotificationHandler failed", error);
  }
}

let channelReady = false;

export async function ensureAndroidChannel() {
  if (Platform.OS !== "android" || channelReady) return;
  await Notifications.setNotificationChannelAsync("lifeos-default", {
    name: "LifeOS",
    importance: Notifications.AndroidImportance.DEFAULT,
  });
  channelReady = true;
}

export async function cancelNotificationIds(ids: string[]) {
  await Promise.all(ids.map((id) => Notifications.cancelScheduledNotificationAsync(id).catch(() => undefined)));
}

export async function cancelAllLifeOSNotifications() {
  await Notifications.cancelAllScheduledNotificationsAsync();
}

export async function schedulePlanned(items: PlannedNotification[]) {
  await ensureAndroidChannel();
  for (const item of items) {
    if (item.fireAt.getTime() <= Date.now() + 2_000) continue;
    try {
      await Notifications.scheduleNotificationAsync({
        identifier: item.id,
        content: {
          title: item.title,
          body: item.body,
          data: item.payload as unknown as Record<string, unknown>,
          sound: true,
          ...(Platform.OS === "android" ? { channelId: "lifeos-default" } : null),
        },
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.DATE,
          date: item.fireAt,
        },
      });
    } catch {
      /* scheduling can fail if permission missing */
    }
  }
}

let replacing: Promise<void> = Promise.resolve();

/** Swaps every alert whose id starts with `prefix` for these. One at a time, so two quick changes can't leave doubles. */
export function replaceNotifications(prefix: string, items: PlannedNotification[]) {
  replacing = replacing
    .then(async () => {
      await cancelNotificationIds((await getScheduledIds()).filter((id) => id.startsWith(prefix)));
      await schedulePlanned(items);
    })
    .catch((error) => console.warn("[LifeOS] alerts failed", error));
  return replacing;
}

export async function getScheduledIds(): Promise<string[]> {
  const all = await Notifications.getAllScheduledNotificationsAsync();
  return all.map((n) => n.identifier);
}

export { Notifications };

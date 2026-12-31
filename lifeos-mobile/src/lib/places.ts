import AsyncStorage from "@react-native-async-storage/async-storage";
import { requireOptionalNativeModule } from "expo";
import { useEffect, useState } from "react";
import { cancelNotificationIds, getScheduledIds } from "./notifications/schedule";
import { withVisit, type Visit } from "./noSpend";
import { findPlace, PLACE_PREFIX, type Place, type PlaceAlert } from "./placePlan";

type Native = { schedule: (alert: PlaceAlert) => Promise<void> };
type Location = typeof import("expo-location");

/** Only in builds made after places were added. Older installs still get updates, and loading it there would crash them. */
const native = () => requireOptionalNativeModule<Native>("PlaceAlerts");
export const placesNeedBuild = () => !native() || !requireOptionalNativeModule("ExpoLocation");
// eslint-disable-next-line @typescript-eslint/no-require-imports
const location = () => require("expo-location") as Location;

const KEY = "lifeos-places";
let known: Place[] | null = null;
const listeners = new Set<(places: Place[]) => void>();

async function load(): Promise<Place[]> {
  if (known) return known;
  let saved: unknown = [];
  try {
    saved = JSON.parse((await AsyncStorage.getItem(KEY)) ?? "[]");
  } catch {
    // Unreadable. Start over.
  }
  known ??= Array.isArray(saved) ? saved : [];
  return known;
}

async function store(places: Place[]) {
  known = places;
  listeners.forEach((listener) => listener(places));
  await AsyncStorage.setItem(KEY, JSON.stringify(places));
}

/** Null until they're read from the phone. */
export function usePlaces(): Place[] | null {
  const [places, setPlaces] = useState(known);
  useEffect(() => {
    listeners.add(setPlaces);
    void load().then(setPlaces);
    return () => void listeners.delete(setPlaces);
  }, []);
  return places;
}

export async function savePlace(place: Place) {
  const places = await load();
  // A new address for the same place doesn't change what you decided about it.
  await store([...places.filter((item) => !findPlace([item], place.name)), { ...findPlace(places, place.name), ...place }]);
}
export const setNoSpend = async (name: string, noSpend: boolean) => store((await load()).map((item) => (findPlace([item], name) ? { ...item, noSpend } : item)));

const VISITS_KEY = "lifeos-no-spend-visits";
let visited: Visit[] | null = null;
const watching = new Set<(visits: Visit[]) => void>();

async function loadVisits(): Promise<Visit[]> {
  if (visited) return visited;
  let saved: unknown = [];
  try {
    saved = JSON.parse((await AsyncStorage.getItem(VISITS_KEY)) ?? "[]");
  } catch {
    // Unreadable. Start over.
  }
  visited ??= Array.isArray(saved) ? saved : [];
  return visited;
}

export function useVisits(): Visit[] {
  const [visits, setVisits] = useState(visited ?? []);
  useEffect(() => {
    watching.add(setVisits);
    void loadVisits().then(setVisits);
    return () => void watching.delete(setVisits);
  }, []);
  return visits;
}

export async function addVisit(visit: Visit) {
  visited = withVisit(await loadVisits(), visit);
  watching.forEach((listener) => listener(visited ?? []));
  await AsyncStorage.setItem(VISITS_KEY, JSON.stringify(visited));
}
export const forgetPlace = async (name: string) => store((await load()).filter((item) => !findPlace([item], name)));

/** "While using" is enough. The iPhone does the watching. */
export async function allowLocation(): Promise<"yes" | "no" | "rough"> {
  const api = location();
  const { granted } = await api.requestForegroundPermissionsAsync();
  if (!granted) return "no";
  // With Precise Location off, an iPhone only knows the neighborhood, and the alerts never go off.
  const here = await api.getCurrentPositionAsync({ accuracy: api.Accuracy.Balanced }).catch(() => null);
  return (here?.coords.accuracy ?? 0) > 1000 ? "rough" : "yes";
}

type Spot = Omit<Place, "name">;

async function withAddress(latitude: number, longitude: number): Promise<Spot> {
  const [found] = await location().reverseGeocodeAsync({ latitude, longitude }).catch(() => []);
  const street = found && ([found.streetNumber, found.street].filter(Boolean).join(" ") || found.name);
  return { latitude, longitude, address: [street, found?.city].filter(Boolean).join(", ") || undefined };
}

export async function whereIAm(): Promise<Spot> {
  const api = location();
  const { coords } = await api.getCurrentPositionAsync({ accuracy: api.Accuracy.High });
  return withAddress(coords.latitude, coords.longitude);
}

/** Null when Apple's maps don't know it. */
export async function findAddress(address: string): Promise<Spot | null> {
  const [found] = await location().geocodeAsync(address);
  return found ? withAddress(found.latitude, found.longitude) : null;
}

let replacing: Promise<void> = Promise.resolve();

/** Swaps the waiting place alerts for these. One at a time, so two quick changes can't leave doubles. */
export function replacePlaceAlerts(alerts: PlaceAlert[]) {
  replacing = replacing
    .then(async () => {
      await cancelNotificationIds((await getScheduledIds()).filter((id) => id.startsWith(PLACE_PREFIX)));
      for (const alert of alerts) await native()?.schedule(alert);
    })
    .catch((error) => console.warn("[LifeOS] place alerts failed", error));
  return replacing;
}

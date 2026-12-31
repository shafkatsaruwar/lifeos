import type { Task } from "../types";
import { taskIsOpen } from "./helpers";

/** Somewhere you've saved. Kept on this phone only, never in your account. */
export type Place = { name: string; latitude: number; longitude: number; address?: string; /** Buzzes when you get there, so you think before you pay. */ noSpend?: boolean };
export type PlaceAlert = { id: string; title: string; body: string; latitude: number; longitude: number; radius: number; arrive: boolean; data: Record<string, string> };

export const PLACE_PREFIX = "place:";
/** Smaller than this and iPhones miss it. */
export const RADIUS = 150;
/** iPhones watch at most 20 places per app. */
export const MOST = 20;

export const placeKey = (name: string) => name.toLowerCase().replace(/['’]/g, "").replace(/[^\p{L}\p{N}]+/gu, " ").replace(/^ ?(?:the|my) /, "").trim();
/** "Macy's", "macys" and "the Macy’s" are the same place. */
export const findPlace = (places: Place[], name: string) => places.find((place) => placeKey(place.name) === placeKey(name));
export const placeLabel = ({ name, on }: NonNullable<Task["place"]>) => `When I ${on === "leave" ? "leave" : name.toLowerCase() === "home" ? "get" : "get to"} ${name.toLowerCase() === "home" ? "home" : name}`;

/** One alert per place and direction, with everything still to do there. It stops once the tasks are done. */
export function planPlaceAlerts(tasks: Task[], places: Place[]): PlaceAlert[] {
  return places
    .flatMap((place) =>
      (["arrive", "leave"] as const).map((on): PlaceAlert | undefined => {
        const here = tasks.filter((task) => task.place?.on === on && taskIsOpen(task) && findPlace([place], task.place.name));
        const [first] = here;
        const titles = here.slice(0, 3).map((task) => task.title).join(", ");
        const at = place.name.toLowerCase() === "home" ? "home" : `at ${place.name}`;
        return first && {
          id: `${PLACE_PREFIX}${placeKey(place.name)}:${on}`,
          title: on === "arrive" ? `You're ${at}` : `Leaving ${place.name.toLowerCase() === "home" ? "home" : place.name}?`,
          body: here.length === 1 ? first.title : `${here.length} things: ${titles}${here.length > 3 ? `, and ${here.length - 3} more` : ""}`,
          latitude: place.latitude,
          longitude: place.longitude,
          radius: RADIUS,
          arrive: on === "arrive",
          data: { category: "task", targetId: here.length === 1 ? String(first.id) : "", path: here.length === 1 ? `task/${first.id}` : "tasks" },
        };
      }),
    )
    .filter((alert): alert is PlaceAlert => Boolean(alert));
}

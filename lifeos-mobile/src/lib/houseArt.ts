import type { ImageSourcePropType } from "react-native";

export type RoomKey = "trips" | "notes" | "gallery" | "projects" | "recipes" | "habits" | "day";
type Lights = { on: ImageSourcePropType; off: ImageSourcePropType };
export type House = { shell: ImageSourcePropType; land: ImageSourcePropType; shed: ImageSourcePropType; rooms: Record<RoomKey, Lights> };

// Metro needs every require spelled out. Regenerate with scripts/draw-house.js.
export const SKY_ART = {
  morning: require("../../assets/house/sky-morning.png"),
  afternoon: require("../../assets/house/sky-afternoon.png"),
  dusk: require("../../assets/house/sky-dusk.png"),
  night: require("../../assets/house/sky-night.png"),
} as const;

export const STARS = require("../../assets/house/stars.png");
export const MOON = require("../../assets/house/moon.png");
export const SUN = require("../../assets/house/sun.png");
export const GLOW = require("../../assets/house/glow.png");

export const NIGHT_HOUSE: House = {
  shell: require("../../assets/house/shell-night.png"),
  land: require("../../assets/house/land-night.png"),
  shed: require("../../assets/house/shed-night.png"),
  rooms: {
    trips: {
      on: require("../../assets/house/trips-night-on.png"),
      off: require("../../assets/house/trips-night-off.png"),
    },
    notes: {
      on: require("../../assets/house/notes-night-on.png"),
      off: require("../../assets/house/notes-night-off.png"),
    },
    gallery: {
      on: require("../../assets/house/gallery-night-on.png"),
      off: require("../../assets/house/gallery-night-off.png"),
    },
    projects: {
      on: require("../../assets/house/projects-night-on.png"),
      off: require("../../assets/house/projects-night-off.png"),
    },
    recipes: {
      on: require("../../assets/house/recipes-night-on.png"),
      off: require("../../assets/house/recipes-night-off.png"),
    },
    habits: {
      on: require("../../assets/house/habits-night-on.png"),
      off: require("../../assets/house/habits-night-off.png"),
    },
    day: {
      on: require("../../assets/house/day-night-on.png"),
      off: require("../../assets/house/day-night-off.png"),
    },
  },
};

export const DAY_HOUSE: House = {
  shell: require("../../assets/house/shell-day.png"),
  land: require("../../assets/house/land-day.png"),
  shed: require("../../assets/house/shed-day.png"),
  rooms: {
    trips: {
      on: require("../../assets/house/trips-day-on.png"),
      off: require("../../assets/house/trips-day-off.png"),
    },
    notes: {
      on: require("../../assets/house/notes-day-on.png"),
      off: require("../../assets/house/notes-day-off.png"),
    },
    gallery: {
      on: require("../../assets/house/gallery-day-on.png"),
      off: require("../../assets/house/gallery-day-off.png"),
    },
    projects: {
      on: require("../../assets/house/projects-day-on.png"),
      off: require("../../assets/house/projects-day-off.png"),
    },
    recipes: {
      on: require("../../assets/house/recipes-day-on.png"),
      off: require("../../assets/house/recipes-day-off.png"),
    },
    habits: {
      on: require("../../assets/house/habits-day-on.png"),
      off: require("../../assets/house/habits-day-off.png"),
    },
    day: {
      on: require("../../assets/house/day-day-on.png"),
      off: require("../../assets/house/day-day-off.png"),
    },
  },
};

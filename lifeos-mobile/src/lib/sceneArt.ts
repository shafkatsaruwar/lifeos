import type { ImageSourcePropType } from "react-native";
import { DAY_HOUSE, NIGHT_HOUSE, SKY_ART, type House } from "./houseArt";
import type { StripId } from "./strips";

// Written by scripts/tint-scenes.py. Run it again after changing the art or a strip.

/** Finance's sky. */
export const GLOW_ART: Record<StripId, ImageSourcePropType> = {
  lagoon: require("../../assets/scenes/lagoon/glow.jpg"),
  amber: require("../../assets/scenes/amber/glow.jpg"),
  olive: require("../../assets/scenes/olive/glow.jpg"),
  fig: require("../../assets/scenes/fig/glow.jpg"),
  clay: require("../../assets/scenes/clay/glow.jpg"),
};

/** Careers. */
export const FIELD_ART: Record<StripId, { light: ImageSourcePropType; dark: ImageSourcePropType }> = {
  lagoon: { light: require("../../assets/field.jpg"), dark: require("../../assets/field-night.jpg") },
  amber: { light: require("../../assets/scenes/amber/field.jpg"), dark: require("../../assets/scenes/amber/field-night.jpg") },
  olive: { light: require("../../assets/scenes/olive/field.jpg"), dark: require("../../assets/scenes/olive/field-night.jpg") },
  fig: { light: require("../../assets/scenes/fig/field.jpg"), dark: require("../../assets/scenes/fig/field-night.jpg") },
  clay: { light: require("../../assets/scenes/clay/field.jpg"), dark: require("../../assets/scenes/clay/field-night.jpg") },
};

/** Home. Lit rooms look the same in every color. */
export const HOUSE_ART: Record<StripId, { sky: Record<keyof typeof SKY_ART, ImageSourcePropType>; day: House; night: House }> = {
  lagoon: { sky: SKY_ART, day: DAY_HOUSE, night: NIGHT_HOUSE },
  amber: {
    sky: { morning: require("../../assets/scenes/amber/sky-morning.png"), afternoon: require("../../assets/scenes/amber/sky-afternoon.png"), dusk: require("../../assets/scenes/amber/sky-dusk.png"), night: require("../../assets/scenes/amber/sky-night.png") },
    day: {
        shell: require("../../assets/scenes/amber/shell-day.png"),
        land: require("../../assets/scenes/amber/land-day.png"),
        shed: require("../../assets/scenes/amber/shed-day.png"),
        rooms: {
          trips: { on: require("../../assets/house/trips-day-on.png"), off: require("../../assets/scenes/amber/trips-day-off.png") },
          notes: { on: require("../../assets/house/notes-day-on.png"), off: require("../../assets/scenes/amber/notes-day-off.png") },
          gallery: { on: require("../../assets/house/gallery-day-on.png"), off: require("../../assets/scenes/amber/gallery-day-off.png") },
          projects: { on: require("../../assets/house/projects-day-on.png"), off: require("../../assets/scenes/amber/projects-day-off.png") },
          recipes: { on: require("../../assets/house/recipes-day-on.png"), off: require("../../assets/scenes/amber/recipes-day-off.png") },
          habits: { on: require("../../assets/house/habits-day-on.png"), off: require("../../assets/scenes/amber/habits-day-off.png") },
          day: { on: require("../../assets/house/day-day-on.png"), off: require("../../assets/scenes/amber/day-day-off.png") },
        },
      },
    night: {
        shell: require("../../assets/scenes/amber/shell-night.png"),
        land: require("../../assets/scenes/amber/land-night.png"),
        shed: require("../../assets/scenes/amber/shed-night.png"),
        rooms: {
          trips: { on: require("../../assets/house/trips-night-on.png"), off: require("../../assets/scenes/amber/trips-night-off.png") },
          notes: { on: require("../../assets/house/notes-night-on.png"), off: require("../../assets/scenes/amber/notes-night-off.png") },
          gallery: { on: require("../../assets/house/gallery-night-on.png"), off: require("../../assets/scenes/amber/gallery-night-off.png") },
          projects: { on: require("../../assets/house/projects-night-on.png"), off: require("../../assets/scenes/amber/projects-night-off.png") },
          recipes: { on: require("../../assets/house/recipes-night-on.png"), off: require("../../assets/scenes/amber/recipes-night-off.png") },
          habits: { on: require("../../assets/house/habits-night-on.png"), off: require("../../assets/scenes/amber/habits-night-off.png") },
          day: { on: require("../../assets/house/day-night-on.png"), off: require("../../assets/scenes/amber/day-night-off.png") },
        },
      },
  },
  olive: {
    sky: { morning: require("../../assets/scenes/olive/sky-morning.png"), afternoon: require("../../assets/scenes/olive/sky-afternoon.png"), dusk: require("../../assets/scenes/olive/sky-dusk.png"), night: require("../../assets/scenes/olive/sky-night.png") },
    day: {
        shell: require("../../assets/scenes/olive/shell-day.png"),
        land: require("../../assets/scenes/olive/land-day.png"),
        shed: require("../../assets/scenes/olive/shed-day.png"),
        rooms: {
          trips: { on: require("../../assets/house/trips-day-on.png"), off: require("../../assets/scenes/olive/trips-day-off.png") },
          notes: { on: require("../../assets/house/notes-day-on.png"), off: require("../../assets/scenes/olive/notes-day-off.png") },
          gallery: { on: require("../../assets/house/gallery-day-on.png"), off: require("../../assets/scenes/olive/gallery-day-off.png") },
          projects: { on: require("../../assets/house/projects-day-on.png"), off: require("../../assets/scenes/olive/projects-day-off.png") },
          recipes: { on: require("../../assets/house/recipes-day-on.png"), off: require("../../assets/scenes/olive/recipes-day-off.png") },
          habits: { on: require("../../assets/house/habits-day-on.png"), off: require("../../assets/scenes/olive/habits-day-off.png") },
          day: { on: require("../../assets/house/day-day-on.png"), off: require("../../assets/scenes/olive/day-day-off.png") },
        },
      },
    night: {
        shell: require("../../assets/scenes/olive/shell-night.png"),
        land: require("../../assets/scenes/olive/land-night.png"),
        shed: require("../../assets/scenes/olive/shed-night.png"),
        rooms: {
          trips: { on: require("../../assets/house/trips-night-on.png"), off: require("../../assets/scenes/olive/trips-night-off.png") },
          notes: { on: require("../../assets/house/notes-night-on.png"), off: require("../../assets/scenes/olive/notes-night-off.png") },
          gallery: { on: require("../../assets/house/gallery-night-on.png"), off: require("../../assets/scenes/olive/gallery-night-off.png") },
          projects: { on: require("../../assets/house/projects-night-on.png"), off: require("../../assets/scenes/olive/projects-night-off.png") },
          recipes: { on: require("../../assets/house/recipes-night-on.png"), off: require("../../assets/scenes/olive/recipes-night-off.png") },
          habits: { on: require("../../assets/house/habits-night-on.png"), off: require("../../assets/scenes/olive/habits-night-off.png") },
          day: { on: require("../../assets/house/day-night-on.png"), off: require("../../assets/scenes/olive/day-night-off.png") },
        },
      },
  },
  fig: {
    sky: { morning: require("../../assets/scenes/fig/sky-morning.png"), afternoon: require("../../assets/scenes/fig/sky-afternoon.png"), dusk: require("../../assets/scenes/fig/sky-dusk.png"), night: require("../../assets/scenes/fig/sky-night.png") },
    day: {
        shell: require("../../assets/scenes/fig/shell-day.png"),
        land: require("../../assets/scenes/fig/land-day.png"),
        shed: require("../../assets/scenes/fig/shed-day.png"),
        rooms: {
          trips: { on: require("../../assets/house/trips-day-on.png"), off: require("../../assets/scenes/fig/trips-day-off.png") },
          notes: { on: require("../../assets/house/notes-day-on.png"), off: require("../../assets/scenes/fig/notes-day-off.png") },
          gallery: { on: require("../../assets/house/gallery-day-on.png"), off: require("../../assets/scenes/fig/gallery-day-off.png") },
          projects: { on: require("../../assets/house/projects-day-on.png"), off: require("../../assets/scenes/fig/projects-day-off.png") },
          recipes: { on: require("../../assets/house/recipes-day-on.png"), off: require("../../assets/scenes/fig/recipes-day-off.png") },
          habits: { on: require("../../assets/house/habits-day-on.png"), off: require("../../assets/scenes/fig/habits-day-off.png") },
          day: { on: require("../../assets/house/day-day-on.png"), off: require("../../assets/scenes/fig/day-day-off.png") },
        },
      },
    night: {
        shell: require("../../assets/scenes/fig/shell-night.png"),
        land: require("../../assets/scenes/fig/land-night.png"),
        shed: require("../../assets/scenes/fig/shed-night.png"),
        rooms: {
          trips: { on: require("../../assets/house/trips-night-on.png"), off: require("../../assets/scenes/fig/trips-night-off.png") },
          notes: { on: require("../../assets/house/notes-night-on.png"), off: require("../../assets/scenes/fig/notes-night-off.png") },
          gallery: { on: require("../../assets/house/gallery-night-on.png"), off: require("../../assets/scenes/fig/gallery-night-off.png") },
          projects: { on: require("../../assets/house/projects-night-on.png"), off: require("../../assets/scenes/fig/projects-night-off.png") },
          recipes: { on: require("../../assets/house/recipes-night-on.png"), off: require("../../assets/scenes/fig/recipes-night-off.png") },
          habits: { on: require("../../assets/house/habits-night-on.png"), off: require("../../assets/scenes/fig/habits-night-off.png") },
          day: { on: require("../../assets/house/day-night-on.png"), off: require("../../assets/scenes/fig/day-night-off.png") },
        },
      },
  },
  clay: {
    sky: { morning: require("../../assets/scenes/clay/sky-morning.png"), afternoon: require("../../assets/scenes/clay/sky-afternoon.png"), dusk: require("../../assets/scenes/clay/sky-dusk.png"), night: require("../../assets/scenes/clay/sky-night.png") },
    day: {
        shell: require("../../assets/scenes/clay/shell-day.png"),
        land: require("../../assets/scenes/clay/land-day.png"),
        shed: require("../../assets/scenes/clay/shed-day.png"),
        rooms: {
          trips: { on: require("../../assets/house/trips-day-on.png"), off: require("../../assets/scenes/clay/trips-day-off.png") },
          notes: { on: require("../../assets/house/notes-day-on.png"), off: require("../../assets/scenes/clay/notes-day-off.png") },
          gallery: { on: require("../../assets/house/gallery-day-on.png"), off: require("../../assets/scenes/clay/gallery-day-off.png") },
          projects: { on: require("../../assets/house/projects-day-on.png"), off: require("../../assets/scenes/clay/projects-day-off.png") },
          recipes: { on: require("../../assets/house/recipes-day-on.png"), off: require("../../assets/scenes/clay/recipes-day-off.png") },
          habits: { on: require("../../assets/house/habits-day-on.png"), off: require("../../assets/scenes/clay/habits-day-off.png") },
          day: { on: require("../../assets/house/day-day-on.png"), off: require("../../assets/scenes/clay/day-day-off.png") },
        },
      },
    night: {
        shell: require("../../assets/scenes/clay/shell-night.png"),
        land: require("../../assets/scenes/clay/land-night.png"),
        shed: require("../../assets/scenes/clay/shed-night.png"),
        rooms: {
          trips: { on: require("../../assets/house/trips-night-on.png"), off: require("../../assets/scenes/clay/trips-night-off.png") },
          notes: { on: require("../../assets/house/notes-night-on.png"), off: require("../../assets/scenes/clay/notes-night-off.png") },
          gallery: { on: require("../../assets/house/gallery-night-on.png"), off: require("../../assets/scenes/clay/gallery-night-off.png") },
          projects: { on: require("../../assets/house/projects-night-on.png"), off: require("../../assets/scenes/clay/projects-night-off.png") },
          recipes: { on: require("../../assets/house/recipes-night-on.png"), off: require("../../assets/scenes/clay/recipes-night-off.png") },
          habits: { on: require("../../assets/house/habits-night-on.png"), off: require("../../assets/scenes/clay/habits-night-off.png") },
          day: { on: require("../../assets/house/day-night-on.png"), off: require("../../assets/scenes/clay/day-night-off.png") },
        },
      },
  },
};

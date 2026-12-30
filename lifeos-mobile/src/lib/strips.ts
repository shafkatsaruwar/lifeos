export type Shade = { fill: string; ink: string; paint: string };
export type StripId = "lagoon" | "amber" | "olive" | "fig" | "clay";
export type Strip = {
  id: StripId;
  name: string;
  /** Saved as the accent, and used on light. */
  accent: string;
  /** The same color, bright enough for dark. */
  dark: string;
  shades: Shade[];
};

/** Pages in the iPhone page menu, deepest shade first. */
export const PAGE_TABS = ["NowTab", "ExecutiveTab", "TasksTab", "ListsTab", "CalendarTab", "KeptTab", "LibraryTab", "SettingsTab"];

const strip = (id: StripId, name: string, accent: string, dark: string, fills: string[], inks: [string, string, string], paints: string[]): Strip => ({
  id, name, accent, dark,
  shades: fills.map((fill, index) => ({ fill, ink: inks[index < 3 ? 0 : index === 3 ? 1 : 2], paint: paints[index] })),
});

/**
 * The accent colors, mixed like old paint: inky at the deep end, cream at the pale end, nothing neon.
 * Each one paints the page menu too. Works on light and dark.
 */
export const STRIPS: Strip[] = [
  strip("lagoon", "Lagoon", "#0C758A", "#1E96AE",
    ["#0D3744", "#164B58", "#24626C", "#4E8E93", "#6DA4A3", "#99C3BD", "#C7E0D9", "#E8F3EF"], ["#EFFAF5", "#02141B", "#032934"],
    ["Midnight Tide", "Petrol", "Deep Harbor", "Verdigris", "Sea Glass", "Eucalyptus", "Sea Mist", "Oyster"]),
  strip("amber", "Amber", "#9A5D08", "#C27F17",
    ["#744205", "#8C5207", "#A5630A", "#D98F14", "#F2AE2E", "#FFCB5C", "#FFE3A3", "#FFF4DA"], ["#FFFFFF", "#2E1A01", "#432602"],
    ["Burnt Honey", "Toasted Pecan", "Copper Kettle", "Maple Syrup", "Harvest Sun", "Butterscotch", "Candle Milk", "Vanilla Custard"]),
  strip("olive", "Olive", "#4F623B", "#8DA16A",
    ["#243727", "#344A33", "#48603F", "#728B5B", "#8EA16B", "#B6BF8D", "#DBDCBA", "#F3F1E0"], ["#F8F7EE", "#08150A", "#142A17"],
    ["Black Forest", "Cypress", "Old Moss", "Olive Grove", "Sage", "Dried Fern", "Pistachio", "Linen"]),
  strip("fig", "Fig", "#764160", "#BC859F",
    ["#45243C", "#5F334E", "#7B435E", "#AA6D82", "#BD8792", "#D7ACB0", "#EDD2D0", "#FAEDEA"], ["#FFF4F2", "#1A0C16", "#321B2C"],
    ["Black Fig", "Mulberry", "Damson", "Faded Velvet", "Dusty Rose", "Rose Clay", "Shell", "Petal Milk"]),
  strip("clay", "Clay", "#95443C", "#CE8171",
    ["#511F23", "#6D2C2C", "#8A3D34", "#BB6753", "#C9856C", "#DDAD95", "#EED3C2", "#F9EEE5"], ["#FDF5EF", "#1D0C0C", "#371A1C"],
    ["Oxblood", "Rosewood", "Old Brick", "Terracotta", "Sandstone", "Clay Dust", "Bisque", "Porcelain"]),
];

/** The strip for a saved accent. Colors picked before there were five, or on the website, get the closest one. */
export function stripFor(accent?: string): Strip {
  const pick = (id: StripId) => STRIPS.find((item) => item.id === id)!;
  const value = accent?.trim().toLowerCase() ?? "";
  const exact = STRIPS.find((item) => item.accent.toLowerCase() === value);
  if (exact || !/^#[0-9a-f]{6}$/.test(value)) return exact ?? pick("lagoon");
  const [r, g, b] = [1, 3, 5].map((at) => parseInt(value.slice(at, at + 2), 16) / 255);
  const [most, least] = [Math.max(r, g, b), Math.min(r, g, b)];
  // Grays have no color to match.
  if (most - least < 0.08) return pick("lagoon");
  const turn = most === r ? (g - b) / (most - least) : most === g ? 2 + (b - r) / (most - least) : 4 + (r - g) / (most - least);
  const hue = (turn * 60 + 360) % 360;
  return pick(hue < 12 || hue >= 318 ? "clay" : hue < 65 ? "amber" : hue < 165 ? "olive" : hue < 228 ? "lagoon" : "fig");
}

export const pageShades = (accent?: string): Record<string, Shade> => Object.fromEntries(PAGE_TABS.map((tab, index) => [tab, stripFor(accent).shades[index]]));

/** The page behind it all, tinted to go with each color. Lagoon's is the base palette. */
export const ROOMS: Record<Exclude<StripId, "lagoon">, { light: Room; dark: Room & { surface: string } }> = {
  amber: {
    light: { bg: "#FCF7EF", text: "#2E1B0A", muted: "#7E6754", border: "#EBE2D1", soft: "#FBEED5" },
    dark: { bg: "#17110C", surface: "#251C16", text: "#F4F0E7", muted: "#B1A195", border: "#413429", soft: "#392A1E" },
  },
  olive: {
    light: { bg: "#F7F9F2", text: "#1A2315", muted: "#64705F", border: "#E2E5D8", soft: "#EDF2DF" },
    dark: { bg: "#10140E", surface: "#1A2018", text: "#EFF1E8", muted: "#9EA899", border: "#313A2C", soft: "#273122" },
  },
  fig: {
    light: { bg: "#F9F5F8", text: "#2A1A23", muted: "#796570", border: "#E6DDE4", soft: "#F4E6F0" },
    dark: { bg: "#171014", surface: "#241B20", text: "#F8EDED", muted: "#B19FA8", border: "#41313A", soft: "#392831" },
  },
  clay: {
    light: { bg: "#FCF5EF", text: "#2D1A17", muted: "#7C6662", border: "#EBDED4", soft: "#FAE7D7" },
    dark: { bg: "#18100F", surface: "#261B19", text: "#F7EEE9", muted: "#B49F9B", border: "#43322F", soft: "#3C2825" },
  },
};
type Room = { bg: string; text: string; muted: string; border: string; soft: string };

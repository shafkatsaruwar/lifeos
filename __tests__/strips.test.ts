import { houseColors } from "../lifeos-mobile/src/lib/house";
import { PAGE_TABS, pageShades, STRIPS, stripFor } from "../lifeos-mobile/src/lib/strips";
import { DARK, LIGHT, resolveTheme } from "../lifeos-mobile/src/lib/theme";

const light = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: string, b: string) => (Math.max(light(a), light(b)) + 0.05) / (Math.min(light(a), light(b)) + 0.05);

it.each(STRIPS.map((strip) => [strip.name, strip] as const))("%s: a shade per page, deep to pale, all readable", (_, strip) => {
  expect(strip.shades).toHaveLength(PAGE_TABS.length);
  expect(new Set(strip.shades.map((shade) => shade.paint)).size).toBe(PAGE_TABS.length);
  strip.shades.forEach((shade, index) => {
    expect(contrast(shade.fill, shade.ink)).toBeGreaterThanOrEqual(4.5);
    if (index) expect(light(shade.fill)).toBeGreaterThan(light(strip.shades[index - 1].fill));
  });
  expect(contrast(strip.accent, LIGHT.surface)).toBeGreaterThanOrEqual(4.5);
  expect(contrast(strip.dark, DARK.surface)).toBeGreaterThanOrEqual(4.5);
});
it("puts every older accent with its closest strip", () => {
  const by = (id: string, ...colors: string[]) => colors.forEach((color) => expect([color, stripFor(color).id]).toEqual([color, id]));
  by("olive", "#65a30d", "#47a47b");
  by("lagoon", "#0C758A", "#4b8bdc", "#06b6d4", "#0d9488", "#0ea5e9", "#64748b", "#808080", "", "teal");
  by("amber", "#d99b38", "#f59e0b", "#ea580c", "#e48b6b");
  by("fig", "#625af6", "#8b5cf6", "#4338ca", "#c026d3");
  by("clay", "#db2777", "#e11d48", "#cf625a");
  expect(stripFor().id).toBe("lagoon");
});
it("wears one of the five, brighter on dark, and nothing neon", () => {
  expect(resolveTheme(false, "#65a30d").accent).toBe(stripFor("#4F623B").accent);
  expect(resolveTheme(true, "#764160").accent).toBe("#BC859F");
  expect(resolveTheme(true, "#0C758A")).toBe(DARK);
  expect(pageShades("#9A5D08").NowTab.paint).toBe("Burnt Honey");
  expect(new Set(STRIPS.flatMap((strip) => strip.shades.map((shade) => shade.paint))).size).toBe(40);
});
it.each(STRIPS.flatMap((strip) => [false, true].map((dark) => [strip.name, dark ? "dark" : "light", resolveTheme(dark, strip.accent)] as const)))("%s %s: everything reads on its page and cards", (_, __, theme) => {
  for (const under of [theme.bg, theme.surface]) {
    expect(contrast(theme.text, under)).toBeGreaterThanOrEqual(7);
    expect(contrast(theme.muted, under)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(theme.accent, under)).toBeGreaterThanOrEqual(4.5);
  }
  expect(contrast(theme.accent, theme.soft)).toBeGreaterThanOrEqual(3);
});
it("gives each color its own page", () => {
  for (const dark of [false, true]) expect(new Set(STRIPS.map((strip) => resolveTheme(dark, strip.accent).bg)).size).toBe(5);
});
it("paints the house to match, and leaves Lagoon as it was", () => {
  expect(houseColors("afternoon", "#0C758A")).toEqual(houseColors("afternoon"));
  for (const strip of STRIPS.filter((item) => item.id !== "lagoon")) {
    for (const sky of ["morning", "afternoon", "dusk", "night"] as const) {
      const house = houseColors(sky, strip.accent);
      expect(house.ground).not.toBe(houseColors(sky).ground);
      expect(contrast(house.text, house.ground)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(house.barOff, house.bar)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(house.barOnInk, house.barOn)).toBeGreaterThanOrEqual(4.5);
    }
  }
});

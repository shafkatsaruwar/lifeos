import fs from "fs";
import path from "path";

/**
 * Guards the Midnight Lagoon Atelier Light tokens (rebranded Dec 2026).
 * Dark may change under `.dark` / `[data-personality="atelier-dark"]` only.
 */

const LIGHT_HEXES = {
  "--canvas": "#F3F9FA",
  "--panel": "#FFFFFF",
  "--surface-2": "#E2F3F5",
  "--ink": "#0A2233",
  "--muted": "#557080",
  "--line": "#D8E6EA",
  "--accent": "#0C758A",
  "--accent-2": "#1C93AB",
  "--accent-teal": "#0D9488",
  "--accent-coral": "#F43F5E",
} as const;

const DARK_HEXES = {
  "--canvas": "#0B1729",
  "--sidebar": "#0E1D31",
  "--panel": "#122438",
  "--surface-2": "#18304A",
  "--ink": "#E6F4F6",
  "--muted": "#8BA6B8",
  "--line": "#203A52",
  "--accent": "#1E96AE",
  "--accent-2": "#4AD3D0",
} as const;

function extractBlock(css: string, startPattern: RegExp): string {
  const start = css.search(startPattern);
  expect(start).toBeGreaterThanOrEqual(0);
  const from = css.slice(start);
  const end = from.indexOf("\n}");
  expect(end).toBeGreaterThan(0);
  return from.slice(0, end + 2);
}

describe("Atelier token freeze (Midnight Lagoon)", () => {
  const cssPath = path.join(process.cwd(), "app/globals.css");
  const css = fs.readFileSync(cssPath, "utf8");

  it("keeps Atelier Light :root hexes frozen", () => {
    const light = extractBlock(css, /:root,\s*\n\[data-personality="atelier-light"\]/);
    for (const [token, hex] of Object.entries(LIGHT_HEXES)) {
      expect(light).toContain(`${token}:${hex}`);
    }
  });

  it("ships Phase 2 Atelier Dark command-center palette", () => {
    const dark = extractBlock(css, /\.dark,\s*\n\[data-personality="atelier-dark"\]/);
    for (const [token, hex] of Object.entries(DARK_HEXES)) {
      expect(dark).toContain(`${token}:${hex}`);
    }
    expect(dark).toContain("--glow-accent:");
    expect(dark).toContain("--glow-violet:");
  });
});

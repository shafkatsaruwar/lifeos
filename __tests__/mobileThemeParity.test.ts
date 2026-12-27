/**
 * Phase 8 — assert mobile theme.ts tracks web Atelier hexes without importing
 * the Expo package (jest ignores `lifeos-mobile/` via modulePathIgnorePatterns).
 */
import { readFileSync } from "fs";
import { join } from "path";

const themeSrc = readFileSync(join(__dirname, "../lifeos-mobile/src/lib/theme.ts"), "utf8");

describe("mobileThemeParity", () => {
  it("ships Atelier Light hexes matching web :root", () => {
    expect(themeSrc).toContain('bg: "#F3F9FA"');
    expect(themeSrc).toContain('text: "#0A2233"');
    expect(themeSrc).toContain('muted: "#557080"');
    expect(themeSrc).toContain('border: "#D8E6EA"');
    expect(themeSrc).toContain('accent: "#0C758A"');
  });

  it("ships Atelier Dark command-center hexes matching web .dark", () => {
    expect(themeSrc).toContain('bg: "#0B1729"');
    expect(themeSrc).toContain('surface: "#122438"');
    expect(themeSrc).toContain('text: "#E6F4F6"');
    expect(themeSrc).toContain('muted: "#8BA6B8"');
    expect(themeSrc).toContain('border: "#203A52"');
    expect(themeSrc).toContain('accent: "#1E96AE"');
  });

  it("documents Expo ≠ CSS backdrop-filter port", () => {
    expect(themeSrc).toMatch(/backdrop-filter/i);
    expect(themeSrc).toMatch(/Expo/);
  });
});

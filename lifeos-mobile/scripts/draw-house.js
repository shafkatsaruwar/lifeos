/**
 * Draws the Home screen house into assets/house as PNGs, so it ships in a normal
 * OTA update (react-native-svg would need a new iPhone build).
 * Run from the repo root: node lifeos-mobile/scripts/draw-house.js
 * All numbers are in the same 390-wide space as src/lib/house.ts.
 */
const fs = require("fs");
const path = require("path");
const sharp = require("../../node_modules/sharp");

const OUT = path.join(__dirname, "../assets/house");
const SCALE = 3;

const NIGHT = {
  hill: ["#0E2C40", "#0A2233"], wall: "#0B1C2C", roof: "#0F2A3E", edge: "#1D4A61",
  on: ["#FFD58A", "#F0A53C"], off: ["#1B3F56", "#15334A"], ink: "#4A2B05", offInk: "#5E90A6",
  strip: "#07131F", stripAlpha: 0.8, grass: "#0F3A3F", smoke: 0.33, shed: ["#16374C", "#1D4A61", "#0B1C2C"],
};
const DAY = {
  hill: ["#9CCFC6", "#78B8B1"], wall: "#F7F1E6", roof: "#0C758A", edge: "#095E70",
  on: ["#FFE7B0", "#FFCB66"], off: ["#DDEBEA", "#CDE0E0"], ink: "#5A3503", offInk: "#7FA3A8",
  strip: "#FFFFFF", stripAlpha: 0.94, grass: "#3F8F80", smoke: 0.8, shed: ["#F7F1E6", "#0C758A", "#CDBFA6"],
};
const SKIES = {
  morning: ["#FFE9C9", "#FFD9B0", "#CFEDEA"],
  afternoon: ["#BFE3F2", "#D9F0F3", "#EAF6EE"],
  dusk: ["#1B2A4E", "#7A4C6B", "#E8925A"],
  night: ["#0A1830", "#143A55", "#2C6E7F"],
};

const rect = (x, y, w, h, fill, r = 2, o = 1) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${fill}" opacity="${o}"/>`;
const circle = (x, y, r, fill, o = 1) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}" opacity="${o}"/>`;
const shape = (d, fill, stroke, w = 2, o = 1) =>
  `<path d="${d}" fill="${fill || "none"}" opacity="${o}" ${stroke ? `stroke="${stroke}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"` : ""}/>`;
const gradient = (id, colors) =>
  `<linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1">${colors.map((c, i) => `<stop offset="${i / (colors.length - 1)}" stop-color="${c}"/>`).join("")}</linearGradient>`;

// Each room is drawn in a 149 x 84 space; the floor is at y = 84.
const ROOMS = {
  trips: (i) =>
    rect(-46, 50, 40, 30, i, 5) + shape("M-34 50v-7a4 4 0 0 1 4-4h8a4 4 0 0 1 4 4v7", null, i, 3) + rect(-39, 50, 3, 30, "#fff", 0, 0.35) + rect(-16, 50, 3, 30, "#fff", 0, 0.35) +
    circle(26, 50, 17, i, 0.9) + shape("M10 44q16 8 32 0M10 57q16 -8 32 0M26 33v34", null, "#fff", 1.5, 0.47) + shape("M26 67v8M17 79h18", null, i, 3) +
    rect(58, 68, 26, 12, i, 2, 0.6) + rect(62, 57, 18, 11, i, 2, 0.45),
  notes: (i) =>
    rect(22, 56, 100, 5, i) + rect(29, 61, 4, 23, i, 1) + rect(111, 61, 4, 23, i, 1) + shape("M100 56V36l-15 -10", null, i, 3) + shape("M77 30l12 -11 8 9z", i) +
    shape("M78 33l-14 22h34l-9 -22z", "#fff", null, 0, 0.33) + `<g transform="rotate(-7 48 50)">${rect(36, 37, 27, 18, "#fff")}${shape("M41 43h16M41 48h11", null, i, 1.6)}</g>` + shape("M62 53l13 -12", null, i, 3),
  gallery: (i) =>
    rect(18, 10, 34, 25, "#fff", 2, 0.8) + shape("M22 31l9 -11 7 8 4 -4 6 7z", i) + rect(60, 16, 22, 28, "#fff", 2, 0.8) + circle(71, 28, 6, i, 0.8) + rect(18, 42, 24, 18, "#fff", 2, 0.8) + shape("M21 57l7 -8 10 8z", i) +
    rect(98, 32, 30, 20, i, 4) + rect(107, 27, 11, 6, i) + circle(113, 42, 7, "#fff", 0.85) + circle(113, 42, 3.5, i) + shape("M113 52L101 83M113 52v31M113 52l12 31", null, i, 2.6),
  // The paint cans are drawn by the app, in the projects' own colors.
  projects: (i) =>
    rect(14, 60, 121, 5, i) + rect(22, 65, 4, 19, i, 1) + rect(123, 65, 4, 19, i, 1) + rect(14, 20, 121, 3, i, 1, 0.55) + shape("M28 23v9M24 32h8M50 23v6l6 6M78 23l0 8M112 23v10", null, i, 2.4),
  recipes: (i) =>
    rect(14, 56, 121, 28, i, 3, 0.55) + rect(52, 35, 42, 21, i, 5) + rect(46, 34, 54, 5, i) + circle(73, 31, 3.5, i) + shape("M64 24q-5 -6 0 -11t0 -10M81 24q-5 -6 0 -11t0 -10", null, i) +
    rect(22, 62, 30, 17, i, 2, 0.6) + rect(97, 62, 30, 17, i, 2, 0.6) + shape("M112 12v16M108 12v6q4 5 8 0v-6M126 12v16", null, i),
  habits: (i) =>
    rect(14, 64, 121, 4, i, 1) +
    [[34, 0.55], [74, 1], [114, 0.75]]
      .map(([x, s]) =>
        shape(`M${x - 10} 45h20l-3 19h-14z`, i) + shape(`M${x} 45v${-26 * s}`, null, i, 2.4) +
        `<ellipse cx="${x - 7 * s}" cy="${45 - 16 * s}" rx="${8 * s}" ry="${4.5 * s}" fill="${i}" transform="rotate(32 ${x - 7 * s} ${45 - 16 * s})"/>` +
        `<ellipse cx="${x + 7 * s}" cy="${45 - 23 * s}" rx="${8 * s}" ry="${4.5 * s}" fill="${i}" transform="rotate(-32 ${x + 7 * s} ${45 - 23 * s})"/>`)
      .join("") + rect(24, 68, 4, 16, i) + rect(121, 68, 4, 16, i),
  day: (i) =>
    rect(28, 46, 56, 26, i, 8) + rect(22, 40, 15, 34, i, 7) + rect(75, 40, 15, 34, i, 7) + rect(30, 26, 52, 30, i, 10) + rect(29, 74, 5, 10, i) + rect(78, 74, 5, 10, i) +
    shape("M112 84V34", null, i, 3) + shape("M101 34l5 -17h12l5 17z", i) + rect(104, 81, 16, 3, i) + shape("M46 56q9 -6 10 1q1 -7 10 -1v-11q-9 -5 -10 1q-1 -6 -10 -1z", "#fff", null, 0, 0.73),
};

/** Saves the part of the 390-wide drawing that starts at (x, y). */
async function save(name, x, y, w, h, body, { palette = true, scale = SCALE } = {}) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w * scale}" height="${h * scale}" viewBox="${x} ${y} ${w} ${h}">${body}</svg>`;
  await sharp(Buffer.from(svg)).png({ palette, compressionLevel: 9 }).toFile(path.join(OUT, `${name}.png`));
}

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  for (const [name, colors] of Object.entries(SKIES)) {
    // A thin strip the app stretches sideways.
    await save(`sky-${name}`, 0, 0, 4, 844, `<defs>${gradient("g", colors)}</defs><rect width="4" height="844" fill="url(#g)"/>`, { palette: false, scale: 1 });
  }
  const stars = [[40, 205], [268, 48], [288, 150], [232, 190], [300, 186], [352, 140], [330, 215], [62, 222], [118, 236], [205, 205], [262, 122]];
  await save("stars", 0, 0, 390, 260, stars.map(([x, y], i) => circle(x, y, i % 3 ? 1.1 : 1.7, "#fff", 0.75)).join(""));
  // A real crescent, so the sky shows through it.
  await save("moon", 310, 242, 40, 40, `<mask id="m"><rect x="310" y="242" width="40" height="40" fill="#fff"/>${circle(337, 256, 15, "#000")}</mask><g mask="url(#m)">${circle(330, 262, 17, "#FFF3D6")}</g>`, { palette: false });
  await save("sun", 292, 230, 76, 76, circle(330, 268, 38, "#FFB84D", 0.2) + circle(330, 268, 24, "#FFB84D"), { palette: false });
  await save("glow", 0, 0, 260, 220, `<defs><filter id="b" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="16"/></filter></defs><ellipse cx="130" cy="110" rx="92" ry="70" fill="#F0A53C" opacity=".32" filter="url(#b)"/>`, { palette: false, scale: 1 });

  for (const [time, p] of Object.entries({ night: NIGHT, day: DAY })) {
    await save(`land-${time}`, 0, 470, 390, 238, shape("M0 560Q90 470 200 545T390 500V844H0z", p.hill[0]) + shape("M0 640Q120 580 240 640T390 610V844H0z", p.hill[1]));
    await save(`shell-${time}`, 0, 228, 390, 484,
      rect(262, 262, 24, 52, p.edge, 3) + shape("M274 254q-9 -9 0 -18t2 -18", null, "#fff", 4, p.smoke) +
      shape("M195 236L372 348H18z", p.roof, p.roof, 8) + shape("M18 348L195 236L372 348", null, p.edge, 5) + rect(33, 346, 324, 364, p.wall, 4) +
      shape("M12 708q6 -30 14 0M20 708q6 -22 12 0M362 708q6 -28 13 0M370 708q5 -20 11 0", p.grass));
    await save(`shed-${time}`, 0, 0, 40, 34,
      rect(5, 13, 30, 20, p.shed[0], 1.5) + shape("M20 3L38 14H2z", p.shed[1], p.shed[1], 2) + rect(15, 19, 10, 14, p.shed[2], 1) + circle(22.5, 26.5, 0.9, p.shed[1]));
    for (const [key, draw] of Object.entries(ROOMS)) {
      for (const state of ["on", "off"]) {
        const ink = state === "on" ? p.ink : p.offInk;
        const defs = `<defs>${gradient("g", p[state])}</defs>`;
        const body = key === "trips"
          ? `${defs}<clipPath id="c"><path d="M195 254L322 336Q324 341 318 341H72Q66 341 68 336z"/></clipPath><g clip-path="url(#c)"><rect x="60" y="250" width="270" height="95" fill="url(#g)"/><g transform="translate(183 262) scale(.72)">${draw(ink)}</g>${rect(60, 319, 270, 24, p.strip, 0, p.stripAlpha)}</g>`
          : `${defs}<clipPath id="c"><rect width="149" height="112" rx="7"/></clipPath><g clip-path="url(#c)"><rect width="149" height="112" fill="url(#g)"/>${draw(ink)}${rect(0, 84, 149, 28, p.strip, 0, p.stripAlpha)}</g>`;
        if (key === "trips") await save(`${key}-${time}-${state}`, 64, 252, 262, 90, body);
        else await save(`${key}-${time}-${state}`, 0, 0, 149, 112, body);
      }
    }
  }
}

main();

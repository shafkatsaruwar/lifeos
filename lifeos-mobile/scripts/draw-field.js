// Draws the Careers field and its plants. Run from the repo root: node lifeos-mobile/scripts/draw-field.js
const sharp = require("sharp");
const [W, H, HORIZON] = [390, 470, 216];
const hill = (base, size, wave, start) => {
  let path = `M0 ${H}`;
  for (let x = 0; x <= W; x += 3) path += `L${x} ${(base - size * Math.sin(x * wave + start) - size * 0.4 * Math.sin(x * wave * 2.3 + start * 2)).toFixed(1)}`;
  return `${path}L${W} ${H}Z`;
};
const stops = (list) => list.map(([offset, color]) => `<stop offset="${offset}" stop-color="${color}"/>`).join("");
const scene = ({ sky, glow, far, near, field }) => `<svg xmlns="http://www.w3.org/2000/svg" width="${W * 2}" height="${H * 2}" viewBox="0 0 ${W} ${H}"><defs>
<linearGradient id="s" x2="0" y2="1">${stops(sky)}</linearGradient><linearGradient id="f" x2="0" y2="1">${stops(field)}</linearGradient>
<radialGradient id="g"><stop offset="0" stop-color="${glow}" stop-opacity=".95"/><stop offset="1" stop-color="${glow}" stop-opacity="0"/></radialGradient></defs>
<rect width="${W}" height="${HORIZON + 20}" fill="url(#s)"/><circle cx="300" cy="${HORIZON - 26}" r="125" fill="url(#g)"/>
<path d="${hill(HORIZON - 4, 15, 0.013, 0.6)}" fill="${far}"/><path d="${hill(HORIZON + 6, 11, 0.016, 2.4)}" fill="${near}"/><path d="${hill(HORIZON + 12, 5, 0.009, 0.7)}" fill="url(#f)"/></svg>`;
const save = (svg, name) => sharp(Buffer.from(svg)).jpeg({ quality: 90, chromaSubsampling: "4:4:4" }).toFile(`lifeos-mobile/assets/${name}`).then((info) => console.log(name, info.size));
save(scene({ sky: [[0, "#A9D8D0"], [0.6, "#DCEBD3"], [1, "#FBE7B4"]], glow: "#FFEEBC", far: "#8FC0AE", near: "#5C9F8C", field: [[0, "#2F7F6C"], [0.35, "#17604F"], [1, "#0B3F37"]] }), "field.jpg");
save(scene({ sky: [[0, "#071B26"], [0.6, "#0F3540"], [1, "#1F5553"]], glow: "#8FC9BE", far: "#1B4A4B", near: "#133B3C", field: [[0, "#14463F"], [0.35, "#0D352F"], [1, "#071F1E"]] }), "field-night.jpg");

const leaf = (x, y, turn, length, color, flip = 1) =>
  `<path transform="translate(${x} ${y}) scale(${flip} 1) rotate(${turn})" fill="${color}" d="M0 0C${length * 0.25} ${-length * 0.42} ${length * 0.8} ${-length * 0.36} ${length} 0C${length * 0.75} ${length * 0.2} ${length * 0.25} ${length * 0.2} 0 0Z"/>`;
const stem = (top) => `<ellipse cx="60" cy="112" rx="17" ry="5" fill="#04261F" opacity=".5"/><path d="M60 111C57 ${111 - (111 - top) * 0.35} 65 ${111 - (111 - top) * 0.6} 61 ${top}" fill="none" stroke="#BFE88F" stroke-width="3.6" stroke-linecap="round"/>`;
const plant = (body) => `<svg xmlns="http://www.w3.org/2000/svg" width="360" height="360" viewBox="0 0 120 120"><defs><radialGradient id="g"><stop offset="0" stop-color="#FFECAA" stop-opacity=".72"/><stop offset="1" stop-color="#FFECAA" stop-opacity="0"/></radialGradient></defs><circle cx="60" cy="66" r="54" fill="url(#g)"/>${body}</svg>`;
const petals = [0, 60, 120, 180, 240, 300].map((turn) => `<ellipse cx="61" cy="20" rx="6.4" ry="10" fill="#FFD66B" transform="rotate(${turn} 61 30)"/>`).join("");
Object.entries({
  sprout: stem(66) + leaf(61, 68, -50, 25, "#D3F2A6") + leaf(61, 68, -46, 22, "#B4E486", -1),
  plant: stem(55) + leaf(61, 86, -20, 27, "#9BD673") + leaf(61, 75, -24, 29, "#B4E486", -1) + leaf(61, 57, -54, 20, "#D3F2A6") + leaf(61, 57, -60, 17, "#C5EC96", -1),
  bloom: stem(38) + leaf(61, 88, -20, 27, "#9BD673") + leaf(61, 76, -24, 29, "#B4E486", -1) + leaf(62, 62, -30, 21, "#C5EC96") + petals + `<circle cx="61" cy="30" r="6.6" fill="#C26B1E"/>`,
}).forEach(([name, body]) => sharp(Buffer.from(plant(body))).png({ compressionLevel: 9 }).toFile(`lifeos-mobile/assets/field-${name}.png`).then((info) => console.log(name, info.size)));

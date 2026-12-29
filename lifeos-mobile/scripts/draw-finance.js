// Draws the Finance backdrop. Run from the repo root: node lifeos-mobile/scripts/draw-finance.js
const sharp = require("sharp");
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="780" height="1240">
<defs>
<linearGradient id="g" x1="0.15" y1="0" x2="0.6" y2="1"><stop offset="0" stop-color="#17132F"/><stop offset=".34" stop-color="#4F1B3C"/><stop offset=".68" stop-color="#9A3230"/><stop offset="1" stop-color="#C2542A"/></linearGradient>
<radialGradient id="a" cx="1" cy=".78" r=".75"><stop offset="0" stop-color="#F29A3E" stop-opacity=".5"/><stop offset="1" stop-color="#F29A3E" stop-opacity="0"/></radialGradient>
<radialGradient id="b" cx=".05" cy=".45" r=".6"><stop offset="0" stop-color="#7A2A63" stop-opacity=".45"/><stop offset="1" stop-color="#7A2A63" stop-opacity="0"/></radialGradient>
</defs><rect width="780" height="1240" fill="url(#g)"/><rect width="780" height="1240" fill="url(#b)"/><rect width="780" height="1240" fill="url(#a)"/></svg>`;
sharp(Buffer.from(svg)).jpeg({ quality: 92, chromaSubsampling: "4:4:4" }).toFile("lifeos-mobile/assets/finance-glow.jpg").then((info) => console.log(info.size));

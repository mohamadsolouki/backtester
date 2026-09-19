/**
 * Regenerates build/icon.png, which electron-builder converts into the
 * Windows .ico at package time. Kept as source so the mark can be adjusted
 * without hunting for a binary.
 */
import sharp from "sharp";
import { writeFileSync } from "node:fs";

// Trade Journal mark: a bound ledger on the sidebar's dark ground, with an
// equity curve rising across its page. Two shapes carry the whole idea, which
// is what keeps it readable at 16px in a taskbar - the teal spine and the pale
// page survive the downscale even after the chart line has blurred to a smear.
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
  <rect width="512" height="512" rx="112" fill="#0a1e1c"/>
  <rect x="104" y="88" width="304" height="336" rx="28" fill="#0f9f95"/>
  <line x1="136" y1="128" x2="136" y2="384" stroke="#08746f" stroke-width="12" stroke-linecap="round"/>
  <rect x="168" y="102" width="226" height="308" rx="12" fill="#f3f1ea"/>
  <polyline points="200,344 250,286 296,318 362,206"
            stroke="#08746f" stroke-width="26"
            stroke-linecap="round" stroke-linejoin="round" fill="none"/>
  <circle cx="362" cy="206" r="23" fill="#b9740e"/>
</svg>`;

const png = await sharp(Buffer.from(svg)).resize(512, 512).png().toBuffer();
writeFileSync("build/icon.png", png);
console.log("build/icon.png written", png.length, "bytes");

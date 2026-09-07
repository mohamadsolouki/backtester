/**
 * Regenerates build/icon.png, which electron-builder converts into the
 * Windows .ico at package time. Kept as source so the mark can be adjusted
 * without hunting for a binary.
 */
import sharp from "sharp";
import { writeFileSync } from "node:fs";

// Trade Journal mark: an upward equity step on the app's dark ground, in the
// product teal. Simple enough to stay legible at 16px in a taskbar.
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
  <rect width="512" height="512" rx="112" fill="#0a1413"/>
  <g stroke="#0f9f95" stroke-width="34" stroke-linecap="round" stroke-linejoin="round" fill="none">
    <polyline points="96,352 200,248 288,320 416,160"/>
  </g>
  <circle cx="416" cy="160" r="30" fill="#22c9bc"/>
  <g stroke="#e3a23a" stroke-width="20" stroke-linecap="round">
    <line x1="96" y1="416" x2="416" y2="416"/>
  </g>
</svg>`;

const png = await sharp(Buffer.from(svg)).resize(512, 512).png().toBuffer();
writeFileSync("build/icon.png", png);
console.log("build/icon.png written", png.length, "bytes");

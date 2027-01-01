// Renders the home screen and browser icons from src/lib/brand/mark.ts.
// Run with: node --experimental-strip-types scripts/generate-icons.mjs
import sharp from "sharp";
import { mkdir, writeFile } from "node:fs/promises";
import { markSvg } from "../src/lib/brand/mark.ts";

const square = Buffer.from(markSvg());
await mkdir("public/icons", { recursive: true });

const outputs = [
  ["src/app/apple-icon.png", 180],
  ["public/icons/icon-192.png", 192],
  ["public/icons/icon-512.png", 512],
];
for (const [file, size] of outputs) {
  await sharp(square, { density: 300 }).resize(size, size).png().toFile(file);
}
// favicon.ico for browsers without SVG icons: an ICO file holding one PNG.
const png32 = await sharp(Buffer.from(markSvg({ rounded: true })), { density: 300 }).resize(32, 32).png().toBuffer();
const header = Buffer.alloc(22);
header.writeUInt16LE(0, 0); header.writeUInt16LE(1, 2); header.writeUInt16LE(1, 4);
header.writeUInt8(32, 6); header.writeUInt8(32, 7); header.writeUInt16LE(1, 10); header.writeUInt16LE(32, 12);
header.writeUInt32LE(png32.length, 14); header.writeUInt32LE(22, 18);
await writeFile("src/app/favicon.ico", Buffer.concat([header, png32]));

// Browsers get a rounded vector icon for tabs and bookmarks.
await writeFile("src/app/icon.svg", markSvg({ rounded: true, size: 64 }));
console.log("Icons written");

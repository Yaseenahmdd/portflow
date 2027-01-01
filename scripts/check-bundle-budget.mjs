#!/usr/bin/env node
// Checks how much JavaScript each page loads up front, after `npm run build`.
// Sizes are gzip, as a phone downloads them. Raise a budget only on purpose.

import { readFileSync, readdirSync, existsSync } from "node:fs";
import { join, relative } from "node:path";
import { gzipSync } from "node:zlib";

const NEXT = ".next";
const KB = 1024;

// Initial JS per page, in KiB gzip. Set a little above the Jan 2027 figures
// (login 236, dashboard pages 266-287). About 225 of that is React, Next's
// router and the Supabase client, which every page needs.
const BUDGETS = {
  "/login": 245,
  "/dashboard": 300,
  "/dashboard/holdings": 300,
  "/dashboard/transactions": 300,
  "/dashboard/earnings": 300,
  "/dashboard/history": 300,
  "/dashboard/settings": 300,
};
// The largest single chunk any page loads up front, in KiB gzip. Chunks loaded
// later (exports, charts, the holding sheet) are listed but not held to it.
const LARGEST_CHUNK_BUDGET = 140;

if (!existsSync(join(NEXT, "server", "app"))) {
  console.error("No build found. Run `npm run build` first.");
  process.exit(1);
}

const gzipCache = new Map();
function gzipSize(file) {
  if (!gzipCache.has(file)) gzipCache.set(file, gzipSync(readFileSync(file), { level: 9 }).length);
  return gzipCache.get(file);
}

function routeHtml(route) {
  const file = join(NEXT, "server", "app", route === "/" ? "index.html" : `${route.slice(1)}.html`);
  return existsSync(file) ? readFileSync(file, "utf8") : null;
}

let failed = false;
let skipped = 0;
const rows = [];
const initialChunks = new Set();
for (const [route, budget] of Object.entries(BUDGETS)) {
  const html = routeHtml(route);
  if (!html) {
    skipped += 1;
    rows.push([route, "not prerendered", "", ""]);
    continue;
  }
  const scripts = [...new Set([...html.matchAll(/<script[^>]+src="(\/_next\/static\/[^"]+\.js)"/g)].map((m) => m[1]))];
  for (const src of scripts) initialChunks.add(src.replace(/^\/_next\/static\/chunks\//, ""));
  const total = scripts.reduce((sum, src) => sum + gzipSize(join(NEXT, src.replace(/^\/_next\//, ""))), 0) / KB;
  const over = total > budget;
  failed ||= over;
  rows.push([route, `${total.toFixed(1)} KiB`, `${budget} KiB`, over ? "OVER" : "ok"]);
}

const chunkDir = join(NEXT, "static", "chunks");
const chunks = [];
(function walk(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) walk(path);
    else if (entry.name.endsWith(".js")) chunks.push([relative(chunkDir, path), gzipSize(path) / KB]);
  }
})(chunkDir);
chunks.sort((a, b) => b[1] - a[1]);
const [largestName, largestSize] = chunks.find(([name]) => initialChunks.has(name)) ?? ["-", 0];
const [lazyName, lazySize] = chunks.find(([name]) => !initialChunks.has(name)) ?? ["-", 0];
const chunkOver = largestSize > LARGEST_CHUNK_BUDGET;
failed ||= chunkOver;

const width = Math.max(...rows.map((row) => row[0].length), 24);
console.log(`${"Page".padEnd(width)}  ${"Initial JS".padStart(12)}  ${"Budget".padStart(9)}`);
for (const [route, size, budget, status] of rows) {
  console.log(`${route.padEnd(width)}  ${size.padStart(12)}  ${budget.padStart(9)}  ${status}`);
}
console.log(
  `\nLargest up-front chunk: ${largestName} ${largestSize.toFixed(1)} KiB (budget ${LARGEST_CHUNK_BUDGET} KiB) ${chunkOver ? "OVER" : "ok"}`
);
console.log(`Largest chunk loaded later: ${lazyName} ${lazySize.toFixed(1)} KiB`);
console.log(`All chunks: ${chunks.reduce((sum, [, size]) => sum + size, 0).toFixed(1)} KiB gzip in ${chunks.length} files`);

if (skipped) {
  console.log(
    `\n${skipped} page(s) render per request (Supabase is configured), so they weren't measured.` +
      "\nTo measure them, build without NEXT_PUBLIC_SUPABASE_URL set, e.g. in a copy without .env.local."
  );
}

if (failed) {
  console.error("\nOver budget. Look for a heavy import that could load later with next/dynamic.");
  process.exit(1);
}

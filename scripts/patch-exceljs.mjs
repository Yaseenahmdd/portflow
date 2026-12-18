import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";

// With unzipper 0.12, ExcelJS's pause/resume helper can see "end" while ZIP
// entries are still buffered. Node's async iterator drains them in order.
const require = createRequire(import.meta.url);
const file = require.resolve("exceljs/lib/stream/xlsx/workbook-reader.js");
const source = readFileSync(file, "utf8");
const before = "for await (const entry of iterateStream(zip)) {";
const after = "for await (const entry of zip) {";

if (require("exceljs/package.json").version !== "4.4.0" ||
    (!source.includes(before) && !source.includes(after))) {
  throw new Error("Review the ExcelJS streaming workaround and run the positions export tests.");
}
if (source.includes(before)) writeFileSync(file, source.replace(before, after));

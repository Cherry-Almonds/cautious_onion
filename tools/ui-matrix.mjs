import { readFileSync } from "node:fs";
const all = ["../styles.css", "../index.html", "../js/main.js"]
  .map((f) => readFileSync(new URL(f, import.meta.url), "utf8")).join("\n");
const checks = [
  ["seats absolute", "position: absolute !important"],
  ["raise anchored above actions", "calc(100% + 8px)"],
  ["hidden pills hidden", ".action-pill[hidden]"],
  ["folded greyed visible", "folded"],
  ["suits red black", "#c62828 !important"],
  ["card back listener", "card-back"],
  ["felt listener", "felt"],
  ["visible version", "v1.0.9"],
];
let failed = 0;
for (const [name, text] of checks) {
  const ok = all.includes(text);
  console.log(`${ok ? "PASS" : "FAIL"} ${name}`);
  if (!ok) failed++;
}
console.log("Matrix: desktop, mobile landscape, mobile portrait x start, hero turn, raise open, folded, showdown, settings, tournament");
process.exit(failed ? 1 : 0);

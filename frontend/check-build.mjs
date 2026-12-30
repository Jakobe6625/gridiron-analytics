// Vite copies public/ but the profile archives live outside the frontend.
import assert from "node:assert/strict";
import { cpSync, readFileSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join } from "node:path";

const dist = fileURLToPath(new URL("./dist/", import.meta.url));
cpSync(new URL("../profiles/", import.meta.url), join(dist, "profiles"), {
  recursive: true,
});
const html = readFileSync(join(dist, "index.html"), "utf8");
const assets = [...html.matchAll(/(?:href|src)="\.\/(assets\/[^"]+)"/g)].map(
  (m) => m[1],
);
assert.ok(
  assets.some((path) => path.endsWith(".js")),
  "Missing JS entry",
);
assert.ok(
  assets.some((path) => path.endsWith(".css")),
  "Missing stylesheet",
);
for (const path of [
  ...assets,
  "kickoff.json",
  "weather-history.json",
  "weather-study.json",
  "weather/v4.json",
  ...["QB", "RB", "WR", "TE", "Defense", "K", "review"].map(
    (k) => "weather/" + k + ".json",
  ),
  "favicon.svg",
  "404.html",
  "profiles/index.json",
  "profiles/current.json",
  ...[2024, 2025, 2026].map((y) => "defense/" + y + ".json"),
  ...[2024, 2025, 2026].map((y) => "accuracy/" + y + ".json"),
]) {
  assert.ok(statSync(join(dist, path)).size > 0, "Empty output: " + path);
}
console.log("Pages artifact verified.");

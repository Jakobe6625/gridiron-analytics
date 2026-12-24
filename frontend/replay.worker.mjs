import { replayDefense } from "./defenseAccuracy.mjs";

// Use the same weekly credit files as the leaderboard. Keep the replay off the UI thread.
self.onmessage = async ({ data: { year, season, base } }) => {
  const file = "defense/" + year + ".json";
  const urls = [new URL(file, base)];
  if (year === "2026")
    urls.unshift(
      "https://raw.githubusercontent.com/Jakobe6625/gridiron-analytics/refs/heads/main/frontend/public/" +
        file,
    );
  for (const url of urls) {
    try {
      const response = await fetch(url, {
        signal: AbortSignal.timeout(12000),
        cache: "no-cache",
      });
      if (!response.ok) continue;
      const { REG } = await response.json();
      self.postMessage(replayDefense(year, season, REG));
      return;
    } catch {
      /* A newer credit file can precede the matching team snapshot. */
    }
  }
  self.postMessage({ error: true });
};

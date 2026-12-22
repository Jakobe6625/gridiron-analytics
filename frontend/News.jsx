import React, { useEffect, useState } from "react";

import bundled from "./news.json";
const url =
  "https://raw.githubusercontent.com/Jakobe6625/gridiron-analytics/refs/heads/main/frontend/news.json";
const time = new Intl.DateTimeFormat(undefined, {
  month: "short",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
});
let saved = bundled;
export default function News() {
  const [feed, setFeed] = useState(saved);
  const [busy, setBusy] = useState(true);
  const [failed, setFailed] = useState(false);
  const [refresh, request] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => request((n) => n + 1), 300000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    const timeout = setTimeout(() => controller.abort(), 12000);
    setBusy(true);
    (async () => {
      try {
        const response = await fetch(url, {
          signal: controller.signal,
          cache: "no-store",
        });
        if (!response.ok) throw Error("Feed unavailable");
        const next = await response.json();
        if (
          !Number.isFinite(next.checked) ||
          !next.stories?.length ||
          !next.stories.every(
            (s) =>
              /^https:\/\/(www\.)?espn\.com\//.test(s.href) &&
              Number.isFinite(s.published),
          )
        )
          throw Error("Invalid news");
        if (active) {
          if (next.checked >= saved.checked) saved = next;
          setFeed(saved);
          setFailed(false);
        }
      } catch {
        if (active) setFailed(true);
      } finally {
        clearTimeout(timeout);
        if (active) setBusy(false);
      }
    })();
    return () => {
      active = false;
      clearTimeout(timeout);
      controller.abort();
    };
  }, [refresh]);
  return (
    <>
      <div className="row title">
        <div>
          <h1>NFL news</h1>
          <div className="meta">ESPN · Feed scheduled every 15 minutes</div>
        </div>
        <button
          className="refresh"
          disabled={busy}
          onClick={() => request((n) => n + 1)}
        >
          {busy ? "Checking…" : "↻ Refresh"}
        </button>
      </div>
      <p role="status" className={failed ? "warn" : "health"}>
        {failed && "Couldn’t refresh. Showing previous headlines. "}
        Headlines updated {time.format(feed.checked)}
      </p>
      <div className="newsGrid">
        {feed?.stories.map((a) => (
          <a
            className="story"
            key={a.href}
            href={a.href}
            target="_blank"
            rel="noopener noreferrer"
          >
            {a.image && (
              <img
                loading="lazy"
                alt=""
                src={a.image}
                onError={(e) => (e.target.hidden = true)}
              />
            )}
            <div>
              <small>ESPN · {time.format(a.published)} ↗</small>
              {a.headline}
            </div>
          </a>
        ))}
      </div>
    </>
  );
}

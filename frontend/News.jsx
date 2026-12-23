import React, { useEffect, useState } from "react";

import { readFeed } from "./headlines.mjs";
import bundled from "./news.json";
const url =
  "https://raw.githubusercontent.com/Jakobe6625/gridiron-analytics/refs/heads/main/frontend/news.json";
const time = new Intl.DateTimeFormat(undefined, {
  year: "numeric",
  timeZoneName: "short",
  month: "short",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
});
let saved = readFeed(bundled);
export default function News({ onExpand }) {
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
        const next = readFeed(await response.json());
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
  const compact = Boolean(onExpand);
  const stories = compact ? feed.stories.slice(0, 3) : feed.stories;
  const articles = stories.filter((story) => story.type === "Article");
  const featured = articles.length
    ? articles.slice(0, Math.min(3, Math.ceil(stories.length / 4)))
    : stories.slice(0, 1);
  const latest = stories.filter((story) => !featured.includes(story));
  const status = (
    <div role="status" className={failed ? "warn" : "health"}>
      {failed && "Couldn’t refresh. Showing saved headlines. "}
      Feed updated {time.format(feed.checked)}
    </div>
  );
  if (compact)
    return (
      <section className="digest">
        <div className="row">
          <h3>NFL news</h3>
          <button className="link" onClick={onExpand}>
            All news →
          </button>
        </div>
        {stories.map((story) => (
          <Story key={story.href} story={story} />
        ))}
        {status}
      </section>
    );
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
          {busy ? "Checking…" : "Refresh"}
        </button>
      </div>
      <section className="newsroom" aria-label="ESPN NFL coverage">
        {status}
        <div className="newsGrid">
          <div>
            <h2>Featured</h2>
            {featured.map((story) => (
              <Story key={story.href} story={story} />
            ))}
          </div>
          {latest.length > 0 && (
            <div>
              <h2>Latest headlines</h2>
              {latest.map((story) => (
                <Story key={story.href} story={story} />
              ))}
            </div>
          )}
        </div>
      </section>
    </>
  );
}

function Story({ story }) {
  return (
    <article>
      <a
        className="story"
        href={story.href}
        target="_blank"
        rel="noopener noreferrer"
      >
        <small>
          <b>ESPN</b> · {story.type} ·{" "}
          <time dateTime={new Date(story.published).toISOString()}>
            {time.format(story.published)}
          </time>
        </small>
        <span>
          {story.headline} <span aria-hidden="true">↗</span>
        </span>
      </a>
    </article>
  );
}

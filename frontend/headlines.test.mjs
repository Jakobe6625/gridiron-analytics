import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { readFeed } from "./headlines.mjs";

const saved = JSON.parse(readFileSync(new URL("./news.json", import.meta.url)));
test("ESPN headlines retain source, time and original link without artwork", () => {
  const { stories } = readFeed(saved);
  assert.equal(stories.length, saved.stories.length);
  for (const { headline, published, href } of saved.stories) {
    const item = stories.find((story) => story.href === href);
    assert.equal(item.headline, headline);
    assert.equal(item.published, published);
    assert.ok(!("image" in item));
  }
});
test("reject invalid refreshes so the previous feed can stay visible", () => {
  for (const bad of [
    { headline: " " },
    { published: null },
    { published: 9e15 },
    { href: "https://espn.com.example.org/nfl" },
    { href: "javascript:void(0)" },
  ]) {
    assert.throws(() =>
      readFeed({ ...saved, stories: [{ ...saved.stories[0], ...bad }] }),
    );
  }
});
test("sort articles and clips by publication time", () => {
  const item = saved.stories[0];
  const stories = [
    { ...item, href: "https://www.espn.com/video/clip/_/id/1" },
    {
      ...item,
      href: "https://www.espn.com/nfl/story/_/id/2",
      published: item.published + 100,
    },
  ];
  assert.deepEqual(
    readFeed({ ...saved, stories }).stories.map((s) => s.type),
    ["Article", "Video"],
  );
});

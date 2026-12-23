// Keep the publisher's wording and URL together. Ignore optional media fields.
const validTime = (ms) =>
  Number.isSafeInteger(ms) && ms > 0 && Number.isFinite(new Date(ms).getTime());

export function readFeed(feed) {
  if (
    !validTime(feed?.checked) ||
    !Array.isArray(feed.stories) ||
    !feed.stories.length
  )
    throw Error("Missing news feed");
  const stories = feed.stories.map(({ headline, href, published }) => {
    if (
      typeof headline !== "string" ||
      !headline.trim() ||
      !validTime(published) ||
      typeof href !== "string" ||
      !/^https:\/\/(?:www\.)?espn\.com\/[^\s\\]+$/.test(href)
    )
      throw Error("Invalid ESPN story");
    const path = new URL(href).pathname;
    const type = path.startsWith("/video/")
      ? "Video"
      : path.includes("/story/")
        ? "Article"
        : "Link";
    return { headline, href, published, type };
  });
  return {
    checked: feed.checked,
    stories: stories.sort((a, b) => b.published - a.published),
  };
}

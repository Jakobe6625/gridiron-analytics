"""Publish headline metadata only, linking readers to the original ESPN stories."""
import json
from datetime import datetime, timezone
from pathlib import Path
from urllib.request import Request, urlopen
from urllib.parse import urlparse

URL = "https://site.api.espn.com/apis/site/v2/sports/football/nfl/news?limit=20"
target = Path(__file__).parent / "frontend" / "news.json"


def fetch():
    with urlopen(Request(URL, headers={"Accept": "application/json"}), timeout=25) as res:
        articles = json.load(res)["articles"]
    stories = {}
    for article in articles:
        href = article.get("links", {}).get("web", {}).get("href", "")
        link = urlparse(href)
        if link.scheme != "https" or link.hostname not in {"espn.com", "www.espn.com"}:
            continue
        if not article.get("headline") or not article.get("published"):
            continue
        published = datetime.fromisoformat(article["published"]).timestamp()
        image = (article.get("images") or [{}])[0].get("url", "")
        stories[href] = dict(headline=article["headline"], href=href,
                             published=int(published * 1000),
                             image=image if image.startswith("https://a.espncdn.com/") else None)
    if not stories:
        raise ValueError("No valid headlines")
    return sorted(stories.values(), key=lambda s: -s["published"])


if __name__ == "__main__":
    stories = fetch()
    old = json.loads(target.read_text()) if target.exists() else {}
    if old.get("stories") and old["stories"][0]["published"] > stories[0]["published"]:
        raise ValueError("Feed is older than saved news")
    if old.get("stories") != stories:
        target.write_text(json.dumps(dict(stories=stories, checked=int(datetime.now(timezone.utc).timestamp()*1000)),indent=2))
    print(len(stories), "ESPN links")

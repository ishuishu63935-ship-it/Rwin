import { summarizeHeadline } from "./ai.js";
import { dedupeHeadlines, oneLineSummary, parseRssItems } from "./rss.js";

export const NEWS_KEY = "news:headlines";
export const NEWS_FEEDS = [
  {
    source: "Google News India Entertainment",
    url: "https://news.google.com/rss/search?q=entertainment+when:1d&hl=en-IN&gl=IN&ceid=IN:en"
  },
  {
    source: "Google News India Cricket",
    url: "https://news.google.com/rss/search?q=cricket+when:1d&hl=en-IN&gl=IN&ceid=IN:en"
  },
  {
    source: "Google News India Films",
    url: "https://news.google.com/rss/headlines/section/topic/ENTERTAINMENT?hl=en-IN&gl=IN&ceid=IN:en"
  }
];

export async function readStoredNews(kv) {
  if (!kv) return { updatedAt: null, headlines: [] };
  try {
    const raw = await kv.get(NEWS_KEY, "json");
    if (raw && Array.isArray(raw.headlines)) return raw;
    if (typeof raw === "string") {
      const parsed = JSON.parse(raw);
      if (parsed && Array.isArray(parsed.headlines)) return parsed;
    }
  } catch (_) {
    /* Keep bots talking even if KV news is missing or corrupt. */
  }
  return { updatedAt: null, headlines: [] };
}

async function fetchFeed(feed) {
  const res = await fetch(feed.url, {
    headers: { "User-Agent": "RWIN-news-bot/1.0", Accept: "application/rss+xml, application/xml, text/xml" }
  });
  if (!res.ok) throw new Error(`Feed ${feed.source} failed`);
  return parseRssItems(await res.text(), feed.source);
}

export async function refreshNews(env) {
  const kv = env.BOT_NEWS;
  const previous = await readStoredNews(kv);
  const collected = [];
  for (const feed of NEWS_FEEDS) {
    try {
      const items = await fetchFeed(feed);
      collected.push(...items);
    } catch (_) {
      /* One feed failing should not wipe the others. */
    }
  }

  const latest = dedupeHeadlines(collected, 20);
  if (!latest.length) {
    return { ok: false, keptPrevious: previous.headlines.length > 0, count: previous.headlines.length };
  }

  const headlines = [];
  for (const item of latest) {
    const summary = env.AI
      ? await summarizeHeadline(env.AI, item.title, item.summary)
      : oneLineSummary(item.summary || item.title);
    headlines.push({
      title: item.title,
      summary: oneLineSummary(summary || item.summary || item.title),
      source: item.source,
      link: item.link,
      publishedAt: item.publishedAt
    });
  }

  const payload = { updatedAt: new Date().toISOString(), headlines };
  if (kv) await kv.put(NEWS_KEY, JSON.stringify(payload));
  return { ok: true, count: headlines.length };
}

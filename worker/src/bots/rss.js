function decodeXml(text) {
  return String(text || "")
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function tagValue(block, tag) {
  const match = String(block || "").match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`, "i"));
  return match ? decodeXml(match[1]) : "";
}

export function parseRssItems(xml, source = "") {
  const items = [];
  const blocks = String(xml || "").match(/<item[\s\S]*?<\/item>/gi) || [];
  for (const block of blocks) {
    const title = tagValue(block, "title");
    if (!title) continue;
    items.push({
      title,
      summary: tagValue(block, "description") || title,
      link: tagValue(block, "link"),
      publishedAt: tagValue(block, "pubDate"),
      source: source || tagValue(block, "source")
    });
  }
  return items;
}

export function dedupeHeadlines(items, limit = 20) {
  const seen = new Set();
  const out = [];
  for (const item of items || []) {
    const key = String(item.title || "").toLowerCase().replace(/\s+-\s+[^-]+$/, "").trim();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(item);
    if (out.length >= limit) break;
  }
  return out;
}

export function oneLineSummary(text, max = 140) {
  const clean = decodeXml(text).replace(/\s+-\s+[^-]+$/, "").trim();
  if (clean.length <= max) return clean;
  return `${clean.slice(0, max - 1).trim()}…`;
}

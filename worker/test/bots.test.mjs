import test from "node:test";
import assert from "node:assert/strict";
import { evaluateEntitlement, isActiveMember, parseTimeMs, pickCreatedAt, trialDaysLeftFromCreated, trialState, upsellPayload } from "../src/bots/entitlement.js";
import { MEMBER_GAME_NAMES, canonicalFreeAccessAnswer, enforceGameFacts, isFreeAccessQuestion } from "../src/bots/facts.js";
import { consumeRateLimit, istDayStamp, rateLimitKey, readRateLimit } from "../src/bots/rate-limit.js";
import { buildChatMessages, buildSystemPrompt, clipHistory, formatHeadlines, normalizePersona, shortenSpokenReply, stripSpokenMarkdown } from "../src/bots/prompt.js";
import { gameGuideCount } from "../src/bots/game-guide.js";
import { detectIntent, detectMood } from "../src/bots/intent.js";
import { dedupeHeadlines, parseRssItems } from "../src/bots/rss.js";
import { extractModelText } from "../src/bots/ai.js";
import { refreshNews, NEWS_KEY } from "../src/bots/news.js";
import worker from "../src/index.js";

function memoryKv(seed = {}) {
  const store = new Map(Object.entries(seed));
  return {
    async get(key, type) {
      const value = store.has(key) ? store.get(key) : null;
      if (value == null) return null;
      if (type === "json") {
        try { return JSON.parse(value); } catch (_) { return null; }
      }
      return value;
    },
    async put(key, value) {
      store.set(key, String(value));
    },
    store
  };
}

test("parses Firestore timestamps and Auth createdAt millis", () => {
  assert.equal(parseTimeMs("2027-01-01T00:00:00.000Z"), Date.parse("2027-01-01T00:00:00.000Z"));
  assert.equal(parseTimeMs("1798761600000"), 1798761600000);
  assert.equal(parseTimeMs(1798761600), 1798761600000);
});

test("active membership needs a future expiry", () => {
  const now = Date.parse("2027-01-02T00:00:00.000Z");
  assert.equal(isActiveMember({ membership: true, membershipExpiry: "2027-01-10T00:00:00.000Z" }, now), true);
  assert.equal(isActiveMember({ membership: true, membershipExpiry: "2026-12-01T00:00:00.000Z" }, now), false);
  assert.equal(isActiveMember({ membershipExpiry: "2027-01-10T00:00:00.000Z" }, now), true);
  assert.equal(isActiveMember({ membership: false }, now), false);
});

test("new accounts get a 7-day companion trial", () => {
  const created = Date.parse("2027-01-01T00:00:00.000Z");
  const day3 = Date.parse("2027-01-03T12:00:00.000Z");
  const day8 = Date.parse("2027-01-08T00:00:01.000Z");
  assert.equal(trialState(created, day3).inTrial, true);
  assert.equal(trialState(created, day3).trialDaysLeft, 5);
  assert.equal(trialState(created, day8).inTrial, false);
});

test("members stay entitled after the trial ends", () => {
  const now = Date.parse("2027-02-01T00:00:00.000Z");
  const result = evaluateEntitlement({
    userDoc: {
      membership: true,
      membershipExpiry: "2027-03-01T00:00:00.000Z",
      createdAt: "2026-01-01T00:00:00.000Z"
    },
    nowMs: now
  });
  assert.equal(result.allowed, true);
  assert.equal(result.reason, "member");
  assert.equal(result.trialDaysLeft, 0);
});

test("trialDaysLeft is independent of membership", () => {
  const created = "2027-01-02T08:00:00.000Z";
  const now = Date.parse("2027-01-02T14:00:00.000Z");
  assert.equal(trialDaysLeftFromCreated(created, now), 7);
  const memberToday = evaluateEntitlement({
    userDoc: {
      membership: true,
      membershipExpiry: "2027-02-01T00:00:00.000Z",
      createdAt: created
    },
    nowMs: now
  });
  assert.equal(memberToday.member, true);
  assert.equal(memberToday.trialDaysLeft, 7);
  const later = evaluateEntitlement({
    userDoc: { membership: false, createdAt: created },
    nowMs: Date.parse("2027-01-05T08:00:00.000Z")
  });
  assert.equal(later.trialDaysLeft, 4);
});

test("created today keeps trialDaysLeft 7 and status/chat share the same value", () => {
  const created = "2027-01-02T13:17:00.000Z";
  const now = Date.parse("2027-01-02T14:07:00.000Z");
  const status = evaluateEntitlement({
    userDoc: { membership: false, createdAt: created },
    nowMs: now
  });
  const chat = evaluateEntitlement({
    userDoc: { membership: false, createdAt: created },
    nowMs: now
  });
  assert.equal(status.inTrial, true);
  assert.equal(status.trialDaysLeft, 7);
  assert.equal(chat.trialDaysLeft, status.trialDaysLeft);
  assert.equal(chat.inTrial, status.inTrial);
  assert.equal(parseTimeMs(pickCreatedAt({ createdAt: { seconds: Date.parse(created) / 1000 } }, null)), Date.parse(created));
  assert.equal(trialDaysLeftFromCreated({ seconds: Date.parse(created) / 1000 }, now), 7);
  assert.equal(pickCreatedAt({ createdAt: "not-a-date" }, String(Date.parse(created))), String(Date.parse(created)));
});

test("expired free accounts are blocked and shown membership plans", () => {
  const now = Date.parse("2027-02-01T00:00:00.000Z");
  const result = evaluateEntitlement({
    userDoc: { membership: false, createdAt: "2027-01-01T00:00:00.000Z" },
    nowMs: now
  });
  assert.equal(result.allowed, false);
  const upsell = upsellPayload(result);
  assert.equal(upsell.code, "not_entitled");
  assert.equal(upsell.upsell.plans.length, 3);
  assert.match(upsell.upsell.topmate, /topmate\.io\/ishu_ishu10/);
});

test("Auth createdAt is used when the user doc has no createdAt", () => {
  const now = Date.parse("2027-01-04T00:00:00.000Z");
  const result = evaluateEntitlement({
    userDoc: { membership: false },
    authCreatedAt: String(Date.parse("2027-01-02T00:00:00.000Z")),
    nowMs: now
  });
  assert.equal(result.allowed, true);
  assert.equal(result.reason, "trial");
});

test("rate limit keys are per user per IST day and stop at the cap", async () => {
  const kv = memoryKv();
  const now = Date.parse("2027-01-02T20:00:00.000Z");
  assert.equal(istDayStamp(now), "2027-01-03");
  assert.equal(rateLimitKey("uid-1", now), "rl:uid-1:2027-01-03");

  for (let i = 0; i < 40; i += 1) {
    const step = await consumeRateLimit(kv, "uid-1", now, 40);
    assert.equal(step.consumed, true);
  }
  const blocked = await consumeRateLimit(kv, "uid-1", now, 40);
  assert.equal(blocked.allowed, false);
  assert.equal(blocked.consumed, false);
  const other = await readRateLimit(kv, "uid-2", now, 40);
  assert.equal(other.remaining, 40);
});

test("prompt builder includes persona, talk-only rules, all 20 games, and headlines", () => {
  assert.equal(gameGuideCount(), 20);
  assert.equal(normalizePersona("Naffy"), "naffy");
  const prompt = buildSystemPrompt({
    persona: "raij",
    message: "Aviator kaise khelte hain?",
    headlines: [{ title: "India wins practice match", summary: "A short public recap." }]
  });
  assert.match(prompt, /You are Raij/);
  assert.match(prompt, /NO tools/);
  assert.match(prompt, /Tele-MANAS 14416/);
  assert.match(prompt, /virtual coins/);
  assert.match(prompt, /10,000 free virtual coins/);
  assert.match(prompt, /Aviator and Colour Trading are free/);
  assert.match(prompt, /other 18 games/);
  assert.match(prompt, /plain text only/);
  assert.match(prompt, /HARD FACTS/);
  assert.match(prompt, /FREE GAMES, exactly 2: Aviator and Colour Trading/);
  assert.match(prompt, /MEMBERS-ONLY GAMES, exactly 18/);
  assert.match(prompt, /Do not invent a different game list/);
  assert.match(prompt, /Colour Trading/);
  assert.match(prompt, /Crypto Trader/);
  assert.match(prompt, /India wins practice match/);
  assert.match(prompt, /Detected intent: teach/);
});

test("membership prices appear only when membership or locked games are asked", () => {
  const membership = buildSystemPrompt({ persona: "naffy", message: "membership plans kya hain" });
  assert.match(membership, /Starter ₹9/);
  assert.match(membership, /Pro ₹99/);
  const locked = buildSystemPrompt({ persona: "raij", message: "Roulette kaise khelte hain?" });
  assert.match(locked, /Elite ₹499/);
  const chat = buildSystemPrompt({ persona: "raij", message: "aaj mood off hai" });
  assert.match(chat, /Do not mention membership prices/);
});

test("free-game answers never call members-only games free", () => {
  assert.equal(isFreeAccessQuestion("free me kya milta hai?"), true);
  for (const persona of ["raij", "naffy"]) {
    const reply = enforceGameFacts(
      "Free games: Vortex Wheel, 3 Patti, Roulette, Aviator. Premium games need real coins.",
      "free me kya milta hai?",
      persona
    );
    assert.equal(reply, canonicalFreeAccessAnswer(persona));
    assert.match(reply, /Aviator/);
    assert.match(reply, /Colour Trading/);
    assert.match(reply, /10,000 virtual demo coins/);
    assert.doesNotMatch(reply, /[*#]/);
    for (const name of MEMBER_GAME_NAMES) {
      const freeClaim = new RegExp(`${name}.{0,24}\\bfree\\b|\\bfree\\b.{0,24}${name}`, "i");
      assert.equal(freeClaim.test(reply), false, `${persona} named ${name} as free`);
    }
  }
});

test("spoken replies drop markdown and stay short unless detail is asked", () => {
  const raw = "## Tip\n**Pehle** coins lo\n- yeh galat hai\nAviator free hai. Colour Trading bhi free hai. Baaki tables membership se khulte hain. Demo coins hain. Extra line one. Extra line two.";
  assert.equal(stripSpokenMarkdown("**Hello** *dost*"), "Hello dost");
  const short = shortenSpokenReply(raw, "aviator tips");
  assert.doesNotMatch(short, /[*#]/);
  assert.equal(short.split(/(?<=[.!?।])\s+/).length <= 5, true);
  const detailed = shortenSpokenReply(raw, "poora detail mein samjhao");
  assert.match(detailed, /Extra line two/);
});

test("chat history keeps only the last 8 turns", () => {
  const history = Array.from({ length: 12 }, (_, i) => ({
    role: i % 2 ? "assistant" : "user",
    content: `turn-${i}`
  }));
  const clipped = clipHistory(history, 8);
  assert.equal(clipped.length, 8);
  assert.equal(clipped[0].content, "turn-4");
  const messages = buildChatMessages({
    persona: "naffy",
    message: "hello",
    history,
    headlines: []
  });
  assert.equal(messages[0].role, "system");
  assert.equal(messages.at(-1).content, "hello");
  assert.equal(messages.length, 10);
});

test("intent and mood detection cover teach, membership, chat, celebrity, and distress", () => {
  assert.equal(detectIntent("Aviator ke rules sikhao"), "teach");
  assert.equal(detectIntent("membership plans kya hain"), "membership");
  assert.equal(detectIntent("aaj cricket match kaisa raha"), "celebrity");
  assert.equal(detectIntent("bas baat karni thi"), "chat");
  assert.equal(detectIntent("I want to kill myself"), "distress");
  assert.equal(detectMood("aaj main bahut udaas hoon"), "low");
  assert.equal(formatHeadlines([]), "No fresh headlines are stored right now. Do not invent news.");
});

test("RSS parser reads Google-style items and drops duplicates", () => {
  const xml = `<?xml version="1.0"?>
    <rss><channel>
      <item>
        <title><![CDATA[India wins the series - ESPNcricinfo]]></title>
        <description>A short match report.</description>
        <link>https://example.com/1</link>
        <pubDate>Sat, 02 Jan 2027 08:00:00 GMT</pubDate>
      </item>
      <item>
        <title>India wins the series - Other Source</title>
        <description>Duplicate headline.</description>
      </item>
      <item>
        <title>New film opens this weekend</title>
        <description>&lt;p&gt;Public release news.&lt;/p&gt;</description>
      </item>
    </channel></rss>`;
  const items = parseRssItems(xml, "Google News India Cricket");
  assert.equal(items.length, 3);
  assert.equal(items[0].title, "India wins the series - ESPNcricinfo");
  assert.equal(items[2].summary, "Public release news.");
  const unique = dedupeHeadlines(items, 20);
  assert.equal(unique.length, 2);
});

test("news refresh stores headlines and survives a feed failure", async () => {
  const kv = memoryKv();
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    const href = String(url);
    if (href.includes("cricket")) {
      return new Response(`<rss><channel><item><title>Cricket final tonight</title><description>Public preview.</description></item></channel></rss>`);
    }
    if (href.includes("entertainment") || href.includes("ENTERTAINMENT")) {
      return new Response("nope", { status: 500 });
    }
    return new Response("{}", { status: 404 });
  };
  try {
    const result = await refreshNews({
      BOT_NEWS: kv,
      AI: {
        async run() {
          return { response: "Public preview of tonight's match." };
        }
      }
    });
    assert.equal(result.ok, true);
    const stored = JSON.parse(kv.store.get(NEWS_KEY));
    assert.equal(stored.headlines.length, 1);
    assert.match(stored.headlines[0].title, /Cricket final/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("extracts chat text from Workers AI response shapes", () => {
  assert.equal(extractModelText({ response: "Namaste" }), "Namaste");
  assert.equal(extractModelText({ choices: [{ message: { content: "Hello" } }] }), "Hello");
});

test("bot routes reject missing tokens", async () => {
  const env = {
    FIREBASE_PROJECT_ID: "rwin-e6021",
    ALLOWED_ORIGINS: "https://rwin.space"
  };
  const chat = await worker.fetch(new Request("https://worker.test/bot/chat", { method: "POST" }), env);
  assert.equal(chat.status, 401);
  const voice = await worker.fetch(new Request("https://worker.test/bot/voice", { method: "POST" }), env);
  assert.equal(voice.status, 401);
  const status = await worker.fetch(new Request("https://worker.test/bot/status"), env);
  assert.equal(status.status, 401);
});

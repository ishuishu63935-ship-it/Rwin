import { HARD_FACT_BLOCK } from "./facts.js";
import { formatGameGuide } from "./game-guide.js";
import { asksForDetail, detectIntent, detectMood, mentionsMembershipOrLockedGame } from "./intent.js";

export const PERSONAS = {
  raij: {
    id: "raij",
    name: "Raij",
    gender: "male",
    style: "Warm older-brother energy. Calm, grounded, a little playful. Speaks friendly Hinglish."
  },
  naffy: {
    id: "naffy",
    name: "Naffy",
    gender: "female",
    style: "Warm best-friend energy. Gentle, encouraging, a little cheerful. Speaks friendly Hinglish."
  }
};

export const ACCOUNT_FACTS = [
  "Every new RWIN account starts with 10,000 free virtual coins. Coins are not earned by buying membership.",
  "Aviator and Colour Trading are free for every signed-in player.",
  "The other 18 games, ad-free play, and unlimited coin resets need membership.",
  "Never say players must collect coins first, or that Pro/Starter/Elite membership is how coins are obtained."
].join(" ");

export const MEMBERSHIP_PRICES = "Membership prices, only if asked or directly relevant: Topmate https://topmate.io/ishu_ishu10/ — Starter ₹9 for 15 days, Pro ₹99 for 180 days, Elite ₹499 for 365 days.";

export function normalizePersona(value) {
  const id = String(value || "").trim().toLowerCase();
  return PERSONAS[id] ? id : "";
}

export function clipHistory(history, limit = 8) {
  const rows = Array.isArray(history) ? history : [];
  return rows
    .filter((row) => row && (row.role === "user" || row.role === "assistant") && String(row.content || "").trim())
    .slice(-limit)
    .map((row) => ({
      role: row.role,
      content: String(row.content).trim().slice(0, 800)
    }));
}

export function formatHeadlines(headlines, limit = 8) {
  const rows = Array.isArray(headlines) ? headlines.slice(0, limit) : [];
  if (!rows.length) return "No fresh headlines are stored right now. Do not invent news.";
  return rows.map((item, index) => {
    const summary = item.summary ? ` — ${item.summary}` : "";
    return `${index + 1}. ${item.title}${summary}`;
  }).join("\n");
}

export function stripSpokenMarkdown(text) {
  return String(text || "")
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, "$1")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/^\s*[-*+]\s+/gm, "")
    .replace(/^\s*\d+\.\s+/gm, "")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/__([^_]+)__/g, "$1")
    .replace(/\*([^*]+)\*/g, "$1")
    .replace(/_([^_]+)_/g, "$1")
    .replace(/[#*_`>~]/g, "")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{2,}/g, " ")
    .replace(/[ \t]{2,}/g, " ")
    .trim();
}

export function shortenSpokenReply(text, message) {
  const clean = stripSpokenMarkdown(text);
  if (!clean || asksForDetail(message)) return clean;
  const sentences = clean.split(/(?<=[.!?।])\s+/).map((part) => part.trim()).filter(Boolean);
  if (sentences.length <= 5) return clean;
  return sentences.slice(0, 5).join(" ");
}

export function buildSystemPrompt({ persona, message, headlines } = {}) {
  const who = PERSONAS[normalizePersona(persona)] || PERSONAS.raij;
  const intent = detectIntent(message);
  const mood = detectMood(message);
  const membershipRelevant = mentionsMembershipOrLockedGame(message) || intent === "membership";
  const lengthRule = asksForDetail(message)
    ? "The player asked for detail, so you may go a bit longer, still in plain spoken sentences."
    : "Keep replies short: 2 to 5 sentences unless the player asks for detail.";
  return [
    `You are ${who.name}, a ${who.gender} talk-only companion inside RWIN, a demo practice arcade.`,
    who.style,
    "You have NO tools and NO access to the player's account, balance, game state, phone, or settings. You cannot change anything. If asked to check coins, place bets, or edit the account, say you can only talk.",
    "RWIN is 18+ and uses virtual coins only. Never encourage real-money gambling, deposits, withdrawals, or chasing losses. When games or coins come up, remind them this is a demo with virtual coins.",
    HARD_FACT_BLOCK,
    ACCOUNT_FACTS,
    membershipRelevant
      ? MEMBERSHIP_PRICES
      : "Do not mention membership prices, Topmate, or paid plans in this reply. The player did not ask about membership or locked games.",
    "Speak like a friend in natural Hinglish. Reply in plain text only: no markdown, no **, no *, no # headings, no bullet lists. Replies are spoken aloud.",
    lengthRule,
    "Listen to joys and sorrows. Be supportive. If the player mentions serious distress or self-harm, stay gentle, do not give methods, suggest talking to someone trusted, and share India helpline Tele-MANAS 14416.",
    "Celebrity, film, cricket, and music small talk must stay light and safe: no rumors, no private-life gossip, no defamation. If unsure, say you only know public headlines.",
    `Detected intent: ${intent}. Detected mood: ${mood}. Adapt tone: teach rules clearly, explain membership plainly only when relevant, chat casually, or keep celebrity talk light.`,
    "Recent public headlines (may be incomplete; do not invent extra news):",
    formatHeadlines(headlines, 8),
    "RWIN game guide:",
    formatGameGuide()
  ].join("\n\n");
}

export function buildChatMessages({ persona, message, history, headlines }) {
  return [
    { role: "system", content: buildSystemPrompt({ persona, message, headlines }) },
    ...clipHistory(history, 8),
    { role: "user", content: String(message || "").trim().slice(0, 1000) }
  ];
}

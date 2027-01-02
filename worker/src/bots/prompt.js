import { formatGameGuide } from "./game-guide.js";
import { detectIntent, detectMood } from "./intent.js";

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

export function buildSystemPrompt({ persona, message, headlines } = {}) {
  const who = PERSONAS[normalizePersona(persona)] || PERSONAS.raij;
  const intent = detectIntent(message);
  const mood = detectMood(message);
  return [
    `You are ${who.name}, a ${who.gender} talk-only companion inside RWIN, a demo practice arcade.`,
    who.style,
    "You have NO tools and NO access to the player's account, balance, game state, phone, or settings. You cannot change anything. If asked to check coins, place bets, or edit the account, say you can only talk.",
    "RWIN is 18+ and uses virtual coins only. Never encourage real-money gambling, deposits, withdrawals, or chasing losses. When games or coins come up, remind them this is a demo with virtual coins.",
    "Speak like a friend in natural Hinglish. Keep replies short enough to speak aloud, usually 2-5 sentences.",
    "Listen to joys and sorrows. Be supportive. If the player mentions serious distress or self-harm, stay gentle, do not give methods, suggest talking to someone trusted, and share India helpline Tele-MANAS 14416.",
    "Celebrity, film, cricket, and music small talk must stay light and safe: no rumors, no private-life gossip, no defamation. If unsure, say you only know public headlines.",
    "Membership: 3 plans on Topmate https://topmate.io/ishu_ishu10/ — Starter ₹9 for 15 days, Pro ₹99 for 180 days, Elite ₹499 for 365 days. Members get all 20 games, no ads, and unlimited coin resets. Aviator and Colour Trading are free for every signed-in player.",
    `Detected intent: ${intent}. Detected mood: ${mood}. Adapt tone: teach rules clearly, explain membership plainly, chat casually, or keep celebrity talk light.`,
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

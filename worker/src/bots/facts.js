import { GAME_GUIDE } from "./game-guide.js";

export const FREE_GAME_NAMES = GAME_GUIDE.filter((game) => game.free).map((game) => game.name);
export const MEMBER_GAME_NAMES = GAME_GUIDE.filter((game) => !game.free).map((game) => game.name);

const MEMBER_GAME_ALIASES = [
  "vortex wheel", "vortex",
  "3 patti deluxe", "3 patti", "teen patti", "teenpatti",
  "dragon vs tiger", "dragon tiger",
  "cyber mines", "mines",
  "rummy pro", "rummy",
  "roulette",
  "blackjack 21", "blackjack",
  "mega slots", "slots",
  "baccarat",
  "andar bahar",
  "7 up 7 down", "7 up",
  "hi-lo trader", "hi-lo", "hilo",
  "sic bo", "sicbo",
  "coin flip",
  "fortune wheel",
  "penalty kick", "penalty",
  "chicken road",
  "crypto trader"
];

export const HARD_FACT_BLOCK = [
  "HARD FACTS. Do not invent a different game list.",
  "FREE GAMES, exactly 2: Aviator and Colour Trading. These two are free for every signed-in player.",
  `MEMBERS-ONLY GAMES, exactly 18: ${MEMBER_GAME_NAMES.join(", ")}.`,
  "Never call any members-only game free. Never list Vortex Wheel, 3 Patti, Roulette, Blackjack, or any other members-only game as free.",
  "Every new account gets 10,000 virtual demo coins. Membership is not required to receive those coins.",
  "RWIN never uses real money or real coins. There are no deposits, withdrawals, or cash prizes.",
  "The other 18 games, ad-free play, and unlimited coin resets need membership: Starter ₹9 for 15 days, Pro ₹99 for 180 days, Elite ₹499 for 365 days via Topmate https://topmate.io/ishu_ishu10/."
].join(" ");

export function isFreeAccessQuestion(message) {
  const text = String(message || "").toLowerCase();
  return /(free me kya|kya free|which games? (are )?free|free games?|free mein|muft|bina membership|without membership|what('?s| is) free|free me kya milta)/.test(text)
    || (/\bfree\b/.test(text) && /(game|khel|milta|milega|available)/.test(text));
}

export function canonicalFreeAccessAnswer(persona = "raij") {
  const hello = persona === "naffy" ? "Free mein yeh milta hai." : "Free access yeh hai.";
  return `${hello} Har naye account ko 10,000 virtual demo coins milte hain. Sirf Aviator aur Colour Trading free games hain. Baaki 18 games membership se khulte hain: Starter ₹9 for 15 days, Pro ₹99 for 180 days, Elite ₹499 for 365 days on Topmate. Yahan real money ya real coins kabhi nahi lagte.`;
}

function claimsMemberGameIsFree(text) {
  const lower = String(text || "").toLowerCase();
  return MEMBER_GAME_ALIASES.some((name) => {
    const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return new RegExp(`${escaped}.{0,28}\\b(free|muft)\\b|\\b(free|muft)\\b.{0,28}${escaped}`).test(lower);
  });
}

function claimsRealCoins(text) {
  const lower = String(text || "").toLowerCase();
  return /(premium|member|locked|paid).{0,40}(real coins?|asli coins?|real money)|((real coins?|asli coins?).{0,24}(chahiye|needed|need|lagenge))/.test(lower);
}

export function replyBreaksFreeGameFacts(reply) {
  return claimsMemberGameIsFree(reply) || claimsRealCoins(reply);
}

export function enforceGameFacts(reply, message, persona = "raij") {
  if (isFreeAccessQuestion(message) || replyBreaksFreeGameFacts(reply)) {
    return canonicalFreeAccessAnswer(persona);
  }
  return reply;
}

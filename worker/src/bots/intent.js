const DISTRESS = [
  "suicide", "kill myself", "end my life", "self harm", "self-harm", "want to die",
  "mar jana", "mar jaunga", "mar jaungi", "khudkushi", "atmahatya", "jeena nahi"
];

const MEMBERSHIP = [
  "membership", "member", "topmate", "starter", "elite", "plan", "subscribe",
  "vip", "renew", "expiry", "ads off", "coin reset", "₹9", "rs 9", "99", "499"
];

const TEACH = [
  "rule", "rules", "how to", "kaise", "khelna", "sikha", "sikhao", "tip", "tips",
  "payout", "multiplier", "cash out", "cashout", "aviator", "roulette", "blackjack",
  "teen", "patti", "rummy", "mines", "andar", "bahar", "baccarat", "sic", "colour",
  "color", "vortex", "chicken", "penalty", "crypto", "fortune", "slots", "hilow",
  "hi-lo", "7 up", "dragon", "tiger", "coin flip"
];

const CELEB = [
  "celebrity", "film", "movie", "bollywood", "actor", "actress", "cricket", "ipl",
  "match", "song", "music", "singer", "gaana", "hero", "heroine"
];

const LOCKED_GAMES = [
  "roulette", "blackjack", "teen", "patti", "rummy", "mines", "andar", "bahar",
  "baccarat", "sic", "vortex", "chicken", "penalty", "crypto", "fortune", "slots",
  "hilow", "hi-lo", "7 up", "dragon", "tiger", "coin flip", "locked game",
  "lock game", "member game", "18 games"
];

const DETAIL = [
  "detail", "details", "in detail", "step by step", "full rules", "poora",
  "vistaar", "samjha do ache se", "explain fully", "deep dive"
];

function hasAny(text, words) {
  return words.some((word) => text.includes(word));
}

export function detectIntent(message) {
  const text = String(message || "").toLowerCase();
  if (hasAny(text, DISTRESS)) return "distress";
  if (hasAny(text, MEMBERSHIP)) return "membership";
  if (hasAny(text, TEACH)) return "teach";
  if (hasAny(text, CELEB)) return "celebrity";
  return "chat";
}

export function mentionsMembershipOrLockedGame(message) {
  const text = String(message || "").toLowerCase();
  return hasAny(text, MEMBERSHIP) || hasAny(text, LOCKED_GAMES) || /\blocked\b/.test(text);
}

export function asksForDetail(message) {
  const text = String(message || "").toLowerCase();
  return hasAny(text, DETAIL);
}

export function detectMood(message) {
  const text = String(message || "").toLowerCase();
  if (detectIntent(text) === "distress") return "crisis";
  if (/(sad|dukhi|udaas|upset|cry|rona|lonely|akela|tension|stress|breakup|fail)/.test(text)) return "low";
  if (/(happy|khush|maza|win|jeet|excited|party|great|awesome)/.test(text)) return "bright";
  return "neutral";
}

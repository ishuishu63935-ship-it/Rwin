export const TRIAL_DAYS = 7;
export const DAILY_MESSAGE_CAP = 40;
const DAY_MS = 24 * 60 * 60 * 1000;

export function parseTimeMs(value) {
  if (value == null || value === "") return NaN;
  if (typeof value === "number" && Number.isFinite(value)) {
    return value < 1e12 ? value * 1000 : value;
  }
  if (typeof value === "object") {
    if (typeof value.toMillis === "function") return value.toMillis();
    if (value.seconds != null) return Number(value.seconds) * 1000;
    if (value._seconds != null) return Number(value._seconds) * 1000;
    if (value.timestampValue) return parseTimeMs(value.timestampValue);
  }
  const raw = String(value).trim();
  if (!raw || raw === "[object Object]") return NaN;
  if (/^\d+$/.test(raw)) {
    const n = Number(raw);
    return n < 1e12 ? n * 1000 : n;
  }
  return Date.parse(raw);
}

export function pickCreatedAt(userDoc, authCreatedAt) {
  if (Number.isFinite(parseTimeMs(userDoc?.createdAt))) return userDoc.createdAt;
  if (Number.isFinite(parseTimeMs(authCreatedAt))) return authCreatedAt;
  return userDoc?.createdAt || authCreatedAt || null;
}

export function isActiveMember(userDoc, nowMs = Date.now()) {
  if (!userDoc) return false;
  const expiry = parseTimeMs(userDoc.membershipExpiry || userDoc.vipExpiry);
  return Number.isFinite(expiry) && nowMs < expiry;
}

export function trialDaysLeftFromCreated(createdAt, nowMs = Date.now()) {
  const createdMs = parseTimeMs(createdAt);
  if (!Number.isFinite(createdMs)) return 0;
  const daysSince = Math.max(0, Math.floor((nowMs - createdMs) / DAY_MS));
  return Math.max(0, TRIAL_DAYS - daysSince);
}

export function trialState(createdAt, nowMs = Date.now()) {
  const createdMs = parseTimeMs(createdAt);
  const trialDaysLeft = trialDaysLeftFromCreated(createdAt, nowMs);
  if (!Number.isFinite(createdMs)) {
    return { inTrial: false, trialDaysLeft: 0, createdMs: NaN };
  }
  const ends = createdMs + TRIAL_DAYS * DAY_MS;
  return {
    inTrial: nowMs < ends,
    trialDaysLeft,
    createdMs
  };
}

export function evaluateEntitlement({ userDoc, authCreatedAt, nowMs = Date.now() } = {}) {
  const member = isActiveMember(userDoc, nowMs);
  const createdAt = pickCreatedAt(userDoc, authCreatedAt);
  const trial = trialState(createdAt, nowMs);
  const allowed = member || trial.inTrial;
  return {
    allowed,
    member,
    inTrial: trial.inTrial,
    trialDaysLeft: trial.trialDaysLeft,
    reason: allowed ? (member ? "member" : "trial") : "expired",
    createdAt: createdAt || null
  };
}

export function upsellPayload(entitlement) {
  return {
    ok: false,
    error: "Companion chat needs an active membership or a 7-day new-account trial.",
    code: "not_entitled",
    upsell: {
      title: "Unlock Raij & Naffy",
      message: "Chat is free for 7 days after signup. After that, members keep talking with Raij and Naffy.",
      topmate: "https://topmate.io/ishu_ishu10/",
      plans: [
        { name: "Starter", price: "₹9", days: 15 },
        { name: "Pro", price: "₹99", days: 180 },
        { name: "Elite", price: "₹499", days: 365 }
      ],
      perks: ["All 20 games", "No ads", "Unlimited coin resets", "Companion chat"]
    },
    entitlement
  };
}

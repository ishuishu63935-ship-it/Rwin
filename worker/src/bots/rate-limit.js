import { DAILY_MESSAGE_CAP } from "./entitlement.js";

export function istDayStamp(nowMs = Date.now()) {
  const ist = new Date(nowMs + 5.5 * 60 * 60 * 1000);
  return ist.toISOString().slice(0, 10);
}

export function rateLimitKey(uid, nowMs = Date.now()) {
  return `rl:${uid}:${istDayStamp(nowMs)}`;
}

export async function readRateLimit(kv, uid, nowMs = Date.now(), cap = DAILY_MESSAGE_CAP) {
  if (!kv) {
    return { allowed: true, used: 0, remaining: cap, cap, key: rateLimitKey(uid, nowMs) };
  }
  const key = rateLimitKey(uid, nowMs);
  const used = Math.max(0, Number(await kv.get(key)) || 0);
  return {
    allowed: used < cap,
    used,
    remaining: Math.max(0, cap - used),
    cap,
    key
  };
}

export async function consumeRateLimit(kv, uid, nowMs = Date.now(), cap = DAILY_MESSAGE_CAP) {
  const current = await readRateLimit(kv, uid, nowMs, cap);
  if (!current.allowed) return { ...current, consumed: false };
  const next = current.used + 1;
  if (kv) {
    await kv.put(current.key, String(next), { expirationTtl: 60 * 60 * 48 });
  }
  return {
    allowed: true,
    consumed: true,
    used: next,
    remaining: Math.max(0, cap - next),
    cap,
    key: current.key
  };
}

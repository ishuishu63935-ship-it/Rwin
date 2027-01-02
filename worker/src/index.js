import { parsePurchasePayload } from "./payload.js";
import { nextExpiryIso, planFromPurchase } from "./plans.js";
import {
  getGoogleAccessToken,
  requestSecret,
  timingSafeEqual,
  verifyFirebaseIdToken
} from "./crypto.js";
import {
  findUserByEmail,
  getDoc,
  lookupAuthUid,
  patchDoc
} from "./firestore.js";
import { handleBotChat, handleBotStatus, handleBotVoice } from "./bots/handlers.js";
import { refreshNews } from "./bots/news.js";

function corsHeaders(request, env) {
  const origin = request.headers.get("Origin") || "";
  const allowed = String(env.ALLOWED_ORIGINS || "").split(",").map((item) => item.trim()).filter(Boolean);
  const allow = allowed.includes(origin) ? origin : allowed[0] || "*";
  return {
    "Access-Control-Allow-Origin": allow,
    "Access-Control-Allow-Headers": "Authorization, Content-Type, TOPMATE_WEBHOOK_KEY, X-Topmate-Webhook-Key",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Content-Type": "application/json"
  };
}

function json(request, env, status, body) {
  return new Response(JSON.stringify(body), { status, headers: corsHeaders(request, env) });
}

function requireSecret(request, env, url) {
  const expected = env.TOPMATE_WEBHOOK_KEY || "";
  if (!expected) return false;
  return timingSafeEqual(requestSecret(request, url), expected);
}

function serviceAccount(env) {
  if (!env.FIREBASE_SERVICE_ACCOUNT_JSON) throw new Error("FIREBASE_SERVICE_ACCOUNT_JSON is not set");
  return JSON.parse(env.FIREBASE_SERVICE_ACCOUNT_JSON);
}

async function googleToken(env) {
  return getGoogleAccessToken(serviceAccount(env));
}

async function resolveUser(projectId, token, email, emailRaw) {
  const byEmail = await findUserByEmail(projectId, token, email, emailRaw);
  if (byEmail?.id) return byEmail;
  const uid = await lookupAuthUid(projectId, token, email);
  if (!uid) return null;
  const doc = await getDoc(projectId, token, `users/${uid}`);
  return doc || { id: uid, email };
}

async function applyMembership(projectId, token, uid, email, planInfo, source, bookingId) {
  const current = await getDoc(projectId, token, `users/${uid}`);
  const expiry = nextExpiryIso(current?.membershipExpiry, planInfo.days);
  const fields = {
    email: email || current?.email || "",
    membership: true,
    membershipPlan: planInfo.plan,
    membershipExpiry: expiry,
    membershipSource: source,
    lastPurchaseId: bookingId || ""
  };
  if (!current) fields.balance = 10000;
  await patchDoc(projectId, token, `users/${uid}`, fields);
  return expiry;
}

async function handlePurchase(env, purchase, source) {
  if (!purchase.email || !purchase.bookingId) {
    return { status: 400, body: { ok: false, error: "Missing buyer email or booking id" } };
  }

  const projectId = env.FIREBASE_PROJECT_ID;
  const token = await googleToken(env);
  const existing = await getDoc(projectId, token, `purchases/${purchase.bookingId}`);
  if (existing?.applied) {
    return { status: 200, body: { ok: true, duplicate: true } };
  }

  const planInfo = planFromPurchase(purchase);
  const user = await resolveUser(projectId, token, purchase.email, purchase.emailRaw);
  let expiry = null;

  if (user?.id) {
    expiry = await applyMembership(projectId, token, user.id, purchase.email, planInfo, source, purchase.bookingId);
  } else {
    await patchDoc(projectId, token, `pendingMemberships/${purchase.email}`, {
      email: purchase.email,
      plan: planInfo.plan,
      days: planInfo.days,
      bookingId: purchase.bookingId,
      claimed: false,
      createdAt: new Date().toISOString()
    });
  }

  await patchDoc(projectId, token, `purchases/${purchase.bookingId}`, {
    email: purchase.email,
    plan: planInfo.plan,
    days: planInfo.days,
    price: purchase.price || 0,
    serviceTitle: purchase.title || "",
    applied: Boolean(user?.id),
    activatedUid: user?.id || "",
    createdAt: new Date().toISOString()
  });

  return {
    status: 200,
    body: { ok: true, activated: Boolean(user?.id), pending: !user?.id, plan: planInfo.plan, expiry }
  };
}

async function handleClaim(request, env) {
  const header = request.headers.get("Authorization") || "";
  const idToken = header.startsWith("Bearer ") ? header.slice(7) : "";
  if (!idToken) return { status: 401, body: { ok: false, error: "Missing ID token" } };

  const payload = await verifyFirebaseIdToken(idToken, env.FIREBASE_PROJECT_ID);
  const email = String(payload.email || "").trim().toLowerCase();
  const projectId = env.FIREBASE_PROJECT_ID;
  const token = await googleToken(env);
  const pending = await getDoc(projectId, token, `pendingMemberships/${email}`);
  if (!pending || pending.claimed) {
    return { status: 200, body: { ok: true, claimed: false } };
  }

  const planInfo = planFromPurchase({ plan: pending.plan, title: pending.plan });
  if (pending.days) planInfo.days = Number(pending.days) || planInfo.days;
  const expiry = await applyMembership(projectId, token, payload.user_id || payload.sub, email, planInfo, "pending-claim", pending.bookingId || "");
  await patchDoc(projectId, token, `pendingMemberships/${email}`, {
    claimed: true,
    claimedUid: payload.user_id || payload.sub,
    claimedAt: new Date().toISOString()
  });
  if (pending.bookingId) {
    await patchDoc(projectId, token, `purchases/${pending.bookingId}`, {
      applied: true,
      activatedUid: payload.user_id || payload.sub
    });
  }
  return { status: 200, body: { ok: true, claimed: true, plan: planInfo.plan, expiry } };
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method === "OPTIONS") {
      return new Response("", { status: 204, headers: corsHeaders(request, env) });
    }

    try {
      if (request.method === "GET" && url.pathname === "/health") {
        return json(request, env, 200, { ok: true, status: "healthy" });
      }

      if (request.method === "POST" && url.pathname === "/topmate-webhook") {
        if (!requireSecret(request, env, url)) return json(request, env, 401, { ok: false, error: "Invalid webhook key" });
        const payload = parsePurchasePayload(await request.json().catch(() => ({})));
        const result = await handlePurchase(env, payload, "topmate-webhook");
        return json(request, env, result.status, result.body);
      }

      if (request.method === "POST" && url.pathname === "/test") {
        if (!requireSecret(request, env, url)) return json(request, env, 401, { ok: false, error: "Invalid webhook key" });
        const body = await request.json().catch(() => ({}));
        const planInfo = planFromPurchase({ plan: body.plan, title: body.plan, price: body.price });
        const emailRaw = String(body.email || "").trim();
        const result = await handlePurchase(env, {
          email: emailRaw.toLowerCase(),
          emailRaw,
          bookingId: String(body.bookingId || `test-${Date.now()}`),
          title: planInfo.plan,
          price: body.price || 0,
          plan: planInfo.plan
        }, "owner-test");
        return json(request, env, result.status, result.body);
      }

      if (request.method === "POST" && url.pathname === "/claim") {
        const result = await handleClaim(request, env);
        return json(request, env, result.status, result.body);
      }

      const botHelpers = { googleToken };
      if (request.method === "GET" && url.pathname === "/bot/status") {
        const result = await handleBotStatus(request, env, botHelpers);
        return json(request, env, result.status, result.body);
      }
      if (request.method === "POST" && url.pathname === "/bot/chat") {
        const result = await handleBotChat(request, env, botHelpers);
        return json(request, env, result.status, result.body);
      }
      if (request.method === "POST" && url.pathname === "/bot/voice") {
        const result = await handleBotVoice(request, env, botHelpers);
        return json(request, env, result.status, result.body);
      }

      return json(request, env, 404, { ok: false, error: "Not found" });
    } catch (err) {
      return json(request, env, 500, { ok: false, error: err.message || "Worker error" });
    }
  },

  async scheduled(_event, env, ctx) {
    const job = refreshNews(env).catch(() => ({ ok: false }));
    if (ctx && typeof ctx.waitUntil === "function") ctx.waitUntil(job);
    else await job;
  }
};

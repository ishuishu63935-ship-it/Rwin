import { verifyFirebaseIdToken } from "../crypto.js";
import { getDoc, lookupAuthCreatedAt } from "../firestore.js";
import { runChat, transcribeAudio } from "./ai.js";
import { evaluateEntitlement, parseTimeMs, pickCreatedAt, upsellPayload } from "./entitlement.js";
import { enforceGameFacts, isFreeAccessQuestion, canonicalFreeAccessAnswer } from "./facts.js";
import { readStoredNews } from "./news.js";
import { buildChatMessages, normalizePersona, shortenSpokenReply } from "./prompt.js";
import { consumeRateLimit, readRateLimit } from "./rate-limit.js";

const MAX_AUDIO_BYTES = 1_500_000;
const MAX_MESSAGE_CHARS = 1000;

function bearerToken(request) {
  const header = request.headers.get("Authorization") || "";
  return header.startsWith("Bearer ") ? header.slice(7) : "";
}

function decodeBase64(value) {
  const raw = String(value || "").replace(/^data:[^;]+;base64,/, "");
  const bin = atob(raw);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) out[i] = bin.charCodeAt(i);
  return out;
}

async function readVoicePayload(request) {
  const type = String(request.headers.get("Content-Type") || "");
  if (type.includes("application/json")) {
    const body = await request.json().catch(() => ({}));
    return {
      persona: body.persona,
      history: body.history,
      audio: body.audioBase64 ? decodeBase64(body.audioBase64) : new Uint8Array()
    };
  }
  if (type.includes("multipart/form-data")) {
    const form = await request.formData();
    const file = form.get("audio");
    const buf = file && typeof file.arrayBuffer === "function" ? await file.arrayBuffer() : new ArrayBuffer(0);
    let history = [];
    try { history = JSON.parse(String(form.get("history") || "[]")); } catch (_) { history = []; }
    return {
      persona: form.get("persona"),
      history,
      audio: new Uint8Array(buf)
    };
  }
  return {
    persona: request.headers.get("X-Bot-Persona"),
    history: [],
    audio: new Uint8Array(await request.arrayBuffer())
  };
}

export async function resolveBotAccess(request, env, helpers) {
  const idToken = bearerToken(request);
  if (!idToken) return { status: 401, body: { ok: false, error: "Missing ID token" } };

  const payload = await verifyFirebaseIdToken(idToken, env.FIREBASE_PROJECT_ID);
  const uid = payload.user_id || payload.sub;
  if (!uid) return { status: 401, body: { ok: false, error: "Token has no user id" } };

  const projectId = env.FIREBASE_PROJECT_ID;
  const token = await helpers.googleToken(env);
  const userDoc = await getDoc(projectId, token, `users/${uid}`);
  let authCreatedAt = null;
  if (!Number.isFinite(parseTimeMs(userDoc?.createdAt))) {
    authCreatedAt = await lookupAuthCreatedAt(projectId, token, uid);
  }
  const createdAt = pickCreatedAt(userDoc, authCreatedAt);
  const entitlement = evaluateEntitlement({
    userDoc: { ...(userDoc || {}), createdAt },
    authCreatedAt: createdAt
  });
  return { status: 200, uid, userDoc, entitlement };
}

function withTrialFields(body, entitlement) {
  return {
    ...body,
    entitlement,
    trialDaysLeft: entitlement.trialDaysLeft,
    inTrial: entitlement.inTrial
  };
}

async function loadHeadlines(env) {
  const stored = await readStoredNews(env.BOT_NEWS);
  return stored.headlines || [];
}

async function replyWithModel(env, { persona, message, history }) {
  if (isFreeAccessQuestion(message)) {
    return canonicalFreeAccessAnswer(persona);
  }
  const headlines = await loadHeadlines(env);
  const messages = buildChatMessages({ persona, message, history, headlines });
  const result = await runChat(env.AI, messages);
  return enforceGameFacts(shortenSpokenReply(result.text, message), message, persona);
}

export async function handleBotStatus(request, env, helpers) {
  const access = await resolveBotAccess(request, env, helpers);
  if (access.status !== 200) return access;
  const rate = await readRateLimit(env.BOT_NEWS, access.uid);
  return {
    status: 200,
    body: withTrialFields({
      ok: true,
      remainingToday: rate.remaining,
      dailyCap: rate.cap
    }, access.entitlement)
  };
}

export async function handleBotChat(request, env, helpers) {
  const access = await resolveBotAccess(request, env, helpers);
  if (access.status !== 200) return access;
  if (!access.entitlement.allowed) {
    return { status: 403, body: upsellPayload(access.entitlement) };
  }

  const body = await request.json().catch(() => ({}));
  const persona = normalizePersona(body.persona);
  const message = String(body.message || "").trim();
  if (!persona) return { status: 400, body: { ok: false, error: "Pick Raij or Naffy first." } };
  if (!message) return { status: 400, body: { ok: false, error: "Type a message first." } };
  if (message.length > MAX_MESSAGE_CHARS) {
    return { status: 400, body: { ok: false, error: "That message is too long." } };
  }

  const preview = await readRateLimit(env.BOT_NEWS, access.uid);
  if (!preview.allowed) {
    return {
      status: 429,
      body: { ok: false, error: "Daily chat limit reached. Come back tomorrow.", remainingToday: 0, dailyCap: preview.cap }
    };
  }

  const reply = await replyWithModel(env, { persona, message, history: body.history });
  const rate = await consumeRateLimit(env.BOT_NEWS, access.uid);
  return {
    status: 200,
    body: withTrialFields({
      ok: true,
      persona,
      reply,
      remainingToday: rate.remaining,
      dailyCap: rate.cap
    }, access.entitlement)
  };
}

export async function handleBotVoice(request, env, helpers) {
  const access = await resolveBotAccess(request, env, helpers);
  if (access.status !== 200) return access;
  if (!access.entitlement.allowed) {
    return { status: 403, body: upsellPayload(access.entitlement) };
  }

  const payload = await readVoicePayload(request);
  const persona = normalizePersona(payload.persona);
  if (!persona) return { status: 400, body: { ok: false, error: "Pick Raij or Naffy first." } };
  if (!payload.audio?.byteLength) return { status: 400, body: { ok: false, error: "No voice note received." } };
  if (payload.audio.byteLength > MAX_AUDIO_BYTES) {
    return { status: 400, body: { ok: false, error: "Voice note is too long. Keep it under about 20 seconds." } };
  }

  const preview = await readRateLimit(env.BOT_NEWS, access.uid);
  if (!preview.allowed) {
    return {
      status: 429,
      body: { ok: false, error: "Daily chat limit reached. Come back tomorrow.", remainingToday: 0, dailyCap: preview.cap }
    };
  }

  const transcript = await transcribeAudio(env.AI, payload.audio);
  const reply = await replyWithModel(env, {
    persona,
    message: transcript.text,
    history: payload.history
  });
  const rate = await consumeRateLimit(env.BOT_NEWS, access.uid);
  return {
    status: 200,
    body: withTrialFields({
      ok: true,
      persona,
      transcript: transcript.text,
      reply,
      remainingToday: rate.remaining,
      dailyCap: rate.cap
    }, access.entitlement)
  };
}

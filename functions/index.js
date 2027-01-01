const { onRequest, onCall, HttpsError } = require("firebase-functions/v2/https");
const { setGlobalOptions } = require("firebase-functions/v2");
const admin = require("firebase-admin");

admin.initializeApp();
setGlobalOptions({ region: "us-central1", maxInstances: 10 });

const db = admin.firestore();
const DAY_MS = 24 * 60 * 60 * 1000;

const PLAN_CATALOG = [
  {
    plan: "Starter",
    days: 15,
    titles: ["rwin starter vip pass"],
    serviceIds: [2436715],
    prices: [9]
  },
  {
    plan: "Pro",
    days: 180,
    titles: ["rwin pro vip (6 months)"],
    serviceIds: [2436784],
    prices: [99]
  },
  {
    plan: "Elite",
    days: 365,
    titles: ["rwin elite vip (1 year)"],
    serviceIds: [2436785],
    prices: [499]
  }
];

function planFromService(service = {}, price) {
  const title = String(service.title || "").trim().toLowerCase();
  const serviceId = Number(service.id);
  const paid = Number(price);

  const byTitle = PLAN_CATALOG.find((item) => item.titles.includes(title));
  if (byTitle) return { plan: byTitle.plan, days: byTitle.days };

  const byId = PLAN_CATALOG.find((item) => item.serviceIds.includes(serviceId));
  if (byId) return { plan: byId.plan, days: byId.days };

  const byPrice = PLAN_CATALOG.find((item) => item.prices.includes(paid));
  if (byPrice) return { plan: byPrice.plan, days: byPrice.days };

  if (title.includes("elite") || title.includes("1 year")) return { plan: "Elite", days: 365 };
  if (title.includes("pro") || title.includes("6 month")) return { plan: "Pro", days: 180 };
  return { plan: "Starter", days: 15 };
}

function planDays(planName, days) {
  const named = PLAN_CATALOG.find((item) => item.plan.toLowerCase() === String(planName || "").toLowerCase());
  const parsed = Number(days);
  if (Number.isFinite(parsed) && parsed > 0) return parsed;
  return named ? named.days : 15;
}

function expiryMs(value) {
  if (!value) return NaN;
  if (typeof value === "number") return value;
  if (typeof value.toMillis === "function") return value.toMillis();
  return Date.parse(value);
}

function isActiveMember(data) {
  if (!data || data.membership !== true) return false;
  const ms = expiryMs(data.membershipExpiry || data.vipExpiry);
  return Number.isFinite(ms) && Date.now() < ms;
}

async function findUserByEmail(email) {
  const clean = String(email || "").trim().toLowerCase();
  if (!clean) return null;
  try {
    return await admin.auth().getUserByEmail(clean);
  } catch (err) {
    const snap = await db.collection("users").where("email", "==", clean).limit(1).get();
    if (snap.empty) return null;
    return { uid: snap.docs[0].id, email: clean };
  }
}

async function activateUser(uid, email, planInfo, source, purchaseId) {
  const userRef = db.collection("users").doc(uid);
  const snap = await userRef.get();
  const current = snap.exists ? snap.data() || {} : {};
  const now = Date.now();
  const currentExpiry = expiryMs(current.membershipExpiry);
  const base = Number.isFinite(currentExpiry) && currentExpiry > now ? currentExpiry : now;
  const expiry = new Date(base + planInfo.days * DAY_MS).toISOString();

  await userRef.set(
    {
      email: email || current.email || "",
      membership: true,
      membershipPlan: planInfo.plan,
      membershipExpiry: expiry,
      membershipSource: source,
      lastPurchaseId: purchaseId || null,
      updatedAt: admin.firestore.FieldValue.serverTimestamp()
    },
    { merge: true }
  );
  return expiry;
}

exports.topmateWebhook = onRequest({ cors: false }, async (req, res) => {
  if (req.method !== "POST") {
    res.status(405).send("POST only");
    return;
  }

  const expected = process.env.TOPMATE_WEBHOOK_KEY || "";
  const got = req.get("TOPMATE_WEBHOOK_KEY") || req.get("X-Topmate-Webhook-Key") || "";
  if (expected && got !== expected) {
    res.status(401).send("Invalid webhook key");
    return;
  }

  const payload = req.body || {};
  const purchaseId = String(payload.id || "").trim();
  const email = String(payload.consumer_email || "").trim().toLowerCase();
  if (!purchaseId || !email) {
    res.status(400).send("Missing purchase id or consumer email");
    return;
  }

  const purchaseRef = db.collection("purchases").doc(purchaseId);
  const existing = await purchaseRef.get();
  if (existing.exists && existing.data().applied) {
    res.status(200).json({ ok: true, duplicate: true });
    return;
  }

  const planInfo = planFromService(payload.service || {}, payload.price);
  const user = await findUserByEmail(email);

  await purchaseRef.set(
    {
      email,
      plan: planInfo.plan,
      days: planInfo.days,
      price: payload.price || null,
      serviceId: payload.service?.id || null,
      serviceTitle: payload.service?.title || null,
      activatedUid: user ? user.uid : null,
      applied: Boolean(user),
      createdAt: admin.firestore.FieldValue.serverTimestamp()
    },
    { merge: true }
  );

  let expiry = null;
  if (user) {
    expiry = await activateUser(user.uid, email, planInfo, "topmate-webhook", purchaseId);
  }

  res.status(200).json({ ok: true, activated: Boolean(user), expiry });
});

async function requireHttpUser(req) {
  const header = req.get("Authorization") || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";
  if (!token) {
    const err = new Error("Sign in first.");
    err.status = 401;
    throw err;
  }
  return admin.auth().verifyIdToken(token);
}

async function claimForUser(uid, email) {
  const snap = await db.collection("purchases").where("email", "==", email).get();
  if (snap.empty) {
    const err = new Error("No Topmate payment found for this email yet.");
    err.status = 404;
    throw err;
  }

  const pending = snap.docs
    .filter((docSnap) => !docSnap.data().applied)
    .sort((a, b) => {
      const aTime = a.data().createdAt?.toMillis?.() || 0;
      const bTime = b.data().createdAt?.toMillis?.() || 0;
      return aTime - bTime;
    });

  if (!pending.length) {
    const userSnap = await db.collection("users").doc(uid).get();
    if (isActiveMember(userSnap.data() || {})) {
      return { ok: true, plan: userSnap.data().membershipPlan || "Member", alreadyApplied: true };
    }
    const err = new Error("No unused Topmate payment found for this email.");
    err.status = 404;
    throw err;
  }

  let lastPlan = "Starter";
  let expiry = null;
  for (const purchase of pending) {
    const data = purchase.data() || {};
    const planInfo = {
      plan: data.plan || "Starter",
      days: planDays(data.plan, data.days)
    };
    expiry = await activateUser(uid, email, planInfo, "topmate-claim", purchase.id);
    await purchase.ref.set({ activatedUid: uid, applied: true }, { merge: true });
    lastPlan = planInfo.plan;
  }

  return { ok: true, plan: lastPlan, expiry };
}

async function redeemForUser(uid, email, rawCode) {
  const code = String(rawCode || "").trim().toUpperCase();
  if (!code || code.length < 6) {
    const err = new Error("Enter the membership code from your Topmate purchase.");
    err.status = 400;
    throw err;
  }
  const codeRef = db.collection("membershipCodes").doc(code);
  const result = await db.runTransaction(async (tx) => {
    const snap = await tx.get(codeRef);
    if (!snap.exists) {
      const err = new Error("That code is not valid.");
      err.status = 404;
      throw err;
    }
    const data = snap.data() || {};
    if (data.used) {
      const err = new Error("That code was already used.");
      err.status = 409;
      throw err;
    }
    const planInfo = {
      plan: data.plan || "Starter",
      days: planDays(data.plan, data.days)
    };
    tx.set(codeRef, {
      used: true,
      usedBy: uid,
      usedEmail: email,
      usedAt: admin.firestore.FieldValue.serverTimestamp()
    }, { merge: true });
    return planInfo;
  });
  const expiry = await activateUser(uid, email, result, "redeem-code", code);
  return { ok: true, plan: result.plan, expiry };
}

async function resetCoinsForUser(uid) {
  const userRef = db.collection("users").doc(uid);
  const snap = await userRef.get();
  const data = snap.exists ? snap.data() || {} : {};
  if (!isActiveMember(data)) {
    const err = new Error("Coin reset needs an active membership.");
    err.status = 403;
    throw err;
  }
  await userRef.set(
    {
      balance: 10000,
      updatedAt: admin.firestore.FieldValue.serverTimestamp()
    },
    { merge: true }
  );
  return { ok: true, balance: 10000 };
}

exports.claimPaidMembership = onCall(async (request) => {
  if (!request.auth) throw new HttpsError("unauthenticated", "Sign in first.");
  const email = String(request.auth.token.email || "").trim().toLowerCase();
  if (!email) throw new HttpsError("failed-precondition", "Your account has no email.");
  try {
    return await claimForUser(request.auth.uid, email);
  } catch (err) {
    throw new HttpsError("not-found", err.message);
  }
});

exports.redeemMembershipCode = onCall(async (request) => {
  if (!request.auth) throw new HttpsError("unauthenticated", "Sign in first.");
  const email = String(request.auth.token.email || "").trim().toLowerCase();
  try {
    return await redeemForUser(request.auth.uid, email, request.data?.code);
  } catch (err) {
    throw new HttpsError("invalid-argument", err.message);
  }
});

exports.claimPaidMembershipHttp = onRequest({ cors: true }, async (req, res) => {
  if (req.method === "OPTIONS") {
    res.status(204).send("");
    return;
  }
  try {
    const user = await requireHttpUser(req);
    const email = String(user.email || "").trim().toLowerCase();
    const result = await claimForUser(user.uid, email);
    res.status(200).json(result);
  } catch (err) {
    res.status(err.status || 500).json({ ok: false, error: err.message });
  }
});

exports.redeemMembershipCodeHttp = onRequest({ cors: true }, async (req, res) => {
  if (req.method === "OPTIONS") {
    res.status(204).send("");
    return;
  }
  try {
    const user = await requireHttpUser(req);
    const email = String(user.email || "").trim().toLowerCase();
    const result = await redeemForUser(user.uid, email, req.body?.code);
    res.status(200).json(result);
  } catch (err) {
    res.status(err.status || 500).json({ ok: false, error: err.message });
  }
});

exports.resetMemberCoinsHttp = onRequest({ cors: true }, async (req, res) => {
  if (req.method === "OPTIONS") {
    res.status(204).send("");
    return;
  }
  try {
    const user = await requireHttpUser(req);
    const result = await resetCoinsForUser(user.uid);
    res.status(200).json(result);
  } catch (err) {
    res.status(err.status || 500).json({ ok: false, error: err.message });
  }
});

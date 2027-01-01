const { onRequest, onCall, HttpsError } = require("firebase-functions/v2/https");
const { setGlobalOptions } = require("firebase-functions/v2");
const admin = require("firebase-admin");

admin.initializeApp();
setGlobalOptions({ region: "us-central1", maxInstances: 10 });

const db = admin.firestore();

function planFromService(service = {}) {
  const title = String(service.title || "").toLowerCase();
  if (title.includes("elite") || title.includes("1 year") || title.includes("499")) {
    return { plan: "Elite", days: 365 };
  }
  if (title.includes("pro") || title.includes("6 month") || title.includes("99")) {
    return { plan: "Pro", days: 180 };
  }
  return { plan: "Starter", days: 30 };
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
  const expiry = new Date(Date.now() + planInfo.days * 24 * 60 * 60 * 1000).toISOString();
  await db.collection("users").doc(uid).set(
    {
      email: email || "",
      membership: true,
      membershipPlan: planInfo.plan,
      membershipExpiry: expiry,
      membershipSource: source,
      lastPurchaseId: purchaseId || null,
      updatedAt: admin.firestore.FieldValue.serverTimestamp()
    },
    { merge: true }
  );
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
  if (existing.exists && existing.data().activatedUid) {
    res.status(200).json({ ok: true, duplicate: true });
    return;
  }

  const planInfo = planFromService(payload.service || {});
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
      createdAt: admin.firestore.FieldValue.serverTimestamp()
    },
    { merge: true }
  );

  if (user) {
    await activateUser(user.uid, email, planInfo, "topmate-webhook", purchaseId);
  }

  res.status(200).json({ ok: true, activated: Boolean(user) });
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
  const snap = await db.collection("purchases").where("email", "==", email).limit(10).get();
  if (snap.empty) {
    const err = new Error("No Topmate payment found for this email yet.");
    err.status = 404;
    throw err;
  }
  const purchase = snap.docs[0];
  const data = purchase.data() || {};
  const planInfo = { plan: data.plan || "Starter", days: Number(data.days) || 30 };
  await activateUser(uid, email, planInfo, "topmate-claim", purchase.id);
  await purchase.ref.set({ activatedUid: uid }, { merge: true });
  return { ok: true, plan: planInfo.plan };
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
    const planInfo = { plan: data.plan || "Member", days: Number(data.days) || 30 };
    tx.set(codeRef, {
      used: true,
      usedBy: uid,
      usedEmail: email,
      usedAt: admin.firestore.FieldValue.serverTimestamp()
    }, { merge: true });
    return planInfo;
  });
  await activateUser(uid, email, result, "redeem-code", code);
  return { ok: true, plan: result.plan };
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

import test from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync } from "node:crypto";
import { parsePurchasePayload } from "../src/payload.js";
import { nextExpiryIso, planFromPurchase } from "../src/plans.js";
import { signServiceAccountJwt, timingSafeEqual } from "../src/crypto.js";
import worker from "../src/index.js";

test("maps exact Topmate titles", () => {
  assert.deepEqual(planFromPurchase({ title: "RWIN Starter VIP Pass" }), { plan: "Starter", days: 15 });
  assert.deepEqual(planFromPurchase({ title: "RWIN Pro VIP (6 Months)" }), { plan: "Pro", days: 180 });
  assert.deepEqual(planFromPurchase({ title: "RWIN Elite VIP (1 Year)" }), { plan: "Elite", days: 365 });
});

test("falls back to price", () => {
  assert.equal(planFromPurchase({ price: 9 }).days, 15);
  assert.equal(planFromPurchase({ price: 99 }).plan, "Pro");
  assert.equal(planFromPurchase({ price: 499 }).plan, "Elite");
});

test("parses buyer email from several payload shapes", () => {
  assert.equal(parsePurchasePayload({ consumer_email: "A@B.C", id: "bk1" }).email, "a@b.c");
  assert.equal(parsePurchasePayload({ buyerEmail: "x@y.z", booking_id: "bk2" }).bookingId, "bk2");
  assert.equal(parsePurchasePayload({ answers_json: [{ question: "Email", answer: "p@q.r" }], id: "bk3" }).email, "p@q.r");
});

test("extends from current expiry when still active", () => {
  const now = Date.parse("2027-01-01T00:00:00.000Z");
  const current = "2027-01-10T00:00:00.000Z";
  assert.equal(nextExpiryIso(current, 15, now), "2027-01-25T00:00:00.000Z");
  assert.equal(nextExpiryIso("2026-12-01T00:00:00.000Z", 15, now), "2027-01-16T00:00:00.000Z");
});

test("maps Topmate service ids", () => {
  assert.equal(planFromPurchase({ serviceId: 2436715 }).days, 15);
  assert.equal(planFromPurchase({ serviceId: "2436784" }).plan, "Pro");
  assert.equal(planFromPurchase({ serviceId: 2436785 }).plan, "Elite");
});

test("compares secrets in constant time", () => {
  assert.equal(timingSafeEqual("abc", "abc"), true);
  assert.equal(timingSafeEqual("abc", "abd"), false);
  assert.equal(timingSafeEqual("abc", "ab"), false);
});

function testEnv() {
  const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  return {
    TOPMATE_WEBHOOK_KEY: "secret-key",
    FIREBASE_PROJECT_ID: "rwin-e6021",
    ALLOWED_ORIGINS: "https://rwin.space",
    FIREBASE_SERVICE_ACCOUNT_JSON: JSON.stringify({
      client_email: "worker@rwin-e6021.iam.gserviceaccount.com",
      private_key: privateKey.export({ type: "pkcs8", format: "pem" })
    })
  };
}

test("signs a service-account JWT", async () => {
  const env = testEnv();
  const jwt = await signServiceAccountJwt(JSON.parse(env.FIREBASE_SERVICE_ACCOUNT_JSON));
  assert.equal(jwt.split(".").length, 3);
});

test("health and auth gates", async () => {
  const env = testEnv();
  const health = await worker.fetch(new Request("https://worker.test/health"), env);
  assert.equal(health.status, 200);
  assert.deepEqual(await health.json(), { ok: true, status: "healthy" });

  const denied = await worker.fetch(new Request("https://worker.test/topmate-webhook", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id: "bk1", consumer_email: "a@b.c" })
  }), env);
  assert.equal(denied.status, 401);

  const claim = await worker.fetch(new Request("https://worker.test/claim", { method: "POST" }), env);
  assert.equal(claim.status, 401);
});

test("webhook stores a pending membership when the buyer has no account yet", async () => {
  const env = testEnv();
  const writes = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, options = {}) => {
    const href = String(url);
    if (href.includes("oauth2.googleapis.com/token")) {
      return Response.json({ access_token: "tok", expires_in: 3600 });
    }
    if (href.includes("/documents/purchases/") && (!options.method || options.method === "GET")) {
      return new Response("{}", { status: 404 });
    }
    if (href.includes(":runQuery")) return Response.json([]);
    if (href.includes("accounts:lookup")) return Response.json({});
    if (options.method === "PATCH") {
      writes.push(href);
      return Response.json({ name: href, fields: {} });
    }
    return new Response("{}", { status: 404 });
  };

  try {
    const res = await worker.fetch(new Request("https://worker.test/topmate-webhook?key=secret-key", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        id: "bk-pending",
        consumer_email: "NewBuyer@Example.com",
        service: { title: "RWIN Pro VIP (6 Months)", id: 2436784 },
        price: 99
      })
    }), env);
    const body = await res.json();
    assert.equal(res.status, 200);
    assert.equal(body.ok, true);
    assert.equal(body.pending, true);
    assert.equal(body.plan, "Pro");
    assert.equal(writes.some((href) => href.includes("pendingMemberships")), true);
    assert.equal(writes.some((href) => href.includes("purchases")), true);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("webhook activates an existing user and ignores a duplicate booking", async () => {
  const env = testEnv();
  let purchaseReads = 0;
  const userWrites = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, options = {}) => {
    const href = String(url);
    if (href.includes("oauth2.googleapis.com/token")) {
      return Response.json({ access_token: "tok", expires_in: 3600 });
    }
    if (href.includes("/documents/purchases/bk-live") && (!options.method || options.method === "GET")) {
      purchaseReads += 1;
      if (purchaseReads > 1) {
        return Response.json({
          name: "projects/rwin-e6021/databases/(default)/documents/purchases/bk-live",
          fields: { applied: { booleanValue: true } }
        });
      }
      return new Response("{}", { status: 404 });
    }
    if (href.includes(":runQuery")) {
      return Response.json([{
        document: {
          name: "projects/rwin-e6021/databases/(default)/documents/users/uid-1",
          fields: {
            email: { stringValue: "buyer@example.com" },
            membership: { booleanValue: false }
          }
        }
      }]);
    }
    if (href.includes("/documents/users/uid-1") && (!options.method || options.method === "GET")) {
      return Response.json({
        name: "projects/rwin-e6021/databases/(default)/documents/users/uid-1",
        fields: {
          email: { stringValue: "buyer@example.com" },
          membershipExpiry: { timestampValue: "2027-01-10T00:00:00.000Z" }
        }
      });
    }
    if (options.method === "PATCH") {
      userWrites.push({ href, body: JSON.parse(options.body) });
      return Response.json({ name: href, fields: {} });
    }
    return new Response("{}", { status: 404 });
  };

  try {
    const first = await worker.fetch(new Request("https://worker.test/topmate-webhook", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Topmate-Webhook-Key": "secret-key"
      },
      body: JSON.stringify({
        id: "bk-live",
        consumer_email: "buyer@example.com",
        service: { title: "RWIN Starter VIP Pass" },
        price: 9
      })
    }), env);
    const firstBody = await first.json();
    assert.equal(first.status, 200);
    assert.equal(firstBody.activated, true);
    assert.equal(firstBody.plan, "Starter");
    const membershipWrite = userWrites.find((row) => row.href.includes("/users/uid-1"));
    assert.equal(membershipWrite.body.fields.membership.booleanValue, true);
    assert.equal(membershipWrite.body.fields.membershipPlan.stringValue, "Starter");

    const second = await worker.fetch(new Request("https://worker.test/topmate-webhook", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        TOPMATE_WEBHOOK_KEY: "secret-key"
      },
      body: JSON.stringify({
        id: "bk-live",
        consumer_email: "buyer@example.com",
        service: { title: "RWIN Starter VIP Pass" }
      })
    }), env);
    assert.deepEqual(await second.json(), { ok: true, duplicate: true });
  } finally {
    globalThis.fetch = originalFetch;
  }
});

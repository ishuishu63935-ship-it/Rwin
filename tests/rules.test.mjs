import { readFileSync } from "node:fs";
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment
} from "@firebase/rules-unit-testing";
import {
  doc,
  setDoc,
  updateDoc,
  getDoc,
  Timestamp,
  runTransaction
} from "firebase/firestore";

const PROJECT_ID = "rwin-rules-test";
const rules = readFileSync(new URL("../firestore.rules", import.meta.url), "utf8");

const testEnv = await initializeTestEnvironment({
  projectId: PROJECT_ID,
  firestore: { rules, host: "127.0.0.1", port: 8085 }
});

function userDoc(uid, extra = {}) {
  return {
    uid,
    email: `${uid}@example.com`,
    balance: 5000,
    membership: false,
    membershipPlan: "Free",
    membershipExpiry: null,
    ...extra
  };
}

async function seed() {
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, "users/member"), userDoc("member", {
      membership: true,
      membershipPlan: "Starter",
      membershipExpiry: Timestamp.fromMillis(Date.now() + 86400000)
    }));
    await setDoc(doc(db, "users/expired"), userDoc("expired", {
      membership: true,
      membershipPlan: "Starter",
      membershipExpiry: Timestamp.fromMillis(Date.now() - 86400000)
    }));
    await setDoc(doc(db, "users/free"), userDoc("free"));
    await setDoc(doc(db, "users/adminuser"), userDoc("adminuser"));
    await setDoc(doc(db, "admins/adminuser"), { role: "owner" });
    await setDoc(doc(db, "membershipCodes/RWIN-TESTCODE01"), {
      plan: "Starter",
      days: 15,
      used: false,
      usedBy: null,
      usedAt: null
    });
    await setDoc(doc(db, "membershipCodes/RWIN-USEDCODE01"), {
      plan: "Pro",
      days: 180,
      used: true,
      usedBy: "someone",
      usedAt: Timestamp.now()
    });
  });
}

function authed(uid) {
  return testEnv.authenticatedContext(uid, { email: `${uid}@example.com` }).firestore();
}

async function redeem(uid, code, expiryOverride) {
  const db = authed(uid);
  await runTransaction(db, async (tx) => {
    const codeRef = doc(db, "membershipCodes", code);
    const userRef = doc(db, "users", uid);
    const codeSnap = await tx.get(codeRef);
    const userSnap = await tx.get(userRef);
    const days = codeSnap.data().days;
    const current = userSnap.data().membershipExpiry;
    const currentMs = current?.toMillis?.() || 0;
    const base = currentMs > Date.now() ? currentMs : Date.now();
    const expiry = expiryOverride || Timestamp.fromMillis(base + days * 86400000);
    tx.update(codeRef, { used: true, usedBy: uid, usedAt: Timestamp.now() });
    tx.update(userRef, {
      membership: true,
      membershipPlan: codeSnap.data().plan,
      membershipExpiry: expiry,
      lastRedeemCode: code
    });
  });
}

const results = [];
async function check(name, fn) {
  try {
    await fn();
    results.push({ name, ok: true });
    console.log("PASS", name);
  } catch (err) {
    results.push({ name, ok: false, error: err.message });
    console.error("FAIL", name, err.message);
  }
}

await seed();

await check("active member can reset to 10000", async () => {
  await assertSucceeds(updateDoc(doc(authed("member"), "users/member"), { balance: 10000 }));
});

await check("expired member cannot reset to 10000", async () => {
  await assertFails(updateDoc(doc(authed("expired"), "users/expired"), { balance: 10000 }));
});

await check("free user cannot reset to 10000", async () => {
  await assertFails(updateDoc(doc(authed("free"), "users/free"), { balance: 10000 }));
});

await check("redeem success", async () => {
  await assertSucceeds(redeem("free", "RWIN-TESTCODE01"));
  const snap = await getDoc(doc(authed("free"), "users/free"));
  if (snap.data().membership !== true) throw new Error("membership not set");
});

await check("redeem reuse blocked", async () => {
  await assertFails(redeem("member", "RWIN-TESTCODE01"));
});

await check("redeem forged expiry blocked", async () => {
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), "membershipCodes/RWIN-FORGECODE1"), {
      plan: "Elite",
      days: 365,
      used: false
    });
    await setDoc(doc(ctx.firestore(), "users/forger"), userDoc("forger"));
  });
  const forged = Timestamp.fromMillis(Date.now() + 9999 * 86400000);
  await assertFails(redeem("forger", "RWIN-FORGECODE1", forged));
});

await check("user cannot set own membership directly", async () => {
  await assertFails(updateDoc(doc(authed("expired"), "users/expired"), {
    membership: true,
    membershipPlan: "Elite",
    membershipExpiry: Timestamp.fromMillis(Date.now() + 86400000)
  }));
});

await check("admin can activate", async () => {
  await assertSucceeds(updateDoc(doc(authed("adminuser"), "users/expired"), {
    membership: true,
    membershipPlan: "Pro",
    membershipExpiry: Timestamp.fromMillis(Date.now() + 180 * 86400000)
  }));
});

await check("user can save bounded xp with balance", async () => {
  await assertSucceeds(updateDoc(doc(authed("member"), "users/member"), {
    balance: 4900,
    xp: 20,
    level: 1,
    roundsPlayed: 2
  }));
});

await check("user cannot jump xp too far", async () => {
  await assertFails(updateDoc(doc(authed("member"), "users/member"), {
    xp: 5000
  }));
});

await check("daily bonus claim succeeds once", async () => {
  const snap = await getDoc(doc(authed("member"), "users/member"));
  const next = Number(snap.data().balance) + 500;
  await assertSucceeds(updateDoc(doc(authed("member"), "users/member"), {
    balance: next,
    lastBonusDate: "2027-01-02",
    streak: 1,
    achievements: ["daily_claim"]
  }));
});

await check("daily bonus reclaim same date blocked", async () => {
  const snap = await getDoc(doc(authed("member"), "users/member"));
  await assertFails(updateDoc(doc(authed("member"), "users/member"), {
    balance: Number(snap.data().balance) + 600,
    lastBonusDate: "2027-01-01",
    streak: 2
  }));
});

await check("owner can write own leaderboard row", async () => {
  await assertSucceeds(setDoc(doc(authed("member"), "leaderboard/member"), {
    displayName: "me***@example.com",
    level: 1,
    xp: 20,
    weeklyXp: 20,
    weekId: "2027-W01"
  }));
});

await check("user cannot write someone else's leaderboard row", async () => {
  await assertFails(setDoc(doc(authed("free"), "leaderboard/member"), {
    displayName: "nope",
    level: 1,
    xp: 10,
    weeklyXp: 10,
    weekId: "2027-W01"
  }));
});

await check("non-admin cannot activate", async () => {
  await assertFails(updateDoc(doc(authed("member"), "users/free"), {
    membership: true,
    membershipPlan: "Pro",
    membershipExpiry: Timestamp.fromMillis(Date.now() + 180 * 86400000)
  }));
});

await testEnv.cleanup();
if (results.some((row) => !row.ok)) process.exit(1);

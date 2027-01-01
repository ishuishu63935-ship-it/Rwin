import {
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signOut
} from "https://www.gstatic.com/firebasejs/10.12.5/firebase-auth.js";
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  setDoc,
  Timestamp,
  updateDoc,
  where
} from "https://www.gstatic.com/firebasejs/10.12.5/firebase-firestore.js";
import { auth, db } from "./firebase-app.js";

const PLANS = {
  Starter: 15,
  Pro: 180,
  Elite: 365
};

const statusEl = document.getElementById("adminStatus");
const appEl = document.getElementById("adminApp");
const loginEl = document.getElementById("adminLogin");

function setStatus(msg, kind) {
  if (!statusEl) return;
  statusEl.textContent = msg;
  statusEl.className = `status ${kind || ""}`;
}

function randomCode() {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return "RWIN-" + [...bytes].map((b) => alphabet[b % alphabet.length]).join("");
}

function expiryMs(value) {
  if (!value) return NaN;
  if (typeof value.toMillis === "function") return value.toMillis();
  if (typeof value === "number") return value;
  return Date.parse(value);
}

async function requireAdmin(user) {
  const snap = await getDoc(doc(db, "admins", user.uid));
  return snap.exists();
}

async function generateCodes() {
  const plan = document.getElementById("codePlan").value;
  const count = Math.max(1, Math.min(50, Number(document.getElementById("codeCount").value) || 1));
  const days = PLANS[plan];
  const codes = [];
  for (let i = 0; i < count; i += 1) {
    const code = randomCode();
    await setDoc(doc(db, "membershipCodes", code), {
      plan,
      days,
      used: false,
      usedBy: null,
      usedAt: null,
      createdAt: Timestamp.now()
    });
    codes.push(code);
  }
  const box = document.getElementById("generatedCodes");
  box.value = codes.join("\n");
  setStatus(`Created ${codes.length} ${plan} code(s).`, "ok");
}

async function activateByEmail() {
  const email = document.getElementById("memberEmail").value.trim().toLowerCase();
  const plan = document.getElementById("memberPlan").value;
  if (!email) {
    setStatus("Enter the player's RWIN email.", "error");
    return;
  }
  const snap = await getDocs(query(collection(db, "users"), where("email", "==", email), limit(1)));
  if (snap.empty) {
    setStatus("No user found with that email.", "error");
    return;
  }
  const userDoc = snap.docs[0];
  const data = userDoc.data() || {};
  const days = PLANS[plan];
  const current = expiryMs(data.membershipExpiry);
  const base = Number.isFinite(current) && current > Date.now() ? current : Date.now();
  await updateDoc(doc(db, "users", userDoc.id), {
    membership: true,
    membershipPlan: plan,
    membershipExpiry: Timestamp.fromMillis(base + days * 24 * 60 * 60 * 1000)
  });
  setStatus(`Activated ${plan} for ${email}.`, "ok");
  await listMembers();
}

async function listMembers() {
  const list = document.getElementById("memberList");
  const snap = await getDocs(query(collection(db, "users"), orderBy("membershipExpiry", "desc"), limit(30)));
  const rows = snap.docs
    .map((item) => ({ id: item.id, ...item.data() }))
    .filter((row) => row.membership === true);
  list.innerHTML = rows.length
    ? rows.map((row) => {
        const exp = expiryMs(row.membershipExpiry);
        const label = Number.isFinite(exp) ? new Date(exp).toLocaleString() : "No expiry";
        return `<li class="history-item"><span>${row.email || row.id}<br><small>${row.membershipPlan || "Member"}</small></span><span>${label}</span></li>`;
      }).join("")
    : `<li class="history-item"><span>No members yet.</span><span></span></li>`;
}

async function bootAdmin(user) {
  const ok = await requireAdmin(user);
  if (!ok) {
    loginEl.hidden = false;
    appEl.hidden = true;
    setStatus("This account is not an admin. Create admins/{uid} in Firestore.", "error");
    return;
  }
  loginEl.hidden = true;
  appEl.hidden = false;
  document.getElementById("adminEmail").textContent = user.email || user.uid;
  await listMembers();
}

document.getElementById("adminLoginBtn")?.addEventListener("click", async () => {
  const email = document.getElementById("email").value.trim();
  const password = document.getElementById("password").value;
  try {
    await signInWithEmailAndPassword(auth, email, password);
  } catch (err) {
    setStatus(err.message, "error");
  }
});

document.getElementById("generateBtn")?.addEventListener("click", () => generateCodes().catch((err) => setStatus(err.message, "error")));
document.getElementById("activateBtn")?.addEventListener("click", () => activateByEmail().catch((err) => setStatus(err.message, "error")));
document.getElementById("copyCodesBtn")?.addEventListener("click", async () => {
  const box = document.getElementById("generatedCodes");
  await navigator.clipboard.writeText(box.value || "");
  setStatus("Codes copied.", "ok");
});
document.getElementById("adminLogoutBtn")?.addEventListener("click", () => signOut(auth));

onAuthStateChanged(auth, (user) => {
  if (!user) {
    loginEl.hidden = false;
    appEl.hidden = true;
    return;
  }
  bootAdmin(user).catch((err) => setStatus(err.message, "error"));
});

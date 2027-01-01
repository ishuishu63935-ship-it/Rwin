import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signOut
} from "https://www.gstatic.com/firebasejs/10.12.5/firebase-auth.js";
import {
  doc,
  getDoc,
  onSnapshot,
  serverTimestamp,
  setDoc,
  updateDoc
} from "https://www.gstatic.com/firebasejs/10.12.5/firebase-firestore.js";
import { auth, db } from "./firebase-app.js";
import { maybeLoadAds } from "./ads.js";

const cfg = window.RWIN_CONFIG;
const STARTING = Number(cfg?.startingCoins || 10000);

export function rootPrefix() {
  return location.pathname.includes("/play/") || location.pathname.includes("/games/") ? "../" : "";
}

export function pageUrl(path) {
  return rootPrefix() + path;
}

export function formatCoins(value) {
  return `${Math.max(0, Math.floor(Number(value) || 0)).toLocaleString("en-IN")} coins`;
}

export function expiryMs(value) {
  if (!value) return NaN;
  if (typeof value === "number") return value;
  if (typeof value.toMillis === "function") return value.toMillis();
  return Date.parse(value);
}

export function isMember(data) {
  if (!data) return false;
  const flag = data.membership === true || data.membership === "ACTIVE" || data.isVIP === true;
  if (!flag) return false;
  const ms = expiryMs(data.membershipExpiry || data.vipExpiry);
  return Number.isFinite(ms) && Date.now() < ms;
}

export function formatExpiry(data) {
  if (!isMember(data)) return "No active membership";
  const ms = expiryMs(data.membershipExpiry || data.vipExpiry);
  return new Date(ms).toLocaleString();
}

export function isFreeGame(gameId) {
  return (cfg.freeGameIds || []).includes(gameId);
}

export function gameByFile(fileName) {
  return (cfg.games || []).find((g) => g.file.endsWith(fileName));
}

function cacheUser(data) {
  const snapshot = {
    email: data.email || "",
    balance: Math.max(0, Math.floor(Number(data.balance) || 0)),
    membership: isMember(data),
    membershipPlan: data.membershipPlan || (isMember(data) ? "Member" : "Free"),
    membershipExpiry: data.membershipExpiry || data.vipExpiry || null
  };
  localStorage.setItem("rwin_balance", String(snapshot.balance));
  localStorage.setItem("rwin_coins", String(snapshot.balance));
  localStorage.setItem("rwinGame", JSON.stringify(snapshot));
  localStorage.setItem("rwin_user_email", snapshot.email);
  return snapshot;
}

export async function ensureUserDoc(user) {
  const ref = doc(db, "users", user.uid);
  const snap = await getDoc(ref);
  if (snap.exists()) {
    const data = snap.data() || {};
    if (typeof data.balance !== "number") {
      await updateDoc(ref, {
        balance: STARTING,
        updatedAt: serverTimestamp()
      });
      return { ...data, balance: STARTING, email: data.email || user.email };
    }
    return { ...data, email: data.email || user.email };
  }

  const fresh = {
    uid: user.uid,
    email: user.email || "",
    balance: STARTING,
    membership: false,
    membershipPlan: "Free",
    membershipExpiry: null,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  };
  await setDoc(ref, fresh);
  return fresh;
}

export async function saveBalance(balance) {
  const user = auth.currentUser;
  if (!user) return;
  const clean = Math.max(0, Math.floor(Number(balance) || 0));
  localStorage.setItem("rwin_balance", String(clean));
  localStorage.setItem("rwin_coins", String(clean));
  await updateDoc(doc(db, "users", user.uid), {
    balance: clean,
    updatedAt: serverTimestamp()
  });
}

export async function resetCoins() {
  const user = auth.currentUser;
  if (!user) {
    location.href = pageUrl("index.html");
    return false;
  }
  const data = await ensureUserDoc(user);
  if (!isMember(data)) {
    showToast("Coin reset is a membership perk. Get membership to restore 10,000 coins.");
    return false;
  }
  try {
    await callMemberApi(cfg.functions.resetUrl, {});
  } catch (err) {
    showToast(err.message || "Coin reset needs an active membership.");
    return false;
  }
  await saveBalance(STARTING);
  showToast("Balance restored to 10,000 virtual coins.");
  return true;
}

export function showToast(message) {
  let el = document.getElementById("rwin-toast");
  if (!el) {
    el = document.createElement("div");
    el.id = "rwin-toast";
    el.style.cssText = "position:fixed;left:50%;bottom:86px;transform:translateX(-50%);z-index:100000;background:#161322;border:1px solid rgba(232,200,114,.35);color:#f6f1e7;padding:10px 14px;border-radius:12px;font-size:13px;font-weight:700;max-width:90%;";
    document.body.appendChild(el);
  }
  el.textContent = message;
  el.style.display = "block";
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => { el.style.display = "none"; }, 2600);
}

export function waitForAuth() {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (user) => {
      if (settled) return;
      settled = true;
      resolve(user || null);
    };
    const timer = setTimeout(() => finish(auth.currentUser), 8000);
    const unsub = onAuthStateChanged(auth, (user) => {
      clearTimeout(timer);
      unsub();
      finish(user);
    });
  });
}

export async function requireUser() {
  const user = await waitForAuth();
  if (!user) {
    const nextPath = location.pathname.includes("/play/")
      ? `play/${location.pathname.split("/").pop()}`
      : location.pathname.split("/").pop();
    const next = encodeURIComponent(nextPath + location.search);
    location.href = pageUrl(`index.html?next=${next}`);
    return null;
  }
  return user;
}

export async function logout() {
  await signOut(auth);
  localStorage.removeItem("rwin_balance");
  localStorage.removeItem("rwin_coins");
  localStorage.removeItem("rwinGame");
  localStorage.removeItem("rwin_user_email");
  localStorage.removeItem("rwin_plan");
  localStorage.removeItem("rwin_is_vip");
  location.href = pageUrl("index.html");
}

async function callMemberApi(url, body) {
  const user = auth.currentUser;
  if (!user) throw new Error("Sign in first.");
  const token = await user.getIdToken();
  const res = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`
    },
    body: JSON.stringify(body || {})
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.ok === false) {
    throw new Error(data.error || "Membership could not be activated yet.");
  }
  return data;
}

async function pollMembership(uid, tries = 12) {
  for (let i = 0; i < tries; i += 1) {
    const snap = await getDoc(doc(db, "users", uid));
    if (snap.exists() && isMember(snap.data())) return snap.data();
    await new Promise((resolve) => setTimeout(resolve, 2500));
  }
  return null;
}

export function footerHtml() {
  const p = rootPrefix();
  return `
    <footer class="site-footer">
      <nav>
        <a href="${p}game.html">Lobby</a>
        <a href="${p}membership.html">Membership</a>
        <a href="${p}terms.html">Terms</a>
        <a href="${p}privacy.html">Privacy</a>
        <a href="${p}refund.html">Refunds</a>
        <a href="${p}contact.html">Contact</a>
      </nav>
      <div>${cfg.demoNotice}. No deposits, withdrawals, or cash prizes.</div>
      <div>${cfg.ageNotice}</div>
    </footer>
  `;
}

export function bottomNav(active) {
  const p = rootPrefix();
  const item = (href, icon, label, key) =>
    `<a href="${p}${href}" class="${active === key ? "active" : ""}"><span>${icon}</span><span>${label}</span></a>`;
  return `
    <nav class="bottom-nav">
      ${item("game.html", "🏠", "Lobby", "lobby")}
      ${item("membership.html", "👑", "Member", "member")}
      ${item("wallet.html", "🪙", "Coins", "wallet")}
      ${item("profile.html", "👤", "Profile", "profile")}
    </nav>
  `;
}

function setStatus(el, msg, kind) {
  if (!el) return;
  el.textContent = msg;
  el.className = `status ${kind || ""}`;
}

function friendlyAuthError(err) {
  const code = err?.code || "";
  if (code.includes("email-already-in-use")) return "That email already has an account. Tap Login.";
  if (code.includes("invalid-credential") || code.includes("wrong-password") || code.includes("user-not-found")) {
    return "Email or password is incorrect.";
  }
  if (code.includes("invalid-email")) return "Enter a valid email address.";
  if (code.includes("weak-password")) return "Use a password with at least 6 characters.";
  if (code.includes("too-many-requests")) return "Too many attempts. Wait a minute and try again.";
  return err?.message || "Authentication failed.";
}

async function handleAuthPage() {
  maybeLoadAds().catch(() => {});
  const user = await waitForAuth();
  if (user) {
    const next = new URLSearchParams(location.search).get("next");
    location.href = next && !next.includes("://") ? next : "game.html";
    return;
  }

  const emailEl = document.getElementById("email");
  const passEl = document.getElementById("password");
  const statusEl = document.getElementById("loginStatus");
  const loginBtn = document.getElementById("loginBtn");
  const signupBtn = document.getElementById("signupBtn");

  async function run(mode) {
    const email = (emailEl?.value || "").trim();
    const password = passEl?.value || "";
    if (!email || password.length < 6) {
      setStatus(statusEl, "Enter a valid email and a password of at least 6 characters.", "error");
      return;
    }
    loginBtn && (loginBtn.disabled = true);
    signupBtn && (signupBtn.disabled = true);
    setStatus(statusEl, mode === "signup" ? "Creating account..." : "Signing in...");
    try {
      const cred = mode === "signup"
        ? await createUserWithEmailAndPassword(auth, email, password)
        : await signInWithEmailAndPassword(auth, email, password);
      const data = await ensureUserDoc(cred.user);
      cacheUser(data);
      setStatus(statusEl, "Welcome to RWIN.", "ok");
      const next = new URLSearchParams(location.search).get("next");
      location.href = next && !next.includes("://") ? next : "game.html";
    } catch (err) {
      setStatus(statusEl, friendlyAuthError(err), "error");
    } finally {
      loginBtn && (loginBtn.disabled = false);
      signupBtn && (signupBtn.disabled = false);
    }
  }

  loginBtn?.addEventListener("click", () => run("login"));
  signupBtn?.addEventListener("click", () => run("signup"));
  passEl?.addEventListener("keydown", (e) => {
    if (e.key === "Enter") run("login");
  });
}

function renderLobby(data) {
  const member = isMember(data);
  const emailEl = document.getElementById("userEmail");
  const balEl = document.getElementById("balanceVal");
  const planEl = document.getElementById("planVal");
  const grid = document.getElementById("gameGrid");
  if (emailEl) emailEl.textContent = data.email || "Player";
  if (balEl) balEl.textContent = formatCoins(data.balance);
  if (planEl) planEl.textContent = member ? `${data.membershipPlan || "Member"} · until ${formatExpiry(data)}` : "Free plan";

  if (!grid) return;
  grid.innerHTML = (cfg.games || []).map((game) => {
    const free = Boolean(game.free) || isFreeGame(game.id);
    const locked = !free && !member;
    return `
      <a class="game-card ${locked ? "locked" : ""}" href="${locked ? "membership.html" : game.file}">
        <div>
          <div class="game-icon">${game.icon}</div>
          <h3>${game.name}</h3>
          <p>${game.blurb}</p>
        </div>
        <span class="badge ${free ? "badge-free" : "badge-lock"}">${free ? "FREE" : locked ? "🔒 GET MEMBERSHIP" : "MEMBER"}</span>
        ${locked ? `<div class="lock-overlay">Locked · Get membership</div>` : ""}
      </a>
    `;
  }).join("");
}

async function handleLobbyPage() {
  const user = await requireUser();
  if (!user) return;
  document.documentElement.classList.remove("rwin-auth-pending");
  const data = await ensureUserDoc(user);
  cacheUser(data);
  renderLobby(data);
  maybeLoadAds().catch(() => {});
  onSnapshot(doc(db, "users", user.uid), (snap) => {
    if (!snap.exists()) return;
    const next = { ...snap.data(), email: snap.data().email || user.email };
    cacheUser(next);
    renderLobby(next);
  });

  document.getElementById("logoutBtn")?.addEventListener("click", logout);
  document.getElementById("resetBtn")?.addEventListener("click", async () => {
    const ok = await resetCoins();
    if (!ok && !isMember(data)) location.href = "membership.html";
  });
}

async function handleMembershipPage() {
  const user = await requireUser();
  if (!user) return;
  document.documentElement.classList.remove("rwin-auth-pending");
  let data = await ensureUserDoc(user);
  cacheUser(data);
  const status = document.getElementById("membershipStatus");
  const paint = (row) => {
    if (!status) return;
    status.textContent = isMember(row)
      ? `Active membership${row.membershipPlan ? " · " + row.membershipPlan : ""} · expires ${formatExpiry(row)}`
      : "Free plan · Aviator and Colour Trading are open";
  };
  paint(data);

  const plansEl = document.getElementById("planList");
  if (plansEl) {
    plansEl.innerHTML = (cfg.plans || []).map((plan) => {
      const href = cfg.topmate?.[plan.topmateKey] || cfg.topmateProfile;
      return `
        <article class="plan-card ${plan.featured ? "featured" : ""}">
          <h3>${plan.name}</h3>
          <div class="price">${plan.priceLabel}</div>
          <p class="muted">${plan.duration}. Membership unlocks all 20 games, turns ads off, and allows unlimited 10,000-coin resets.</p>
          <a class="btn" style="margin-top:10px" href="${href}" target="_blank" rel="noopener noreferrer">Buy on Topmate</a>
        </article>
      `;
    }).join("");
  }

  const note = document.getElementById("activationNote");
  const setNote = (msg) => { if (note) note.textContent = msg; };

  document.getElementById("claimBtn")?.addEventListener("click", async () => {
    setNote("Checking Topmate payment for your email...");
    try {
      await callMemberApi(cfg.functions.claimUrl, {});
      data = await ensureUserDoc(user);
      cacheUser(data);
      paint(data);
      setNote("Membership is active. Ads are off and all 20 games are open.");
      maybeLoadAds().catch(() => {});
    } catch (err) {
      setNote(err.message + " If you just paid, wait a few seconds and try again. Use the same email on Topmate and RWIN.");
    }
  });

  document.getElementById("redeemBtn")?.addEventListener("click", async () => {
    const code = document.getElementById("redeemCode")?.value || "";
    setNote("Redeeming code...");
    try {
      await callMemberApi(cfg.functions.redeemUrl, { code });
      data = await ensureUserDoc(user);
      cacheUser(data);
      paint(data);
      setNote("Code accepted. Membership is active.");
      maybeLoadAds().catch(() => {});
    } catch (err) {
      setNote(err.message);
    }
  });

  if (new URLSearchParams(location.search).get("paid") === "1" && !isMember(data)) {
    setNote("Payment return detected. Waiting for Topmate confirmation...");
    try {
      await callMemberApi(cfg.functions.claimUrl, {});
    } catch (_) {}
    const activated = await pollMembership(user.uid);
    if (activated) {
      data = activated;
      cacheUser(data);
      paint(data);
      setNote("Membership activated. All 20 games are open and ads are off.");
    } else {
      setNote("Payment is not confirmed yet. Tap Check payment, or redeem the code from your Topmate file.");
    }
  }

  onSnapshot(doc(db, "users", user.uid), (snap) => {
    if (!snap.exists()) return;
    data = { ...snap.data(), email: user.email };
    cacheUser(data);
    paint(data);
  });

  maybeLoadAds().catch(() => {});
}

async function handleWalletPage() {
  const user = await requireUser();
  if (!user) return;
  document.documentElement.classList.remove("rwin-auth-pending");
  const data = await ensureUserDoc(user);
  cacheUser(data);
  const paint = (row) => {
    document.getElementById("balanceVal") && (document.getElementById("balanceVal").textContent = formatCoins(row.balance));
    document.getElementById("planVal") && (document.getElementById("planVal").textContent = isMember(row) ? "Member" : "Free plan");
    const resetBtn = document.getElementById("resetBtn");
    if (resetBtn) {
      resetBtn.textContent = isMember(row) ? "Reset to 10,000 coins" : "Reset locked · Get membership";
    }
  };
  paint(data);
  onSnapshot(doc(db, "users", user.uid), (snap) => {
    if (snap.exists()) paint({ ...snap.data(), email: user.email });
  });
  document.getElementById("resetBtn")?.addEventListener("click", async () => {
    const latest = await ensureUserDoc(user);
    if (!isMember(latest)) {
      location.href = "membership.html";
      return;
    }
    await resetCoins();
  });
  maybeLoadAds().catch(() => {});
}

async function handleProfilePage() {
  const user = await requireUser();
  if (!user) return;
  document.documentElement.classList.remove("rwin-auth-pending");
  const data = await ensureUserDoc(user);
  cacheUser(data);
  document.getElementById("profileEmail") && (document.getElementById("profileEmail").textContent = user.email || "");
  document.getElementById("profileBalance") && (document.getElementById("profileBalance").textContent = formatCoins(data.balance));
  const paint = (row) => {
    document.getElementById("profileEmail") && (document.getElementById("profileEmail").textContent = user.email || "");
    document.getElementById("profileBalance") && (document.getElementById("profileBalance").textContent = formatCoins(row.balance));
    document.getElementById("membershipBadge") && (document.getElementById("membershipBadge").textContent = isMember(row) ? `${row.membershipPlan || "MEMBER"}` : "FREE PLAN");
    document.getElementById("expiryVal") && (document.getElementById("expiryVal").textContent = formatExpiry(row));
    document.getElementById("resetStatus") && (document.getElementById("resetStatus").textContent = isMember(row) ? "Unlimited resets" : "Locked on free plan");
    document.getElementById("gamesCount") && (document.getElementById("gamesCount").textContent = isMember(row) ? "All 20 games" : "Aviator + Colour Trading");
  };
  paint(data);
  onSnapshot(doc(db, "users", user.uid), (snap) => {
    if (snap.exists()) paint({ ...snap.data(), email: user.email });
  });
  document.getElementById("logoutBtn")?.addEventListener("click", logout);
  maybeLoadAds().catch(() => {});
}

async function handlePublicPage() {
  maybeLoadAds().catch(() => {});
}

setTimeout(() => {
  if (!document.documentElement.classList.contains("rwin-auth-pending")) return;
  document.documentElement.classList.remove("rwin-auth-pending");
}, 10000);

const page = document.body?.dataset?.page;
if (page === "auth") handleAuthPage();
else if (page === "lobby") handleLobbyPage();
else if (page === "membership") handleMembershipPage();
else if (page === "wallet") handleWalletPage();
else if (page === "profile") handleProfilePage();
else if (page === "public") handlePublicPage();

window.rwinLogout = logout;
window.rwinResetCoins = resetCoins;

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
  runTransaction,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc
} from "https://www.gstatic.com/firebasejs/10.12.5/firebase-firestore.js";
import { auth, db } from "./firebase-app.js";
import { maybeLoadAds } from "./ads.js";
import { cleanBalance, createBalanceSync } from "./balance-sync.js";
import {
  consumeProgressDirty,
  ensureProgressChrome,
  flushOpenRound,
  hydrateProgress,
  isProgressDirty,
  loadLeaderboard,
  maybeShowDailyBonus,
  paintProgressChrome,
  progressWriteFields,
  renderAchievements,
  setProgressDirtyHandler,
  writeLeaderboardIfNeeded
} from "./play-progress.js";

const cfg = window.RWIN_CONFIG;
const STARTING = Number(cfg?.startingCoins || 10000);
let latestUserData = null;
let applyingRemoteBalance = false;

const balanceSync = createBalanceSync({
  save: async (balance) => {
    const user = auth.currentUser;
    if (!user) return;
    const payload = {
      balance: cleanBalance(balance),
      updatedAt: serverTimestamp()
    };
    if (isProgressDirty()) Object.assign(payload, progressWriteFields());
    await updateDoc(doc(db, "users", user.uid), payload);
    consumeProgressDirty();
    await writeLeaderboardIfNeeded(true).catch(() => {});
  }
});

setProgressDirtyHandler(() => balanceSync.markDirty());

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

export function applyRemoteBalance(balance) {
  const clean = cleanBalance(balance);
  applyingRemoteBalance = true;
  try {
    localStorage.setItem("rwin_balance", String(clean));
    localStorage.setItem("rwin_coins", String(clean));
    const raw = localStorage.getItem("rwinGame");
    if (raw) {
      const cached = JSON.parse(raw);
      cached.balance = clean;
      localStorage.setItem("rwinGame", JSON.stringify(cached));
    }
  } catch (_) {
    /* Ignore a corrupt local cache; the numeric keys still hold the balance. */
  } finally {
    applyingRemoteBalance = false;
  }
  return clean;
}

export function isApplyingRemoteBalance() {
  return applyingRemoteBalance;
}

export function markBalanceSynced(balance) {
  balanceSync.markSynced(balance);
}

export function queueBalanceSave(balance) {
  balanceSync.queue(balance);
}

export function flushBalanceSave() {
  return balanceSync.flush();
}

export function hasUnsavedBalance() {
  flushOpenRound();
  return balanceSync.hasUnsaved() || isProgressDirty();
}

export function getLastSavedBalance() {
  return balanceSync.getLastSaved();
}

export function getLatestUserData() {
  return latestUserData;
}

function cacheUser(data) {
  latestUserData = data;
  const snapshot = {
    email: data.email || "",
    balance: cleanBalance(data.balance),
    membership: isMember(data),
    membershipPlan: data.membershipPlan || (isMember(data) ? "Member" : "Free"),
    membershipExpiry: data.membershipExpiry || data.vipExpiry || null,
    level: data.level || 1,
    streak: data.streak || 0,
    xp: data.xp || 0
  };
  hydrateProgress(data);
  paintProgressChrome(data);
  if (!balanceSync.hasUnsaved()) applyRemoteBalance(snapshot.balance);
  localStorage.setItem("rwinGame", JSON.stringify(snapshot));
  localStorage.setItem("rwin_user_email", snapshot.email);
  if (!hasUnsavedBalance()) markBalanceSynced(snapshot.balance);
  return snapshot;
}

export async function ensureUserDoc(user) {
  if (latestUserData && latestUserData.uid === user.uid) {
    return { ...latestUserData, email: latestUserData.email || user.email };
  }
  const ref = doc(db, "users", user.uid);
  const snap = await getDoc(ref);
  if (snap.exists()) {
    const data = snap.data() || {};
    if (typeof data.balance !== "number") {
      await updateDoc(ref, {
        balance: STARTING,
        updatedAt: serverTimestamp()
      });
      latestUserData = { ...data, uid: user.uid, balance: STARTING, email: data.email || user.email };
      return latestUserData;
    }
    latestUserData = { ...data, uid: user.uid, email: data.email || user.email };
    return latestUserData;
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
  latestUserData = fresh;
  return fresh;
}

export function subscribeUserDoc(user, onData) {
  const ref = doc(db, "users", user.uid);
  let creating = false;
  return onSnapshot(ref, async (snap) => {
    if (!snap.exists()) {
      if (creating) return;
      creating = true;
      try {
        const created = await ensureUserDoc(user);
        latestUserData = created;
        onData(created);
      } finally {
        creating = false;
      }
      return;
    }
    const data = { ...snap.data(), uid: user.uid, email: snap.data().email || user.email };
    if (typeof data.balance !== "number") {
      await updateDoc(ref, { balance: STARTING, updatedAt: serverTimestamp() });
      return;
    }
    latestUserData = data;
    onData(data);
  });
}

export async function saveBalance(balance) {
  const user = auth.currentUser;
  if (!user) return;
  const clean = cleanBalance(balance);
  applyRemoteBalance(clean);
  await balanceSync.saveNow(clean);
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
    await saveBalance(STARTING);
  } catch (err) {
    showToast(err.message || "Coin reset needs an active membership.");
    return false;
  }
  showToast("Balance restored to 10,000 virtual coins.");
  return true;
}

function planDays(plan, days) {
  const named = (cfg.plans || []).find((item) => item.name === plan || item.id === String(plan || "").toLowerCase());
  const parsed = Number(days);
  if (Number.isFinite(parsed) && parsed > 0) return parsed;
  return named?.days || 15;
}

export async function redeemMembershipCode(rawCode) {
  const user = auth.currentUser;
  if (!user) throw new Error("Sign in first.");
  const code = String(rawCode || "").trim().toUpperCase();
  if (code.length < 8) throw new Error("Enter the full membership code.");

  const codeRef = doc(db, "membershipCodes", code);
  const userRef = doc(db, "users", user.uid);

  await runTransaction(db, async (tx) => {
    const codeSnap = await tx.get(codeRef);
    const userSnap = await tx.get(userRef);
    if (!codeSnap.exists()) throw new Error("That code is not valid.");
    const codeData = codeSnap.data() || {};
    if (codeData.used) throw new Error("That code was already used.");
    if (!userSnap.exists()) throw new Error("Account record missing. Refresh and try again.");

    const userData = userSnap.data() || {};
    const days = planDays(codeData.plan, codeData.days);
    const currentMs = expiryMs(userData.membershipExpiry);
    const baseMs = Number.isFinite(currentMs) && currentMs > Date.now() ? currentMs : Date.now();
    const expiry = Timestamp.fromMillis(baseMs + days * 24 * 60 * 60 * 1000);

    tx.update(codeRef, {
      used: true,
      usedBy: user.uid,
      usedAt: serverTimestamp()
    });
    tx.update(userRef, {
      membership: true,
      membershipPlan: codeData.plan,
      membershipExpiry: expiry,
      lastRedeemCode: code,
      updatedAt: serverTimestamp()
    });
  });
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
  try {
    await flushBalanceSave();
  } catch (_) {
    /* Best effort: still sign out if the last coin save fails. */
  }
  await signOut(auth);
  latestUserData = null;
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
      ${item("leaderboard.html", "🏆", "Ranks", "ranks")}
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
      await claimPendingMembership(cred.user);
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

export async function claimPendingMembership(user) {
  const base = String(cfg?.workerUrl || "").replace(/\/$/, "");
  if (!base || !user) return;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4000);
  try {
    const token = await user.getIdToken();
    await fetch(`${base}/claim`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
      signal: controller.signal
    });
  } catch (_) {
    /* Worker may be undeployed, offline, or slow; codes and admin activation still work. */
  } finally {
    clearTimeout(timer);
  }
}

async function handleLobbyPage() {
  const user = await requireUser();
  if (!user) return;
  document.documentElement.classList.remove("rwin-auth-pending");
  await claimPendingMembership(user);
  let data = null;
  subscribeUserDoc(user, (next) => {
    data = next;
    cacheUser(next);
    renderLobby(next);
    ensureProgressChrome();
    maybeShowDailyBonus();
  });
  maybeLoadAds().catch(() => {});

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
  await claimPendingMembership(user);
  let data = latestUserData || { membership: false };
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

  document.getElementById("redeemBtn")?.addEventListener("click", async () => {
    const code = document.getElementById("redeemCode")?.value || "";
    setNote("Redeeming code... / कोड चेक हो रहा है...");
    try {
      await redeemMembershipCode(code);
      if (latestUserData) {
        data = latestUserData;
        cacheUser(data);
        paint(data);
      }
      setNote("Code accepted. Membership is active. / कोड सही है, मेंबरशिप चालू हो गई।");
      maybeLoadAds().catch(() => {});
    } catch (err) {
      setNote(err.message);
    }
  });

  subscribeUserDoc(user, (next) => {
    data = next;
    cacheUser(next);
    paint(next);
    if (new URLSearchParams(location.search).get("paid") === "1" && !isMember(next)) {
      setNote("Payment received on Topmate. Enter the code from your purchase, or wait for the owner to activate your email. / भुगतान के बाद कोड डालें, या ओनर द्वारा ईमेल एक्टिवेट होने का इंतज़ार करें।");
    }
  });

  maybeLoadAds().catch(() => {});
}

async function handleWalletPage() {
  const user = await requireUser();
  if (!user) return;
  document.documentElement.classList.remove("rwin-auth-pending");
  await claimPendingMembership(user);
  const paint = (row) => {
    document.getElementById("balanceVal") && (document.getElementById("balanceVal").textContent = formatCoins(row.balance));
    document.getElementById("planVal") && (document.getElementById("planVal").textContent = isMember(row) ? "Member" : "Free plan");
    const resetBtn = document.getElementById("resetBtn");
    if (resetBtn) {
      resetBtn.textContent = isMember(row) ? "Reset to 10,000 coins" : "Reset locked · Get membership";
    }
  };
  subscribeUserDoc(user, (next) => {
    cacheUser(next);
    paint(next);
  });
  document.getElementById("resetBtn")?.addEventListener("click", async () => {
    const latest = latestUserData || await ensureUserDoc(user);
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
  await claimPendingMembership(user);
  const paint = (row) => {
    document.getElementById("profileEmail") && (document.getElementById("profileEmail").textContent = user.email || "");
    document.getElementById("profileBalance") && (document.getElementById("profileBalance").textContent = formatCoins(row.balance));
    document.getElementById("membershipBadge") && (document.getElementById("membershipBadge").textContent = isMember(row) ? `${row.membershipPlan || "MEMBER"}` : "FREE PLAN");
    document.getElementById("expiryVal") && (document.getElementById("expiryVal").textContent = formatExpiry(row));
    document.getElementById("resetStatus") && (document.getElementById("resetStatus").textContent = isMember(row) ? "Unlimited resets" : "Locked on free plan");
    document.getElementById("gamesCount") && (document.getElementById("gamesCount").textContent = isMember(row) ? "All 20 games" : "Aviator + Colour Trading");
  };
  subscribeUserDoc(user, (next) => {
    cacheUser(next);
    paint(next);
    ensureProgressChrome();
    renderAchievements();
  });
  document.getElementById("logoutBtn")?.addEventListener("click", logout);
  maybeLoadAds().catch(() => {});
}

async function handleLeaderboardPage() {
  const user = await requireUser();
  if (!user) return;
  document.documentElement.classList.remove("rwin-auth-pending");
  subscribeUserDoc(user, (next) => {
    cacheUser(next);
    ensureProgressChrome();
  });
  await loadLeaderboard("all").catch((err) => {
    const host = document.getElementById("leaderboardList");
    if (host) host.textContent = err.message || "Could not load ranks.";
  });
  document.getElementById("rankAllBtn")?.addEventListener("click", () => loadLeaderboard("all"));
  document.getElementById("rankWeekBtn")?.addEventListener("click", () => loadLeaderboard("weekly"));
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
else if (page === "leaderboard") handleLeaderboardPage();
else if (page === "public") handlePublicPage();

window.rwinLogout = logout;
window.rwinResetCoins = resetCoins;

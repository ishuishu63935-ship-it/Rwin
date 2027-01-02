import { doc, getDocs, limit, orderBy, query, collection, serverTimestamp, setDoc, updateDoc } from "https://www.gstatic.com/firebasejs/10.12.5/firebase-firestore.js";
import { auth, db } from "./firebase-app.js";
import {
  ACHIEVEMENTS,
  applyRound,
  bonusForStreak,
  canClaimBonus,
  istDateString,
  maskEmail,
  nextStreak,
  normalizeProgress,
  unlockAchievements,
  xpIntoLevel
} from "./engagement.js";

let progress = normalizeProgress();
let dirty = false;
let lastLeaderboardXp = -1;
let lastLeaderboardLevel = -1;
let roundOpen = null;
let settleTimer = null;
let onDirty = () => {};

export function setProgressDirtyHandler(fn) {
  onDirty = typeof fn === "function" ? fn : () => {};
}

export function hydrateProgress(data) {
  const remote = normalizeProgress(data || {});
  if (dirty && progress.xp > remote.xp) return progress;
  progress = remote;
  dirty = false;
  return progress;
}

export function getProgress() {
  return progress;
}

export function progressWriteFields() {
  return {
    lastBonusDate: progress.lastBonusDate || "",
    streak: progress.streak || 0,
    xp: progress.xp || 0,
    level: progress.level || 1,
    achievements: progress.achievements || [],
    gamesPlayed: progress.gamesPlayed || [],
    roundsPlayed: progress.roundsPlayed || 0,
    weeklyXp: progress.weeklyXp || 0,
    weekId: progress.weekId || ""
  };
}

export function consumeProgressDirty() {
  const wasDirty = dirty;
  dirty = false;
  return wasDirty;
}

export function isProgressDirty() {
  return dirty;
}

function markDirty() {
  dirty = true;
  onDirty();
}

function toast(message) {
  let el = document.getElementById("rwin-toast");
  if (!el) {
    el = document.createElement("div");
    el.id = "rwin-toast";
    el.style.cssText = "position:fixed;left:50%;bottom:86px;transform:translateX(-50%);z-index:100000;background:#161322;border:1px solid rgba(232,200,114,.35);color:#f6f1e7;padding:10px 14px;border-radius:12px;font-size:13px;font-weight:700;max-width:90%;";
    document.body.appendChild(el);
  }
  el.textContent = message;
  el.style.display = "block";
  clearTimeout(toast._t);
  toast._t = setTimeout(() => { el.style.display = "none"; }, 2600);
}

export function paintProgressChrome(data = {}) {
  const current = normalizeProgress({ ...progress, ...data });
  document.querySelectorAll("[data-rwin-level]").forEach((el) => {
    el.textContent = `Lv ${current.level}`;
  });
  document.querySelectorAll("[data-rwin-streak]").forEach((el) => {
    el.textContent = `🔥 ${current.streak || 0}`;
  });
  const xp = xpIntoLevel(current.xp);
  const fill = document.getElementById("xpFill");
  if (fill) fill.style.width = `${xp.need ? Math.min(100, (xp.current / xp.need) * 100) : 100}%`;
  const label = document.getElementById("xpLabel");
  if (label) label.textContent = xp.need ? `${xp.current}/${xp.need} XP` : "Max level";
}

export function ensureProgressChrome() {
  if (document.getElementById("rwin-progress-chip")) return;
  const chip = document.createElement("div");
  chip.id = "rwin-progress-chip";
  chip.className = "rwin-progress-chip";
  chip.innerHTML = `<span data-rwin-level>Lv 1</span><span data-rwin-streak>🔥 0</span>`;
  const host = document.querySelector(".topbar, .rwin-game-chrome, .header, .top-bar") || document.body;
  host.appendChild(chip);
  paintProgressChrome();
}

function reducedMotion() {
  return window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
}

export function burstConfetti({ big = false } = {}) {
  if (reducedMotion()) return;
  let canvas = document.getElementById("rwin-confetti");
  if (!canvas) {
    canvas = document.createElement("canvas");
    canvas.id = "rwin-confetti";
    canvas.style.cssText = "position:fixed;inset:0;pointer-events:none;z-index:100001;";
    document.body.appendChild(canvas);
  }
  const ctx = canvas.getContext("2d");
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.floor(window.innerWidth * dpr);
  canvas.height = Math.floor(window.innerHeight * dpr);
  const count = big ? 90 : 42;
  const bits = Array.from({ length: count }, () => ({
    x: canvas.width / 2,
    y: canvas.height * 0.28,
    vx: (Math.random() - 0.5) * (big ? 14 : 9) * dpr,
    vy: (Math.random() * -8 - 2) * dpr,
    size: (Math.random() * 5 + 3) * dpr,
    color: ["#e8c872", "#3dd68c", "#f6f1e7", "#7dd3fc"][Math.floor(Math.random() * 4)],
    life: 1
  }));
  const start = performance.now();
  function frame(now) {
    const t = (now - start) / 1000;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    bits.forEach((bit) => {
      bit.vy += 0.18 * dpr;
      bit.x += bit.vx;
      bit.y += bit.vy;
      bit.life = Math.max(0, 1 - t / (big ? 1.6 : 1.1));
      ctx.globalAlpha = bit.life;
      ctx.fillStyle = bit.color;
      ctx.fillRect(bit.x, bit.y, bit.size, bit.size * 0.6);
    });
    ctx.globalAlpha = 1;
    if (t < (big ? 1.6 : 1.1)) requestAnimationFrame(frame);
    else ctx.clearRect(0, 0, canvas.width, canvas.height);
  }
  requestAnimationFrame(frame);
}

function showLevelUp(level) {
  const el = document.createElement("div");
  el.className = "rwin-levelup";
  el.innerHTML = `<strong>Level ${level}</strong><span>+${LEVEL_REWARD} practice coins</span>`;
  document.body.appendChild(el);
  burstConfetti({ big: true });
  setTimeout(() => el.remove(), 1800);
}

const LEVEL_REWARD = 75;

function announceUnlocks(ids) {
  ids.forEach((id) => {
    const badge = ACHIEVEMENTS.find((item) => item.id === id);
    if (badge) toast(`Achievement unlocked: ${badge.name}`);
  });
}

function settleRound(balanceAfter) {
  if (!roundOpen) return;
  const stake = Math.max(0, roundOpen.balanceBefore - roundOpen.afterBet);
  const payout = Math.max(0, balanceAfter - roundOpen.afterBet);
  const result = applyRound(progress, {
    gameId: roundOpen.gameId,
    stake,
    payout,
    balanceBefore: roundOpen.balanceBefore,
    balanceAfter
  });
  progress = result.progress;
  markDirty();
  paintProgressChrome();
  if (result.won) burstConfetti({ big: result.multiplier >= 5 });
  if (result.leveledUp) {
    const nextBalance = Math.max(0, Math.floor(Number(localStorage.getItem("rwin_balance") || balanceAfter) + LEVEL_REWARD));
    localStorage.setItem("rwin_balance", String(nextBalance));
    localStorage.setItem("rwin_coins", String(nextBalance));
    showLevelUp(progress.level);
  }
  announceUnlocks(result.unlocked);
  roundOpen = null;
}

export function noteBalanceChange(previous, next, gameId) {
  if (next < previous) {
    if (roundOpen) settleRound(previous);
    roundOpen = { gameId, balanceBefore: previous, afterBet: next };
    clearTimeout(settleTimer);
    settleTimer = setTimeout(() => settleRound(Number(localStorage.getItem("rwin_balance") || next)), 1600);
    return;
  }
  if (next > previous && roundOpen) {
    clearTimeout(settleTimer);
    settleRound(next);
  }
}

export function flushOpenRound() {
  if (!roundOpen) return;
  settleRound(Number(localStorage.getItem("rwin_balance") || roundOpen.afterBet));
}

export async function writeLeaderboardIfNeeded(force = false) {
  const user = auth.currentUser;
  if (!user) return;
  if (progress.level === lastLeaderboardLevel && progress.xp === lastLeaderboardXp) return;
  const email = user.email || "";
  await setDoc(doc(db, "leaderboard", user.uid), {
    displayName: maskEmail(email),
    level: progress.level || 1,
    xp: progress.xp || 0,
    weeklyXp: progress.weeklyXp || 0,
    weekId: progress.weekId || "",
    updatedAt: serverTimestamp()
  }, { merge: true });
  lastLeaderboardLevel = progress.level;
  lastLeaderboardXp = progress.xp;
}

export async function claimDailyBonus() {
  const user = auth.currentUser;
  if (!user) throw new Error("Sign in first.");
  const today = istDateString();
  if (!canClaimBonus(progress.lastBonusDate, today)) {
    throw new Error("Today's bonus is already claimed.");
  }
  const streak = nextStreak(progress.lastBonusDate, progress.streak, today);
  const bonus = bonusForStreak(streak);
  const balance = Math.max(0, Math.floor(Number(localStorage.getItem("rwin_balance") || 0))) + bonus;
  progress.lastBonusDate = today;
  progress.streak = streak;
  const badges = unlockAchievements(progress, {});
  progress.achievements = badges.achievements;
  await updateDoc(doc(db, "users", user.uid), {
    balance,
    lastBonusDate: today,
    streak,
    achievements: progress.achievements,
    updatedAt: serverTimestamp()
  });
  localStorage.setItem("rwin_balance", String(balance));
  localStorage.setItem("rwin_coins", String(balance));
  announceUnlocks(badges.unlocked);
  paintProgressChrome();
  burstConfetti({ big: streak >= 7 });
  return { bonus, streak, balance };
}

export function maybeShowDailyBonus() {
  if (!canClaimBonus(progress.lastBonusDate)) return;
  if (document.getElementById("rwin-bonus-modal")) return;
  const today = istDateString();
  const streak = nextStreak(progress.lastBonusDate, progress.streak, today);
  const bonus = bonusForStreak(streak);
  const modal = document.createElement("div");
  modal.id = "rwin-bonus-modal";
  modal.className = "rwin-bonus-modal";
  modal.innerHTML = `
    <div class="rwin-bonus-card">
      <div class="kicker">Daily practice bonus</div>
      <h2>Claim ${bonus.toLocaleString("en-IN")} coins</h2>
      <p>Streak day ${Math.min(streak, 7)}. Virtual coins only — no real money.</p>
      <button class="btn" id="rwin-bonus-claim" type="button">Claim bonus</button>
      <button class="btn secondary" id="rwin-bonus-later" type="button">Later</button>
    </div>
  `;
  document.body.appendChild(modal);
  modal.querySelector("#rwin-bonus-later")?.addEventListener("click", () => modal.remove());
  modal.querySelector("#rwin-bonus-claim")?.addEventListener("click", async () => {
    const btn = modal.querySelector("#rwin-bonus-claim");
    btn.disabled = true;
    try {
      const result = await claimDailyBonus();
      modal.remove();
      toast(`Claimed ${result.bonus} coins · streak ${result.streak}`);
      const balEl = document.getElementById("balanceVal");
      if (balEl) balEl.textContent = `${result.balance.toLocaleString("en-IN")} coins`;
    } catch (err) {
      btn.disabled = false;
      toast(err.message || "Could not claim bonus.");
    }
  });
}

export function renderAchievements() {
  const host = document.getElementById("achievementList");
  if (!host) return;
  const have = new Set(progress.achievements || []);
  host.innerHTML = ACHIEVEMENTS.map((item) => `
    <article class="achieve-card ${have.has(item.id) ? "unlocked" : "locked"}">
      <strong>${item.name}</strong>
      <span>${have.has(item.id) ? "Unlocked" : "Locked"}</span>
      <p>${item.blurb}</p>
    </article>
  `).join("");
}

export async function loadLeaderboard(mode = "all") {
  const host = document.getElementById("leaderboardList");
  if (!host) return;
  host.innerHTML = `<p class="muted">Loading top players…</p>`;
  const field = mode === "weekly" ? "weeklyXp" : "xp";
  const snap = await getDocs(query(collection(db, "leaderboard"), orderBy(field, "desc"), limit(20)));
  if (snap.empty) {
    host.innerHTML = `<p class="muted">No ranked players yet. Play a few rounds to appear here.</p>`;
    return;
  }
  host.innerHTML = snap.docs.map((row, index) => {
    const data = row.data() || {};
    return `<div class="lead-row"><span>#${index + 1}</span><strong>${data.displayName || "Player"}</strong><span>Lv ${data.level || 1}</span><span>${Number(data[field] || 0).toLocaleString("en-IN")} XP</span></div>`;
  }).join("");
}

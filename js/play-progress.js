import { doc, getDocs, limit, orderBy, query, collection, serverTimestamp, setDoc, updateDoc } from "https://www.gstatic.com/firebasejs/10.12.5/firebase-firestore.js";
import { auth, db } from "./firebase-app.js";
import {
  ACHIEVEMENTS,
  applyRound,
  bonusForStreak,
  bonusModalState,
  canClaimBonus,
  createRoundTracker,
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
const roundTracker = createRoundTracker();
let roundGameId = "";
let claimingBonus = false;
let bonusModalDismissed = false;
let onDirty = () => {};

export function setProgressDirtyHandler(fn) {
  onDirty = typeof fn === "function" ? fn : () => {};
}

export function hydrateProgress(data) {
  const remote = normalizeProgress(data || {});
  if (progress.lastBonusDate && progress.lastBonusDate > (remote.lastBonusDate || "")) {
    remote.lastBonusDate = progress.lastBonusDate;
    remote.streak = Math.max(remote.streak, progress.streak);
    remote.achievements = [...new Set([...(remote.achievements || []), ...(progress.achievements || [])])];
  }
  if (dirty && progress.xp > remote.xp) {
    remote.xp = progress.xp;
    remote.level = progress.level;
    remote.roundsPlayed = Math.max(remote.roundsPlayed, progress.roundsPlayed);
    remote.gamesPlayed = [...new Set([...(remote.gamesPlayed || []), ...(progress.gamesPlayed || [])])];
    remote.achievements = [...new Set([...(remote.achievements || []), ...(progress.achievements || [])])];
    remote.weeklyXp = Math.max(remote.weeklyXp, progress.weeklyXp);
    progress = remote;
    return progress;
  }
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

function applySettledRound(settled, gameId) {
  if (!settled) return;
  const result = applyRound(progress, {
    gameId,
    stake: settled.stake,
    payout: settled.payout,
    balanceBefore: settled.balanceBefore,
    balanceAfter: settled.balanceAfter
  });
  progress = result.progress;
  markDirty();
  paintProgressChrome();
  if (result.won) burstConfetti({ big: result.multiplier >= 5 });
  if (result.leveledUp) {
    const nextBalance = Math.max(0, Math.floor(Number(localStorage.getItem("rwin_balance") || settled.balanceAfter) + LEVEL_REWARD));
    localStorage.setItem("rwin_balance", String(nextBalance));
    localStorage.setItem("rwin_coins", String(nextBalance));
    showLevelUp(progress.level);
  }
  announceUnlocks(result.unlocked);
}

export function noteBalanceChange(previous, next, gameId) {
  roundGameId = gameId || roundGameId;
  const event = roundTracker.note(previous, next);
  if (event.settled) applySettledRound(event.settled, roundGameId);
}

export function flushOpenRound() {
  const settled = roundTracker.flush(Number(localStorage.getItem("rwin_balance") || 0));
  if (settled) applySettledRound(settled, roundGameId);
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
  if (claimingBonus) throw new Error("Bonus claim already in progress.");
  claimingBonus = true;
  const today = istDateString();
  if (!canClaimBonus(progress.lastBonusDate, today)) {
    claimingBonus = false;
    throw new Error("Today's bonus is already claimed.");
  }
  const streak = nextStreak(progress.lastBonusDate, progress.streak, today);
  const bonus = bonusForStreak(streak);
  const balance = Math.max(0, Math.floor(Number(localStorage.getItem("rwin_balance") || 0))) + bonus;
  const previous = { ...progress, achievements: [...(progress.achievements || [])] };
  const badges = unlockAchievements({ ...progress, lastBonusDate: today, streak }, {});
  try {
    await updateDoc(doc(db, "users", user.uid), {
      balance,
      lastBonusDate: today,
      streak,
      achievements: badges.achievements,
      updatedAt: serverTimestamp()
    });
  } catch (err) {
    progress = previous;
    claimingBonus = false;
    throw err;
  }
  progress.lastBonusDate = today;
  progress.streak = streak;
  progress.achievements = badges.achievements;
  try {
    localStorage.setItem("rwin_balance", String(balance));
    localStorage.setItem("rwin_coins", String(balance));
    localStorage.setItem("rwin_bonus_date", today);
  } catch (_) {
    /* Private mode can block storage; Firestore remains the source of truth. */
  }
  announceUnlocks(badges.unlocked);
  paintProgressChrome();
  burstConfetti({ big: streak >= 7 });
  claimingBonus = false;
  return { bonus, streak, balance };
}

function paintBonusModal(modal) {
  const state = bonusModalState(progress.lastBonusDate, progress.streak);
  const title = modal.querySelector("#rwin-bonus-title");
  const detail = modal.querySelector("#rwin-bonus-detail");
  const claimBtn = modal.querySelector("#rwin-bonus-claim");
  if (title) title.textContent = state.claimed ? "Claimed today" : `Claim ${state.bonus.toLocaleString("en-IN")} coins`;
  if (detail) detail.textContent = state.detail;
  if (claimBtn) {
    claimBtn.textContent = state.buttonLabel;
    claimBtn.disabled = state.claimed || claimingBonus;
  }
}

export function maybeShowDailyBonus() {
  const storedDate = localStorage.getItem("rwin_bonus_date") || "";
  if (storedDate && storedDate > (progress.lastBonusDate || "")) progress.lastBonusDate = storedDate;
  if (bonusModalDismissed && canClaimBonus(progress.lastBonusDate)) return;
  let modal = document.getElementById("rwin-bonus-modal");
  if (!modal) {
    modal = document.createElement("div");
    modal.id = "rwin-bonus-modal";
    modal.className = "rwin-bonus-modal";
    modal.innerHTML = `
      <div class="rwin-bonus-card">
        <div class="kicker">Daily practice bonus</div>
        <h2 id="rwin-bonus-title">Claim bonus</h2>
        <p id="rwin-bonus-detail"></p>
        <button class="btn" id="rwin-bonus-claim" type="button">Claim bonus</button>
        <button class="btn secondary" id="rwin-bonus-later" type="button">Close</button>
      </div>
    `;
    document.body.appendChild(modal);
    modal.querySelector("#rwin-bonus-later")?.addEventListener("click", () => {
      bonusModalDismissed = true;
      modal.remove();
    });
    modal.querySelector("#rwin-bonus-claim")?.addEventListener("click", async () => {
      const btn = modal.querySelector("#rwin-bonus-claim");
      if (!btn || btn.disabled || claimingBonus || !canClaimBonus(progress.lastBonusDate)) {
        paintBonusModal(modal);
        return;
      }
      btn.disabled = true;
      try {
        const result = await claimDailyBonus();
        paintBonusModal(modal);
        toast(`Claimed ${result.bonus} coins · streak ${result.streak}`);
        const balEl = document.getElementById("balanceVal");
        if (balEl) balEl.textContent = `${result.balance.toLocaleString("en-IN")} coins`;
      } catch (err) {
        paintBonusModal(modal);
        toast(err.message || "Could not claim bonus.");
      }
    });
  }
  paintBonusModal(modal);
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

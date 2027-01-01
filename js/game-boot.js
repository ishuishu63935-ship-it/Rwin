import { doc, onSnapshot } from "https://www.gstatic.com/firebasejs/10.12.5/firebase-firestore.js";
import { db } from "./firebase-app.js";
import {
  claimPendingMembership,
  ensureUserDoc,
  formatCoins,
  gameByFile,
  isFreeGame,
  isMember,
  pageUrl,
  requireUser,
  resetCoins,
  saveBalance,
  showToast
} from "./rwin.js";
import { maybeLoadAds } from "./ads.js";

const cfg = window.RWIN_CONFIG;
const fileName = location.pathname.split("/").pop();
const game = gameByFile(fileName);
const STARTING = Number(cfg?.startingCoins || 10000);

function overlay(id, html) {
  let el = document.getElementById(id);
  if (!el) {
    el = document.createElement("div");
    el.id = id;
    document.body.appendChild(el);
  }
  el.className = id === "rwin-boot-overlay" ? "rwin-boot-overlay" : "rwin-lock-screen";
  el.innerHTML = html;
  return el;
}

function chrome() {
  if (document.getElementById("rwin-demo-banner")) return;
  const bar = document.createElement("div");
  bar.className = "rwin-game-chrome";
  bar.innerHTML = `<div class="rwin-demo-banner" id="rwin-demo-banner">${cfg.demoNotice}</div>`;
  document.body.prepend(bar);

  const note = document.createElement("div");
  note.className = "rwin-game-footer-note";
  note.innerHTML = `${cfg.ageNotice}<br>No deposits, withdrawals, or cash-out.`;
  document.body.appendChild(note);

  const slot = document.createElement("div");
  slot.id = "rwin-ad-slot";
  slot.className = "rwin-ad-slot";
  slot.style.margin = "8px";
  note.before(slot);
}

function rewriteMoneyText(root = document.body) {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const nodes = [];
  while (walker.nextNode()) nodes.push(walker.currentNode);
  nodes.forEach((node) => {
    if (node.nodeValue && node.nodeValue.includes("₹")) {
      node.nodeValue = node.nodeValue.replace(/₹\s?/g, "");
    }
  });
}

function readLocalBalance() {
  const raw = localStorage.getItem("rwin_balance") || localStorage.getItem("rwin_coins") || String(STARTING);
  const num = Math.floor(Number(raw));
  return Number.isFinite(num) ? Math.max(0, num) : STARTING;
}

function watchBalanceSync() {
  let last = readLocalBalance();
  const originalSet = localStorage.setItem.bind(localStorage);
  localStorage.setItem = function patchedSet(key, value) {
    originalSet(key, value);
    if (key === "rwin_balance" || key === "rwin_coins") {
      const next = Math.max(0, Math.floor(Number(value) || 0));
      if (next !== last) {
        last = next;
        clearTimeout(watchBalanceSync._t);
        watchBalanceSync._t = setTimeout(() => saveBalance(next).catch(console.error), 350);
      }
    }
  };

  setInterval(() => {
    rewriteMoneyText();
    const current = readLocalBalance();
    if (current !== last) {
      last = current;
      saveBalance(current).catch(console.error);
    }
  }, 800);
}

function guardResets(member) {
  const block = (event) => {
    if (member) return;
    event.preventDefault();
    event.stopPropagation();
    event.stopImmediatePropagation();
    showToast("Coin reset is locked on the free plan.");
    setTimeout(() => { location.href = pageUrl("membership.html"); }, 700);
  };

  document.querySelectorAll("#resetCoinsBtn, .reset-btn, .reset-mini-btn, [onclick*='resetWallet'], [onclick*='resetBalance'], [onclick*='resetCoins']").forEach((btn) => {
    btn.addEventListener("click", block, true);
  });

  ["resetBalance", "resetWallet", "resetCoins"].forEach((name) => {
    const originalReset = window[name];
    window[name] = function guardedReset() {
      if (!member) {
        showToast("Coin reset is locked on the free plan.");
        return;
      }
      if (typeof originalReset === "function") return originalReset();
      resetCoins();
    };
  });

  window.addDemoFunds = function blockedRefill() {
    if (!member) {
      showToast("Coin refill is a membership perk.");
      return;
    }
    resetCoins().then((ok) => {
      if (ok) location.reload();
    });
  };
}

function lockScreen() {
  overlay("rwin-lock-screen", `
    <div class="rwin-lock-card">
      <div style="font-size:36px">🔒</div>
      <h2>Membership required</h2>
      <p>This table is locked on the free plan. Aviator and Colour Trading stay free for every signed-in player. Virtual coins only — no real money.</p>
      <a class="btn" href="${pageUrl("membership.html")}">Get membership</a>
      <a class="btn secondary" style="margin-top:8px" href="${pageUrl("game.html")}">Back to lobby</a>
    </div>
  `);
}

async function boot() {
  overlay("rwin-boot-overlay", `<div class="rwin-boot-card"><div class="brand">RWIN</div><p class="muted">Loading your virtual coins…</p></div>`);
  const user = await requireUser();
  if (!user) return;

  await claimPendingMembership(user);
  const data = await ensureUserDoc(user);
  const member = isMember(data);
  const firestoreBalance = Math.max(0, Math.floor(Number(data.balance) || 0));
  localStorage.setItem("rwin_balance", String(firestoreBalance));
  localStorage.setItem("rwin_coins", String(firestoreBalance));

  const local = readLocalBalance();
  if (local !== firestoreBalance && sessionStorage.getItem("rwin_reloaded") !== user.uid) {
    sessionStorage.setItem("rwin_reloaded", user.uid);
    location.reload();
    return;
  }
  sessionStorage.removeItem("rwin_reloaded");

  chrome();
  rewriteMoneyText();
  document.documentElement.classList.remove("rwin-booting");
  document.getElementById("rwin-boot-overlay")?.remove();

  const locked = game && !game.free && !isFreeGame(game.id) && !member;
  if (locked) lockScreen();

  guardResets(member);
  watchBalanceSync();
  maybeLoadAds().catch(() => {});

  onSnapshot(doc(db, "users", user.uid), (snap) => {
    if (!snap.exists()) return;
    const next = snap.data();
    const stillMember = isMember(next);
    const lockedNow = game && !game.free && !isFreeGame(game.id) && !stillMember;
    if (lockedNow && !document.getElementById("rwin-lock-screen")) lockScreen();
    if (!lockedNow) document.getElementById("rwin-lock-screen")?.remove();
    guardResets(stillMember);
    const bal = Math.max(0, Math.floor(Number(next.balance) || 0));
    if (bal !== readLocalBalance() && document.visibilityState === "visible") {
      localStorage.setItem("rwin_balance", String(bal));
    }
    const pill = document.getElementById("balanceText") || document.getElementById("balTxt");
    if (pill && !pill.dataset.rwinLive) {
      pill.dataset.rwinLive = "1";
    }
    if (pill && pill.textContent && !pill.textContent.includes(String(bal))) {
      /* Game scripts own the live pill; localStorage remains the source they read on next action. */
    }
    void formatCoins;
  });
}

document.documentElement.classList.add("rwin-booting");
boot().catch((err) => {
  console.error(err);
  overlay("rwin-boot-overlay", `<div class="rwin-boot-card"><h2>Could not load RWIN</h2><p class="muted">${err.message || "Please refresh and sign in again."}</p><a class="btn" href="${pageUrl("index.html")}">Sign in</a></div>`);
});

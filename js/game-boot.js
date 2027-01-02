import {
  applyRemoteBalance,
  claimPendingMembership,
  flushBalanceSave,
  formatCoins,
  gameByFile,
  getLastSavedBalance,
  hasUnsavedBalance,
  isApplyingRemoteBalance,
  isFreeGame,
  isMember,
  markBalanceSynced,
  pageUrl,
  queueBalanceSave,
  requireUser,
  resetCoins,
  showToast,
  subscribeUserDoc
} from "./rwin.js";
import { maybeLoadAds } from "./ads.js";
import {
  ensureProgressChrome,
  flushOpenRound,
  hydrateProgress,
  noteBalanceChange,
  paintProgressChrome
} from "./play-progress.js";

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
    if (isApplyingRemoteBalance()) return;
    if (key === "rwin_balance" || key === "rwin_coins") {
      const next = Math.max(0, Math.floor(Number(value) || 0));
      if (next !== last) {
        const previous = last;
        last = next;
        noteBalanceChange(previous, next, game?.id || fileName);
        queueBalanceSave(next);
      }
    }
  };

  setInterval(() => {
    rewriteMoneyText();
    const current = readLocalBalance();
    if (current !== last) {
      const previous = last;
      last = current;
      noteBalanceChange(previous, current, game?.id || fileName);
      queueBalanceSave(current);
    }
  }, 800);
}

function bindBalanceFlush() {
  const flush = () => {
    flushOpenRound();
    flushBalanceSave().catch(() => {});
  };
  window.addEventListener("pagehide", flush);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") flush();
  });
  document.addEventListener("click", (event) => {
    const link = event.target.closest?.("a[href]");
    if (!link || link.target === "_blank" || event.defaultPrevented) return;
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    let url;
    try {
      url = new URL(link.href, location.href);
    } catch (_) {
      return;
    }
    if (url.origin !== location.origin) return;
    if (url.pathname === location.pathname && url.search === location.search) return;
    if (!hasUnsavedBalance()) return;
    event.preventDefault();
    flushBalanceSave().catch(() => {}).finally(() => {
      location.href = link.href;
    });
  }, true);
}

function guardResets(member) {
  const block = (event) => {
    event.preventDefault();
    event.stopPropagation();
    event.stopImmediatePropagation();
    if (!member) {
      showToast("Coin reset is locked on the free plan.");
      setTimeout(() => { location.href = pageUrl("membership.html"); }, 700);
      return;
    }
    resetCoins().then((ok) => {
      if (ok) location.reload();
    });
  };

  document.querySelectorAll("#resetCoinsBtn, .reset-btn, .reset-mini-btn, [onclick*='resetWallet'], [onclick*='resetBalance'], [onclick*='resetCoins']").forEach((btn) => {
    if (btn.dataset.rwinResetBound) return;
    btn.dataset.rwinResetBound = "1";
    btn.addEventListener("click", block, true);
  });

  ["resetBalance", "resetWallet", "resetCoins"].forEach((name) => {
    window[name] = function guardedReset() {
      if (!member) {
        showToast("Coin reset is locked on the free plan.");
        return;
      }
      resetCoins().then((ok) => {
        if (ok) location.reload();
      });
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

function applyGameUser(data, { boot } = {}) {
  const member = isMember(data);
  const firestoreBalance = Math.max(0, Math.floor(Number(data.balance) || 0));

  if (boot) {
    applyRemoteBalance(firestoreBalance);
    markBalanceSynced(firestoreBalance);
    const local = readLocalBalance();
    if (local !== firestoreBalance && sessionStorage.getItem("rwin_reloaded") !== data.uid) {
      sessionStorage.setItem("rwin_reloaded", data.uid);
      location.reload();
      return false;
    }
    sessionStorage.removeItem("rwin_reloaded");
    return true;
  }

  const lockedNow = game && !game.free && !isFreeGame(game.id) && !member;
  if (lockedNow && !document.getElementById("rwin-lock-screen")) lockScreen();
  if (!lockedNow) document.getElementById("rwin-lock-screen")?.remove();
  guardResets(member);

  const lastSaved = getLastSavedBalance();
  if (
    !hasUnsavedBalance()
    && firestoreBalance === lastSaved
    && firestoreBalance !== readLocalBalance()
    && document.visibilityState === "visible"
  ) {
    applyRemoteBalance(firestoreBalance);
    markBalanceSynced(firestoreBalance);
  }
  void formatCoins;
  return true;
}

async function boot() {
  overlay("rwin-boot-overlay", `<div class="rwin-boot-card"><div class="brand">RWIN</div><p class="muted">Loading your virtual coins…</p></div>`);
  const user = await requireUser();
  if (!user) return;

  await claimPendingMembership(user);

  await new Promise((resolve, reject) => {
    let started = false;
    subscribeUserDoc(user, (data) => {
      try {
        if (!started) {
          const ready = applyGameUser({ ...data, uid: user.uid }, { boot: true });
          if (!ready) return;
          chrome();
          hydrateProgress(data);
          ensureProgressChrome();
          paintProgressChrome(data);
          rewriteMoneyText();
          document.documentElement.classList.remove("rwin-booting");
          document.getElementById("rwin-boot-overlay")?.remove();

          const locked = game && !game.free && !isFreeGame(game.id) && !isMember(data);
          if (locked) lockScreen();

          guardResets(isMember(data));
          watchBalanceSync();
          bindBalanceFlush();
          maybeLoadAds().catch(() => {});
          started = true;
          resolve();
          return;
        }
        hydrateProgress(data);
        paintProgressChrome(data);
        applyGameUser({ ...data, uid: user.uid });
      } catch (err) {
        reject(err);
      }
    });
  });
}

document.documentElement.classList.add("rwin-booting");
boot().catch((err) => {
  console.error(err);
  overlay("rwin-boot-overlay", `<div class="rwin-boot-card"><h2>Could not load RWIN</h2><p class="muted">${err.message || "Please refresh and sign in again."}</p><a class="btn" href="${pageUrl("index.html")}">Sign in</a></div>`);
});

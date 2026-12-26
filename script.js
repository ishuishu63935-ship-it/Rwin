// ================================
// RWIN CORE GAME STATE & CLOUD BRIDGE
// ================================

const DEFAULT_STATE = {
  email: "",
  balance: 0,
  xp: 0,
  level: 1,
  membership: false,
  membershipPlan: "Free",
  membershipExpiry: null,
  hasClaimedFreeCoins: false,
  history: []
};

function readLocalState() {
  try {
    const raw = localStorage.getItem("rwinGame") || localStorage.getItem("rwinCloud");
    return raw ? { ...DEFAULT_STATE, ...JSON.parse(raw) } : { ...DEFAULT_STATE };
  } catch {
    return { ...DEFAULT_STATE };
  }
}

window.rwinState = readLocalState();

function computeLevel(xp) {
  return Math.max(1, Math.floor(Math.sqrt(Math.max(0, xp) / 100)) + 1);
}

window.renderRwinUI = function renderRwinUI() {
  const s = window.rwinState;
  const emailEl = document.getElementById("userEmail");
  const balEl = document.getElementById("balanceVal");
  const lvlEl = document.getElementById("levelVal");
  const xpEl = document.getElementById("xpVal");
  const vipBadge = document.getElementById("vipBadge");
  const expiryVal = document.getElementById("expiryVal");
  const histEl = document.getElementById("historyList");

  if (emailEl) emailEl.textContent = s.email || "Guest / Syncing";
  if (balEl) balEl.textContent = Number(s.balance).toLocaleString();
  if (lvlEl) lvlEl.textContent = s.level;
  if (xpEl) xpEl.textContent = s.xp;

  if (vipBadge) {
    vipBadge.textContent = s.membership ? (s.membershipPlan || "VIP") : "Free Plan";
  }

  if (expiryVal) {
    expiryVal.textContent = s.membershipExpiry
      ? new Date(s.membershipExpiry).toLocaleDateString()
      : "—";
  }

  if (histEl) {
    const items = (s.history || []).slice().reverse().slice(0, 20);
    histEl.innerHTML = items.length
      ? items
          .map(
            (h) =>
              `<li class="history-item"><span><strong>${h.game}</strong> — ${h.note}</span><span>${h.delta >= 0 ? "+" : ""}${h.delta}</span></li>`
          )
          .join("")
      : `<li class="history-item"><span>Abhi koi match history nahi hai.</span><span>0</span></li>`;
  }
};

window.loadRwinFromCloud = function loadRwinFromCloud(cloudData) {
  window.rwinState = { ...DEFAULT_STATE, ...cloudData };
  localStorage.setItem("rwinGame", JSON.stringify(window.rwinState));
  localStorage.setItem("rwinCloud", JSON.stringify(window.rwinState));
  window.renderRwinUI();
};

window.rwinApplyRound = async function rwinApplyRound(game, bet, payout, note = "") {
  const s = window.rwinState;
  const cleanBet = Math.max(0, Number(bet || 0));
  const cleanPayout = Math.max(0, Number(payout || 0));

  if (cleanBet > s.balance) {
    return { ok: false, error: "Insufficient balance" };
  }

  const delta = cleanPayout - cleanBet;
  s.balance = Math.max(0, Number(s.balance) - cleanBet + cleanPayout);
  s.xp = Number(s.xp) + Math.max(5, Math.round(cleanBet * 0.05) + (cleanPayout > 0 ? 15 : 0));
  s.level = computeLevel(s.xp);
  s.history = Array.isArray(s.history) ? s.history.slice(-99) : [];
  s.history.push({
    game,
    delta,
    note: note || (delta >= 0 ? "Win" : "Loss"),
    at: new Date().toISOString()
  });

  localStorage.setItem("rwinGame", JSON.stringify(s));
  localStorage.setItem("rwinCloud", JSON.stringify(s));
  window.renderRwinUI();

  if (typeof window.syncRwinToCloud === "function") {
    await window.syncRwinToCloud(s);
  }
  return { ok: true, state: s };
};

window.rwinSetMembership = async function rwinSetMembership(active, plan, expiryIso) {
  const s = window.rwinState;
  s.membership = Boolean(active);
  s.membershipPlan = plan || "Free";
  s.membershipExpiry = expiryIso || null;
  localStorage.setItem("rwinGame", JSON.stringify(s));
  localStorage.setItem("rwinCloud", JSON.stringify(s));
  window.renderRwinUI();
  if (typeof window.syncRwinToCloud === "function") {
    await window.syncRwinToCloud(s);
  }
};

document.addEventListener("DOMContentLoaded", () => {
  window.renderRwinUI();
});

// === RWIN.SPACE FINAL SIMPLE VIP & REFER 200 ENGINE ===
const TOPMATE_PASS_URL = "https://topmate.io/ishu_ishu10/2436715";
const VIP_SECRET_TOKEN = "RWIN_PRO_99";
const MANUAL_VIP_CODE = "RWIN999";

function getMyRefCode() {
  let code = localStorage.getItem("rwin_my_ref_code");
  if (!code) {
    code = "RWIN" + Math.floor(1000 + Math.random() * 9000);
    localStorage.setItem("rwin_my_ref_code", code);
  }
  return code;
}

function getCoins() {
  return parseInt(localStorage.getItem("rwin_coins") || "100", 10);
}

function addCoins(amount) {
  const updated = getCoins() + amount;
  localStorage.setItem("rwin_coins", updated);
  updateUI();
  return updated;
}

function isVipActive() {
  const expiry = parseInt(localStorage.getItem("rwin_vip_expiry") || "0", 10);
  return Date.now() < expiry;
}

function activateVip(hours) {
  const newExpiry = Date.now() + hours * 60 * 60 * 1000;
  localStorage.setItem("rwin_vip_expiry", newExpiry);
  updateUI();
}

function unlockVipSuccess(hours, bonusCoins, msg) {
  activateVip(hours);
  if (bonusCoins > 0) addCoins(bonusCoins);
  alert(msg);
  const overlay = document.getElementById("rwin-vip-lock-screen");
  if (overlay) overlay.remove();
}

// Manual VIP Code Check (Agar Topmate Thank-You Page Par Code Likha Ho)
function redeemVipCode() {
  const input = prompt("Apna VIP Code dalein:");
  if (!input) return;
  if (input.trim().toUpperCase() === MANUAL_VIP_CODE) {
    unlockVipSuccess(720, 500, "VIP Code Verified! 30 Din ka VIP Pass aur 500 Coins unlock ho gaye 👑");
  } else {
    alert("Galat code hai. Kripya sahi VIP Code dalein.");
  }
}

// URL Triggers (?vip_token= aur ?ref=)
(function checkUrlTriggers() {
  const params = new URLSearchParams(window.location.search);

  if (params.get("vip_token") === VIP_SECRET_TOKEN) {
    activateVip(720);
    addCoins(500);
    window.history.replaceState({}, document.title, window.location.pathname);
    alert("Payment Verified! Aapka RWIN VIP Pass aur 500 Bonus Coins unlock ho gaye hain 👑");
  }

  const incomingRef = params.get("ref");
  if (incomingRef && incomingRef !== getMyRefCode() && !localStorage.getItem("rwin_ref_joined")) {
    localStorage.setItem("rwin_ref_joined", incomingRef);
    addCoins(100);
    window.history.replaceState({}, document.title, window.location.pathname);
  }
})();

// Refer & Earn 200 Coins + 1-Day Free VIP
function verifyPendingReferTask() {
  const pendingStart = parseInt(localStorage.getItem("rwin_refer_pending") || "0", 10);
  if (pendingStart && Date.now() - pendingStart >= 7000) {
    localStorage.removeItem("rwin_refer_pending");
    localStorage.setItem("rwin_refer200_time", Date.now());
    unlockVipSuccess(24, 200, "Badhai ho! +200 Coins aur 1-Day Free VIP (Saare 20 Games) unlock ho gaye! 👑");
  }
}

function startRefer200Task() {
  const lastClaim = parseInt(localStorage.getItem("rwin_refer200_time") || "0", 10);
  if (Date.now() - lastClaim < 24 * 60 * 60 * 1000 && isVipActive()) {
    alert("Aapka 1-Day VIP Pass pehle se active hai! 🔥");
    return;
  }

  const shareUrl = `${window.location.origin}/?ref=${getMyRefCode()}`;
  const shareText = `Bhai ye naya 20-in-1 Arcade try kar! Mere link se join karne par 100 Free Coins mil rahe hain 👉 ${shareUrl}`;

  if (navigator.clipboard) {
    navigator.clipboard.writeText(shareUrl).catch(() => {});
  }

  localStorage.setItem("rwin_refer_pending", Date.now().toString());
  const statusBtn = document.getElementById("refer-200-btn");
  if (statusBtn) statusBtn.innerText = "⏳ Share verify ho raha hai...";

  window.open(`https://wa.me/?text=${encodeURIComponent(shareText)}`, "_blank");
  setTimeout(verifyPendingReferTask, 8000);
}

document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") verifyPendingReferTask();
});
window.addEventListener("focus", verifyPendingReferTask);

// 18 Locked Games Guard + VIP Code Option
function enforceVipLockOnGame() {
  if (!window.RWIN_VIP_ONLY || isVipActive()) return;

  const lockDiv = document.createElement("div");
  lockDiv.id = "rwin-vip-lock-screen";
  lockDiv.style.cssText = `
    position:fixed; inset:0; background:rgba(8,10,18,0.96); z-index:999999;
    display:flex; flex-direction:column; align-items:center; justify-content:center;
    padding:20px; text-align:center; color:#fff; font-family:sans-serif;
  `;
  lockDiv.innerHTML = `
    <div style="max-width:360px; background:#141829; border:1px solid #2e3759; border-radius:16px; padding:24px;">
      <div style="font-size:40px; margin-bottom:8px;">👑</div>
      <h2 style="margin:0 0 8px; font-size:20px; color:#ffd700;">VIP Game Locked</h2>
      <p style="margin:0 0 18px; font-size:14px; color:#b8c1ec; line-height:1.5;">
        Ye game VIP members ke liye hai. Niche se unlock karein:
      </p>
      <button id="refer-200-btn" onclick="startRefer200Task()" style="
        width:100%; padding:12px; border:none; border-radius:10px; font-weight:bold;
        background:linear-gradient(90deg,#00c853,#00e676); color:#000; font-size:14px; cursor:pointer; margin-bottom:10px;
      ">🎁 Share & Earn 200 Coins + 1-Day Free VIP</button>
      <a href="${TOPMATE_PASS_URL}" style="
        display:block; width:100%; box-sizing:border-box; padding:12px; border-radius:10px;
        font-weight:bold; background:linear-gradient(90deg,#ff9800,#ffc107); color:#000;
        text-decoration:none; font-size:14px; margin-bottom:10px;
      ">⚡ Instant VIP Pass Unlock Karein</a>
      <button onclick="redeemVipCode()" style="
        width:100%; padding:10px; border:1px solid #4a5580; border-radius:10px;
        background:transparent; color:#ffd700; font-size:13px; cursor:pointer; margin-bottom:12px;
      ">🔑 Mere Paas VIP Code Hai</button>
      <a href="index.html" style="color:#8892b0; font-size:13px; text-decoration:underline;">← Free Games Par Wapas Jayein</a>
    </div>
  `;
  document.body.appendChild(lockDiv);
}

function updateUI() {
  const coinEl = document.getElementById("wallet-coins");
  if (coinEl) coinEl.innerText = getCoins();

  const refEl = document.getElementById("user-ref-code");
  if (refEl) refEl.innerText = getMyRefCode();

  const badgeEl = document.getElementById("vip-status-badge");
  if (badgeEl) {
    if (isVipActive()) {
      const exp = parseInt(localStorage.getItem("rwin_vip_expiry"), 10);
      const hrs = Math.max(1, Math.ceil((exp - Date.now()) / (1000 * 60 * 60)));
      badgeEl.innerText = `👑 VIP ACTIVE (${hrs}h bache hain)`;
    } else {
      badgeEl.innerText = "🔒 FREE PLAN (2/20 Games)";
    }
  }
}

window.addEventListener("DOMContentLoaded", () => {
  updateUI();
  enforceVipLockOnGame();
});

// === RWIN.SPACE MASTER VIP, ₹200 INSTALL TASK & TIME-LIMIT ENGINE ===
const RWIN_CONFIG = {
  topmateUrl: "https://topmate.io/ishu_ishu10/2436715",
  installTaskUrl: "https://rwin.space/?task_install_done=1", // Yahan apna actual task/install tracking link ya landing URL daal sakta hai
  vipToken: "RWIN_PRO_99",
  manualVipCode: "RWIN999",
  taskRewardHours: 24,       // Task complete hone par kitne ghante free VIP milega (time limit)
  taskRewardCoins: 200,      // ₹200 / 200 value unit per user task/install
  planHours: {
    9: 24,                   // ₹9 Starter Pass = 24 hrs
    99: 168,                 // ₹99 Weekly/Pro Pass = 7 days (168 hrs)
    499: 720                 // ₹499 Monthly Pass = 30 days (720 hrs)
  }
};

function getCoins() {
  return parseInt(localStorage.getItem("rwin_coins") || "0", 10);
}

function addCoins(amount) {
  const next = getCoins() + amount;
  localStorage.setItem("rwin_coins", next.toString());
  refreshVipUI();
  return next;
}

function getVipExpiry() {
  return parseInt(localStorage.getItem("rwin_vip_expiry") || "0", 10);
}

function isVipActive() {
  const exp = getVipExpiry();
  if (!exp) return false;
  if (Date.now() >= exp) {
    // Time limit khatam hote hi VIP status expire
    localStorage.removeItem("rwin_vip_expiry");
    localStorage.removeItem("rwin_vip_source");
    return false;
  }
  return true;
}

function grantVipAccess(hours, sourceLabel, bonusCoins = 0) {
  const currentExp = Math.max(Date.now(), getVipExpiry());
  const newExp = currentExp + hours * 60 * 60 * 1000;
  localStorage.setItem("rwin_vip_expiry", newExp.toString());
  localStorage.setItem("rwin_vip_source", sourceLabel);
  if (bonusCoins > 0) addCoins(bonusCoins);
  refreshVipUI();

  const overlay = document.getElementById("rwin-lock-modal");
  if (overlay) overlay.remove();
}

// ₹200 Per User Install / Task Start
function startInstallTask200() {
  localStorage.setItem("rwin_install_task_started_at", Date.now().toString());
  const btn = document.getElementById("rwin-task-btn");
  if (btn) btn.innerText = "⏳ Task / Install verify ho raha hai...";

  // Agar alag install/task link set kiya hai to open kare, warna 8 sec verification flow chalaye
  if (RWIN_CONFIG.installTaskUrl && !RWIN_CONFIG.installTaskUrl.includes("task_install_done=1")) {
    window.open(RWIN_CONFIG.installTaskUrl, "_blank");
  }

  setTimeout(() => {
    completeInstallTask200();
  }, 8000);
}

function completeInstallTask200() {
  const startedAt = parseInt(localStorage.getItem("rwin_install_task_started_at") || "0", 10);
  if (!startedAt) return;

  localStorage.removeItem("rwin_install_task_started_at");
  localStorage.setItem("rwin_last_200_task_time", Date.now().toString());

  grantVipAccess(
    RWIN_CONFIG.taskRewardHours,
    "FREE_TASK_200",
    RWIN_CONFIG.taskRewardCoins
  );
  alert(
    `Task Complete! ₹${RWIN_CONFIG.taskRewardCoins} task reward + ${RWIN_CONFIG.taskRewardHours} Ghante ki Free VIP Membership unlock ho gayi ✅`
  );
}

// URL Triggers (?vip_token= ya ?task_install_done=1)
(function handleUrlTriggers() {
  const params = new URLSearchParams(window.location.search);

  if (params.get("vip_token") === RWIN_CONFIG.vipToken) {
    grantVipAccess(RWIN_CONFIG.planHours[99], "PAID_PASS", 500);
    window.history.replaceState({}, document.title, window.location.pathname);
    alert("VIP Pass Active! Membership aur time limit unlock ho gayi 👑");
  }

  if (params.get("task_install_done") === "1") {
    localStorage.setItem("rwin_install_task_started_at", (Date.now() - 9000).toString());
    completeInstallTask200();
    window.history.replaceState({}, document.title, window.location.pathname);
  }
})();

// Manual VIP Code Check
function checkManualVipCode() {
  const code = prompt("Apna VIP Code dalein:");
  if (!code) return;
  if (code.trim().toUpperCase() === RWIN_CONFIG.manualVipCode) {
    grantVipAccess(RWIN_CONFIG.planHours[499], "VIP_CODE", 500);
    alert("VIP Code Verified! Membership unlock ho gayi ✅");
  } else {
    alert("Galat VIP Code hai.");
  }
}

function getRemainingTimeText() {
  if (!isVipActive()) return "Locked / Time Expired";
  const diffMs = Math.max(0, getVipExpiry() - Date.now());
  const totalMins = Math.ceil(diffMs / (1000 * 60));
  if (totalMins < 60) return `${totalMins} min bache hain`;
  const hrs = Math.floor(totalMins / 60);
  const mins = totalMins % 60;
  return `${hrs}h ${mins}m bache hain`;
}

// 18 Locked Games Guard (Membership Lock + Task Lock + Time Limit)
function applyGameLocks() {
  // Sirf un games par lock chalega jahan window.RWIN_LOCKED_GAME = true hai
  if (!window.RWIN_LOCKED_GAME) return;
  if (isVipActive()) return;

  if (document.getElementById("rwin-lock-modal")) return;

  const modal = document.createElement("div");
  modal.id = "rwin-lock-modal";
  modal.style.cssText = `
    position:fixed; inset:0; z-index:999999;
    background:rgba(6, 9, 18, 0.96); backdrop-filter:blur(6px);
    display:flex; align-items:center; justify-content:center;
    padding:16px; font-family:system-ui,-apple-system,sans-serif; color:#ffffff;
  `;

  modal.innerHTML = `
    <div style="width:100%; max-width:390px; background:#12172a; border:1px solid #2b355c; border-radius:18px; padding:22px; box-shadow:0 20px 50px rgba(0,0,0,0.65);">
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px;">
        <span style="font-size:12px; padding:4px 10px; border-radius:999px; background:#251c3d; color:#facc15; font-weight:700;">🔒 VIP & TASK LOCK</span>
        <span style="font-size:12px; color:#94a3b8;">⏱️ Time Limit Active</span>
      </div>

      <h2 style="margin:6px 0 6px; font-size:20px; font-weight:800; color:#fff;">Game Unlock Karein</h2>
      <p style="margin:0 0 16px; font-size:13px; color:#cbd5e1; line-height:1.45;">
        2 Free games open hain. Is game ke liye <b>Free Task (₹200)</b> complete karein ya kam price ka <b>VIP Pass</b> lein.
      </p>

      <button id="rwin-task-btn" onclick="startInstallTask200()" style="
        width:100%; padding:13px; border:none; border-radius:12px; cursor:pointer;
        background:linear-gradient(90deg,#10b981,#22c55e); color:#041309;
        font-weight:800; font-size:14px; margin-bottom:14px;
      ">
        ⚡ Free Task Complete Karein (₹200 + 24h Free VIP)
      </button>

      <div style="font-size:12px; color:#94a3b8; margin-bottom:8px; font-weight:700;">👑 Instant Membership (Time Limit Ke Saath):</div>
      <div style="display:grid; grid-template-columns:repeat(3,1fr); gap:8px; margin-bottom:12px;">
        <a href="${RWIN_CONFIG.topmateUrl}" style="text-align:center; padding:10px 6px; border-radius:10px; background:#1b2340; border:1px solid #334175; color:#fff; text-decoration:none;">
          <div style="font-weight:800; font-size:15px; color:#facc15;">₹9</div>
          <div style="font-size:11px; color:#cbd5e1;">24 Hrs</div>
        </a>
        <a href="${RWIN_CONFIG.topmateUrl}" style="text-align:center; padding:10px 6px; border-radius:10px; background:#1b2340; border:1px solid #334175; color:#fff; text-decoration:none;">
          <div style="font-weight:800; font-size:15px; color:#38bdf8;">₹99</div>
          <div style="font-size:11px; color:#cbd5e1;">7 Days</div>
        </a>
        <a href="${RWIN_CONFIG.topmateUrl}" style="text-align:center; padding:10px 6px; border-radius:10px; background:#1b2340; border:1px solid #334175; color:#fff; text-decoration:none;">
          <div style="font-weight:800; font-size:15px; color:#c084fc;">₹499</div>
          <div style="font-size:11px; color:#cbd5e1;">30 Days</div>
        </a>
      </div>

      <div style="display:flex; justify-content:space-between; align-items:center; gap:10px; margin-top:8px;">
        <button onclick="checkManualVipCode()" style="
          flex:1; padding:9px; border-radius:10px; border:1px solid #384473;
          background:transparent; color:#e2e8f0; font-size:12px; font-weight:600; cursor:pointer;
        ">🔑 VIP Code</button>
        <a href="index.html" style="
          flex:1; text-align:center; padding:9px; border-radius:10px; border:1px solid #262f4f;
          background:#0d1120; color:#94a3b8; font-size:12px; text-decoration:none;
        ">← Free Games</a>
      </div>
    </div>
  `;

  document.body.appendChild(modal);
}

function refreshVipUI() {
  const timerEl = document.getElementById("rwin-vip-timer");
  if (timerEl) timerEl.innerText = getRemainingTimeText();

  const coinsEl = document.getElementById("rwin-coins-count");
  if (coinsEl) coinsEl.innerText = getCoins().toString();
}

window.addEventListener("DOMContentLoaded", () => {
  refreshVipUI();
  applyGameLocks();
  // Har 30 second mein time limit check taaki expire hote hi lock active ho sake
  setInterval(() => {
    refreshVipUI();
    if (window.RWIN_LOCKED_GAME && !isVipActive() && !document.getElementById("rwin-lock-modal")) {
      applyGameLocks();
    }
  }, 30000);
});
    

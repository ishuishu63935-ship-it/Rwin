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

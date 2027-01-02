import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.12.5/firebase-auth.js";
import { doc, getDoc } from "https://www.gstatic.com/firebasejs/10.12.5/firebase-firestore.js";
import { auth, db } from "./firebase-app.js";

const cfg = window.RWIN_CONFIG || {};
const ads = cfg.ads || {};

function isGamePage() {
  return location.pathname.includes("/play/");
}

function expiryMs(value) {
  if (!value) return NaN;
  if (typeof value === "number") return value;
  if (typeof value.toMillis === "function") return value.toMillis();
  if (typeof value.seconds === "number") return value.seconds * 1000;
  return Date.parse(value);
}

function memberFrom(data) {
  if (!data) return false;
  const flag = data.membership === true || data.membership === "ACTIVE" || data.isVIP === true;
  if (!flag) return false;
  const ms = expiryMs(data.membershipExpiry || data.vipExpiry);
  return Number.isFinite(ms) && Date.now() < ms;
}

function cachedMember() {
  try {
    const cached = JSON.parse(localStorage.getItem("rwinGame") || "null");
    if (!cached?.membership) return false;
    return memberFrom({
      membership: true,
      membershipExpiry: cached.membershipExpiry
    });
  } catch (_) {
    return false;
  }
}

function waitForAuth() {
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

function loadScript(src, attrs = {}) {
  return new Promise((resolve) => {
    if (!src || document.querySelector(`script[src="${src}"]`)) {
      resolve();
      return;
    }
    const script = document.createElement("script");
    script.src = src;
    Object.entries(attrs).forEach(([key, value]) => script.setAttribute(key, value));
    script.onload = () => resolve();
    script.onerror = () => resolve();
    document.body.appendChild(script);
  });
}

function hideAdSlots() {
  document.querySelectorAll("#rwin-ad-slot, .ad-slot").forEach((el) => {
    el.innerHTML = "";
    el.classList.add("is-hidden");
  });
}

function mountBannerSlot() {
  let slot = document.getElementById("rwin-ad-slot");
  if (!slot) {
    slot = document.createElement("div");
    slot.id = "rwin-ad-slot";
    slot.className = "rwin-ad-slot";
    const anchor = document.querySelector(".site-footer, .rwin-game-footer-note");
    if (anchor && anchor.parentNode) anchor.parentNode.insertBefore(slot, anchor);
    else document.body.appendChild(slot);
  }
  slot.innerHTML = "";
  slot.classList.remove("is-hidden");
  slot.classList.add("is-live");

  const nativeWrap = document.createElement("div");
  nativeWrap.className = "rwin-ad-native";
  const nativeBox = document.createElement("div");
  nativeBox.id = ads.nativeContainerId;
  nativeWrap.appendChild(nativeBox);
  slot.appendChild(nativeWrap);

  const bannerWrap = document.createElement("div");
  bannerWrap.className = "rwin-ad-banner";
  slot.appendChild(bannerWrap);

  if (ads.smartlink) {
    const cta = document.createElement("a");
    cta.className = "rwin-ad-cta";
    cta.href = ads.smartlink;
    cta.target = "_blank";
    cta.rel = "noopener noreferrer sponsored";
    cta.textContent = "Sponsored offer";
    slot.appendChild(cta);
  }
  return bannerWrap;
}

async function loadBanner(bannerWrap) {
  if (!ads.bannerKey || !ads.bannerSrc) return;
  window.atOptions = {
    key: ads.bannerKey,
    format: "iframe",
    height: 50,
    width: 320,
    params: {}
  };
  const script = document.createElement("script");
  script.src = ads.bannerSrc;
  script.setAttribute("data-cfasync", "false");
  bannerWrap.appendChild(script);
}

export async function maybeLoadAds() {
  if (!ads.enabled) {
    hideAdSlots();
    return;
  }

  const user = await waitForAuth();
  if (user) {
    if (cachedMember()) {
      hideAdSlots();
      return;
    }
    try {
      const snap = await getDoc(doc(db, "users", user.uid));
      if (snap.exists() && memberFrom(snap.data())) {
        hideAdSlots();
        return;
      }
    } catch (err) {
      console.warn("Ad membership check failed", err);
    }
  }

  const bannerWrap = mountBannerSlot();
  await loadScript(ads.nativeSrc, { async: "true", "data-cfasync": "false", fetchpriority: "high" });
  await loadBanner(bannerWrap);

  if (!isGamePage()) {
    await loadScript(ads.popunderSrc, { "data-cfasync": "false" });
    await loadScript(ads.socialSrc, { "data-cfasync": "false" });
  }
}

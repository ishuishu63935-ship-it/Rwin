// ================================
// RWIN OFFICIAL FIREBASE V5 - HARDENED SYNC & DEVICE REGISTRY
// ================================

import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.5/firebase-app.js";
import {
  getAuth,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signOut,
  onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/10.12.5/firebase-auth.js";
import {
  getFirestore,
  doc,
  setDoc,
  getDoc,
  onSnapshot,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.12.5/firebase-firestore.js";
import {
  getDatabase,
  ref,
  set,
  onDisconnect
} from "https://www.gstatic.com/firebasejs/10.12.5/firebase-database.js";

const firebaseConfig = {
  apiKey: "AIzaSyAedMCjwyX8yB-zK4hc0RgQ0LaziUj_4io",
  authDomain: "rwin-e6021.firebaseapp.com",
  projectId: "rwin-e6021",
  storageBucket: "rwin-e6021.firebasestorage.app",
  messagingSenderId: "677090984731",
  appId: "1:677090984731:web:f35ddadf5cc931ee17c9be",
  databaseURL: "https://rwin-e6021-default-rtdb.firebaseio.com"
};

const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);
export const rtdb = getDatabase(app);

const emailInput = document.getElementById("email");
const passwordInput = document.getElementById("password");
const loginBtn = document.getElementById("loginBtn");
const signupBtn = document.getElementById("signupBtn");
const statusEl = document.getElementById("loginStatus");

let unsubscribeUserDoc = null;

// 🔒 HARDWARE / BROWSER FINGERPRINT
export function getDeviceId() {
  const parts = [
    navigator.userAgent || "",
    screen.width || 0,
    screen.height || 0,
    screen.colorDepth || 0,
    window.devicePixelRatio || 1,
    navigator.language || "",
    Intl.DateTimeFormat().resolvedOptions().timeZone || ""
  ];
  const raw = parts.join("|");
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;

  for (let i = 0; i < raw.length; i++) {
    const ch = raw.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 = (h2 * 31 + ch) >>> 0;
  }

  return `DEV_HW_${(h1 >>> 0).toString(16)}_${h2.toString(16)}`;
}

function setStatus(msg, isError = false) {
  if (!statusEl) return;
  statusEl.textContent = msg;
  statusEl.style.color = isError ? "#ff5c5c" : "#22c55e";
}

function saveLocalState(data) {
  const normalized = {
    email: data.email || "",
    balance: Number(data.balance ?? 0),
    xp: Number(data.xp ?? 0),
    level: Number(data.level ?? 1),
    membership: Boolean(data.membership),
    membershipPlan: data.membershipPlan || "Free",
    membershipExpiry: data.membershipExpiry || null,
    hasClaimedFreeCoins: Boolean(data.hasClaimedFreeCoins),
    history: Array.isArray(data.history) ? data.history.slice(-100) : []
  };
  localStorage.setItem("rwinGame", JSON.stringify(normalized));
  localStorage.setItem("rwinCloud", JSON.stringify(normalized));
  return normalized;
}

// 🔄 CLOUD SYNC FUNCTION (Safe merge + history cap)
window.syncRwinToCloud = async (gameData = {}) => {
  const user = auth.currentUser;
  if (!user) return false;

  try {
    const userRef = doc(db, "users", user.uid);
    const payload = {
      balance: Math.max(0, Number(gameData.balance ?? 0)),
      xp: Math.max(0, Number(gameData.xp ?? 0)),
      level: Math.max(1, Number(gameData.level ?? 1)),
      membership: Boolean(gameData.membership),
      membershipPlan: gameData.membershipPlan || "Free",
      membershipExpiry: gameData.membershipExpiry || null,
      history: Array.isArray(gameData.history) ? gameData.history.slice(-100) : [],
      deviceId: getDeviceId(),
      updatedAt: serverTimestamp()
    };

    await setDoc(userRef, payload, { merge: true });
    return true;
  } catch (err) {
    console.error("Cloud sync failed:", err);
    return false;
  }
};

// 🚪 LOGOUT HELPER
window.rwinLogout = async () => {
  if (unsubscribeUserDoc) {
    unsubscribeUserDoc();
    unsubscribeUserDoc = null;
  }
  await signOut(auth);
  localStorage.removeItem("rwinGame");
  localStorage.removeItem("rwinCloud");
  window.location.href = "index.html";
};

// 📡 PRESENCE + REALTIME FIRESTORE SYNC
onAuthStateChanged(auth, async (user) => {
  if (unsubscribeUserDoc) {
    unsubscribeUserDoc();
    unsubscribeUserDoc = null;
  }

  if (!user) return;

  try {
    // Realtime Database presence
    const presenceRef = ref(rtdb, `presence/${user.uid}`);
    await set(presenceRef, {
      online: true,
      deviceId: getDeviceId(),
      lastSeen: Date.now()
    });
    onDisconnect(presenceRef).set({
      online: false,
      deviceId: getDeviceId(),
      lastSeen: Date.now()
    });

    // Live Firestore listener
    const userRef = doc(db, "users", user.uid);
    unsubscribeUserDoc = onSnapshot(userRef, (snap) => {
      if (!snap.exists()) return;
      const normalized = saveLocalState(snap.data());
      if (typeof window.loadRwinFromCloud === "function") {
        window.loadRwinFromCloud(normalized);
      }
    });
  } catch (err) {
    console.error("Auth state sync error:", err);
  }
});

// 📝 SIGNUP
if (signupBtn) {
  signupBtn.addEventListener("click", async () => {
    const emailVal = emailInput?.value.trim() || "";
    const passwordVal = passwordInput?.value || "";

    if (!emailVal || passwordVal.length < 6) {
      alert("Please enter a valid email and password (min 6 characters).");
      return;
    }

    signupBtn.disabled = true;
    setStatus("Creating account...");

    try {
      const deviceId = getDeviceId();
      const deviceRef = doc(db, "device_registry", deviceId);

      // Auth user first (required if Firestore rules require request.auth != null)
      const userCredential = await createUserWithEmailAndPassword(auth, emailVal, passwordVal);
      const user = userCredential.user;

      let claimedBefore = false;
      try {
        const deviceDoc = await getDoc(deviceRef);
        claimedBefore = deviceDoc.exists();
      } catch (e) {
        console.warn("Device check skipped/limited:", e.message);
      }

      const initialBalance = claimedBefore ? 0 : 10000;
      const claimedCoins = !claimedBefore;

      if (claimedBefore) {
        alert("⚠️ Is device par FREE 10,000 coins pehle hi liye ja chuke hain! Account 0 coins se start hoga.");
      }

      const initialData = {
        uid: user.uid,
        email: user.email,
        balance: initialBalance,
        xp: 0,
        level: 1,
        membership: false,
        membershipPlan: "Free",
        membershipExpiry: null,
        hasClaimedFreeCoins: claimedCoins,
        deviceId,
        history: [],
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      };

      await setDoc(doc(db, "users", user.uid), initialData);

      if (!claimedBefore) {
        try {
          await setDoc(deviceRef, {
            claimed: true,
            claimedByUid: user.uid,
            claimedByEmail: user.email,
            createdAt: serverTimestamp()
          }, { merge: true });
        } catch (e) {
          console.warn("Device registry write failed:", e.message);
        }
      }

      saveLocalState(initialData);
      setStatus("✅ Account Created Successfully");
      alert("Welcome to RWIN 🎉");
      window.location.href = "home.html";
    } catch (error) {
      console.error(error);
      setStatus(error.message, true);
      alert(error.message);
    } finally {
      signupBtn.disabled = false;
    }
  });
}

// 🔐 LOGIN
if (loginBtn) {
  loginBtn.addEventListener("click", async () => {
    const emailVal = emailInput?.value.trim() || "";
    const passwordVal = passwordInput?.value || "";

    if (!emailVal || !passwordVal) {
      alert("Please enter email and password");
      return;
    }

    loginBtn.disabled = true;
    setStatus("Signing in...");

    try {
      const userCredential = await signInWithEmailAndPassword(auth, emailVal, passwordVal);
      const user = userCredential.user;

      const userDoc = await getDoc(doc(db, "users", user.uid));
      if (userDoc.exists()) {
        saveLocalState(userDoc.data());
      }

      setStatus("✅ Login Successful");
      alert("Welcome Back 😎");
      window.location.href = "home.html";
    } catch (error) {
      console.error(error);
      setStatus(error.message, true);
      alert(error.message);
    } finally {
      loginBtn.disabled = false;
    }
  });
}

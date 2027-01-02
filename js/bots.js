import { auth } from "./firebase-app.js";
import {
  ensureUserDoc,
  expiryMs,
  isMember,
  requireUser
} from "./rwin.js";

const cfg = window.RWIN_CONFIG || {};
const WORKER = String(cfg.workerUrl || "").replace(/\/$/, "");
const PERSONA_KEY = "rwin_bot_persona";
const MUTE_KEY = "rwin_bot_mute";
const HISTORY_KEY = "rwin_bot_history";

const state = {
  user: null,
  data: null,
  persona: localStorage.getItem(PERSONA_KEY) || "",
  muted: localStorage.getItem(MUTE_KEY) === "1",
  history: [],
  recorder: null,
  chunks: [],
  recording: false,
  liveRec: null,
  busy: false
};

function $(id) {
  return document.getElementById(id);
}

function setStatus(text) {
  const el = $("botStatus");
  if (el) el.textContent = text;
}

function historyStore() {
  try {
    return JSON.parse(sessionStorage.getItem(HISTORY_KEY) || "{}");
  } catch (_) {
    return {};
  }
}

function saveHistory() {
  const all = historyStore();
  all[state.persona] = state.history.slice(-16);
  sessionStorage.setItem(HISTORY_KEY, JSON.stringify(all));
}

function loadHistory() {
  const all = historyStore();
  state.history = Array.isArray(all[state.persona]) ? all[state.persona] : [];
}

function addBubble(text, kind) {
  const log = $("chatLog");
  if (!log) return;
  const bubble = document.createElement("div");
  bubble.className = `bubble ${kind}`;
  bubble.textContent = text;
  log.appendChild(bubble);
  log.scrollTop = log.scrollHeight;
}

function renderHistory() {
  const log = $("chatLog");
  if (!log) return;
  log.innerHTML = "";
  if (!state.history.length) {
    addBubble(state.persona === "naffy"
      ? "Hi, main Naffy. Dil ki baat, game tips, ya halki cricket/film chat — bolo."
      : "Hey, main Raij. Jo mann mein ho bol, game rules pooch, ya bas timepass kar.", "bot");
    return;
  }
  for (const turn of state.history) {
    addBubble(turn.content, turn.role === "user" ? "me" : "bot");
  }
}

function paintPersona() {
  document.querySelectorAll(".persona-card").forEach((card) => {
    card.classList.toggle("active", card.dataset.persona === state.persona);
  });
  const shell = $("chatShell");
  if (shell) shell.hidden = !state.persona;
}

function paintMute() {
  const btn = $("muteBtn");
  if (btn) btn.textContent = state.muted ? "Voice off" : "Voice on";
}

function trialDaysLeft(data) {
  const created = expiryMs(data?.createdAt);
  if (!Number.isFinite(created)) return null;
  const left = created + 7 * 24 * 60 * 60 * 1000 - Date.now();
  if (left <= 0) return 0;
  return Math.max(1, Math.ceil(left / (24 * 60 * 60 * 1000)));
}

function paintAccess(entitlement) {
  const badge = $("trialBadge");
  const upsell = $("upsellCard");
  const member = entitlement?.member ?? isMember(state.data);
  const days = entitlement?.trialDaysLeft ?? trialDaysLeft(state.data);
  const allowed = entitlement ? entitlement.allowed : (member || (days != null && days > 0) || days == null);
  if (badge) {
    if (member) badge.textContent = "Member chat";
    else if (days == null) badge.textContent = "Trial check";
    else if (days > 0) badge.textContent = `Trial · ${days} day${days === 1 ? "" : "s"} left`;
    else badge.textContent = "Trial ended";
  }
  if (upsell) upsell.classList.toggle("on", allowed === false);
  const composer = $("composer");
  if (composer) composer.querySelectorAll("button,textarea").forEach((el) => { el.disabled = allowed === false; });
}

function pickVoice(persona) {
  const voices = window.speechSynthesis ? speechSynthesis.getVoices() : [];
  if (!voices.length) return null;
  const score = (voice) => {
    const name = `${voice.name} ${voice.lang}`.toLowerCase();
    let n = 0;
    if (persona === "naffy") {
      if (/hi-in|hi_in/.test(name)) n += 8;
      if (/en-in|en_in/.test(name)) n += 6;
      if (/female|woman|heera|lekha|raveena|veena|samantha|karen|moira/.test(name)) n += 5;
      if (/male|man|ravi|david/.test(name)) n -= 4;
    } else {
      if (/male|man|ravi|david|daniel|alex|fred/.test(name)) n += 6;
      if (/female|woman|heera|samantha/.test(name)) n -= 4;
      if (/en-in|hi-in|en-gb|en-us/.test(name)) n += 2;
    }
    if (voice.default) n += 1;
    return n;
  };
  return voices.slice().sort((a, b) => score(b) - score(a))[0] || voices[0];
}

function speak(text) {
  if (state.muted || !window.speechSynthesis || !text) return;
  speechSynthesis.cancel();
  const utter = new SpeechSynthesisUtterance(text);
  const voice = pickVoice(state.persona);
  if (voice) utter.voice = voice;
  utter.lang = voice?.lang || "en-IN";
  utter.rate = 0.96;
  utter.pitch = state.persona === "raij" ? 0.8 : 1.05;
  speechSynthesis.speak(utter);
}

async function authHeaders() {
  const token = await auth.currentUser.getIdToken();
  return { Authorization: `Bearer ${token}` };
}

async function workerJson(path, options = {}) {
  const headers = { ...(await authHeaders()), ...(options.headers || {}) };
  const res = await fetch(`${WORKER}${path}`, { ...options, headers });
  const data = await res.json().catch(() => ({}));
  return { res, data };
}

async function refreshStatus() {
  if (!WORKER) return;
  try {
    const { res, data } = await workerJson("/bot/status");
    if (res.ok && data.entitlement) {
      paintAccess(data.entitlement);
      if (typeof data.remainingToday === "number") {
        setStatus(`Talk only · ${data.remainingToday} messages left today · 18+ demo`);
      }
    }
  } catch (_) {
    paintAccess(null);
  }
}

function setBusy(on) {
  state.busy = on;
  $("typingIndicator")?.classList.toggle("on", on);
  $("sendBtn") && ($("sendBtn").disabled = on);
}

async function sendText(text) {
  const message = String(text || "").trim();
  if (!message || state.busy || !state.persona) return;
  addBubble(message, "me");
  state.history.push({ role: "user", content: message });
  saveHistory();
  $("chatInput").value = "";
  setBusy(true);
  try {
    const { res, data } = await workerJson("/bot/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        persona: state.persona,
        message,
        history: state.history.slice(0, -1).slice(-8)
      })
    });
    if (res.status === 403) {
      paintAccess(data.entitlement || { allowed: false, member: false, trialDaysLeft: 0 });
      addBubble(data.error || "Membership needed to keep chatting.", "system");
      return;
    }
    if (!res.ok || !data.ok) throw new Error(data.error || "Chat failed");
    addBubble(data.reply, "bot");
    state.history.push({ role: "assistant", content: data.reply });
    saveHistory();
    speak(data.reply);
    paintAccess(data.entitlement);
    if (typeof data.remainingToday === "number") {
      setStatus(`Talk only · ${data.remainingToday} messages left today · 18+ demo`);
    }
  } catch (err) {
    addBubble(err.message || "Could not reach Raij/Naffy. Worker deploy may still be pending.", "system");
  } finally {
    setBusy(false);
  }
}

async function sendVoice(blob) {
  if (!blob || state.busy || !state.persona) return;
  setBusy(true);
  setStatus("Transcribing voice note...");
  try {
    const buffer = await blob.arrayBuffer();
    const bytes = new Uint8Array(buffer);
    let binary = "";
    bytes.forEach((b) => { binary += String.fromCharCode(b); });
    const { res, data } = await workerJson("/bot/voice", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        persona: state.persona,
        history: state.history.slice(-8),
        audioBase64: btoa(binary),
        mimeType: blob.type || "audio/webm"
      })
    });
    if (res.status === 403) {
      paintAccess(data.entitlement || { allowed: false });
      addBubble(data.error || "Membership needed to keep chatting.", "system");
      return;
    }
    if (!res.ok || !data.ok) throw new Error(data.error || "Voice chat failed");
    if (data.transcript) {
      addBubble(data.transcript, "me");
      state.history.push({ role: "user", content: data.transcript });
    }
    addBubble(data.reply, "bot");
    state.history.push({ role: "assistant", content: data.reply });
    saveHistory();
    speak(data.reply);
    paintAccess(data.entitlement);
  } catch (err) {
    addBubble(err.message || "Voice note failed.", "system");
  } finally {
    setBusy(false);
  }
}

async function toggleRecord() {
  const btn = $("voiceNoteBtn");
  if (state.recording && state.recorder) {
    state.recorder.stop();
    return;
  }
  if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
    setStatus("Voice notes need a browser with MediaRecorder. You can still type.");
    return;
  }
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  const mime = MediaRecorder.isTypeSupported("audio/webm") ? "audio/webm" : "";
  state.chunks = [];
  state.recorder = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
  state.recorder.ondataavailable = (event) => {
    if (event.data && event.data.size) state.chunks.push(event.data);
  };
  state.recorder.onstop = async () => {
    state.recording = false;
    btn?.classList.remove("recording");
    stream.getTracks().forEach((track) => track.stop());
    const blob = new Blob(state.chunks, { type: state.recorder.mimeType || "audio/webm" });
    await sendVoice(blob);
  };
  state.recorder.start();
  state.recording = true;
  btn?.classList.add("recording");
  setStatus("Recording... tap the dot again to send.");
}

function toggleLiveMic() {
  const Speech = window.SpeechRecognition || window.webkitSpeechRecognition;
  const btn = $("liveMicBtn");
  if (!Speech) {
    setStatus("Live mic is not supported here. Use the voice-note button or type.");
    return;
  }
  if (state.liveRec) {
    state.liveRec.stop();
    state.liveRec = null;
    btn?.classList.remove("recording");
    return;
  }
  const rec = new Speech();
  rec.lang = "hi-IN";
  rec.interimResults = false;
  rec.onresult = (event) => {
    const text = event.results?.[0]?.[0]?.transcript || "";
    if (text) sendText(text);
  };
  rec.onend = () => {
    state.liveRec = null;
    btn?.classList.remove("recording");
  };
  rec.onerror = () => setStatus("Live mic could not hear that. Try again or type.");
  state.liveRec = rec;
  btn?.classList.add("recording");
  rec.start();
  setStatus("Listening... speak now.");
}

function choosePersona(persona) {
  state.persona = persona;
  localStorage.setItem(PERSONA_KEY, persona);
  loadHistory();
  paintPersona();
  renderHistory();
}

async function boot() {
  const user = await requireUser();
  if (!user) return;
  document.documentElement.classList.remove("rwin-auth-pending");
  state.user = user;
  state.data = await ensureUserDoc(user);
  paintMute();
  paintAccess(null);
  paintPersona();
  if (state.persona) {
    loadHistory();
    renderHistory();
  }
  await refreshStatus();

  $("pickRaij")?.addEventListener("click", () => choosePersona("raij"));
  $("pickNaffy")?.addEventListener("click", () => choosePersona("naffy"));
  $("switchBtn")?.addEventListener("click", () => {
    $("chatShell").hidden = true;
    state.persona = "";
    paintPersona();
  });
  $("muteBtn")?.addEventListener("click", () => {
    state.muted = !state.muted;
    localStorage.setItem(MUTE_KEY, state.muted ? "1" : "0");
    if (state.muted) speechSynthesis?.cancel();
    paintMute();
  });
  $("composer")?.addEventListener("submit", (event) => {
    event.preventDefault();
    sendText($("chatInput")?.value || "");
  });
  $("voiceNoteBtn")?.addEventListener("click", () => {
    toggleRecord().catch((err) => setStatus(err.message || "Mic permission needed."));
  });
  $("liveMicBtn")?.addEventListener("click", toggleLiveMic);
  if (window.speechSynthesis) speechSynthesis.onvoiceschanged = () => {};
}

boot();

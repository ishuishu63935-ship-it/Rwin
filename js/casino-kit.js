/* Shared premium casino helpers for all 20 RWIN tables. Virtual coins only. */
(function () {
  if (window.RWIN_CASINO) return;

  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  let audioCtx = null;
  let soundOn = localStorage.getItem("rwin_sound") !== "off";

  function ctx() {
    if (!audioCtx && AudioCtx) audioCtx = new AudioCtx();
    return audioCtx;
  }

  function tone(freq, dur, type, vol) {
    if (!soundOn) return;
    try {
      const ac = ctx();
      if (!ac) return;
      const now = ac.currentTime;
      const osc = ac.createOscillator();
      const gain = ac.createGain();
      osc.type = type || "sine";
      osc.frequency.setValueAtTime(freq, now);
      gain.gain.setValueAtTime(vol || 0.08, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
      osc.connect(gain);
      gain.connect(ac.destination);
      osc.start(now);
      osc.stop(now + dur);
    } catch (_) {}
  }

  const sounds = {
    chip() { tone(720, 0.05, "triangle", 0.05); },
    card() { tone(420, 0.07, "square", 0.04); tone(280, 0.08, "sine", 0.03); },
    spin() { tone(240 + Math.random() * 180, 0.05, "sawtooth", 0.03); },
    dice() { tone(180, 0.08, "square", 0.05); tone(320, 0.06, "triangle", 0.04); },
    win() { tone(523, 0.12, "triangle", 0.1); setTimeout(() => tone(659, 0.12, "triangle", 0.1), 90); setTimeout(() => tone(784, 0.18, "triangle", 0.1), 180); },
    lose() { tone(196, 0.18, "sawtooth", 0.07); },
    cash() { tone(880, 0.1, "sine", 0.08); }
  };

  function ensureChrome() {
    if (document.getElementById("rwin-casino-modal")) return;
    const modal = document.createElement("div");
    modal.id = "rwin-casino-modal";
    modal.innerHTML = `
      <div class="rwin-casino-card">
        <div class="rwin-casino-icon" id="rwinCasinoIcon">🎰</div>
        <h3 id="rwinCasinoTitle">RESULT</h3>
        <p id="rwinCasinoMsg"></p>
        <button type="button" id="rwinCasinoOk">CONTINUE</button>
      </div>`;
    document.body.appendChild(modal);
    modal.addEventListener("click", (e) => {
      if (e.target === modal || e.target.id === "rwinCasinoOk") modal.classList.remove("open");
    });

    const soundBtn = document.createElement("button");
    soundBtn.type = "button";
    soundBtn.id = "rwin-sound-toggle";
    soundBtn.title = "Toggle sound";
    soundBtn.textContent = soundOn ? "🔊" : "🔇";
    soundBtn.addEventListener("click", () => {
      soundOn = !soundOn;
      localStorage.setItem("rwin_sound", soundOn ? "on" : "off");
      soundBtn.textContent = soundOn ? "🔊" : "🔇";
    });
    document.body.appendChild(soundBtn);
  }

  function showResult(message) {
    ensureChrome();
    const text = String(message || "");
    const win = /win|won|correct|jackpot|goal|cashed|🎉|🏆|✅/i.test(text);
    const lose = /lost|lose|wrong|no match|better luck|boom|💔/i.test(text);
    document.getElementById("rwinCasinoIcon").textContent = win ? "🏆" : lose ? "🎲" : "🎰";
    document.getElementById("rwinCasinoTitle").textContent = win ? "YOU WIN" : lose ? "ROUND OVER" : "TABLE UPDATE";
    document.getElementById("rwinCasinoMsg").textContent = text.replace(/₹\s?/g, "") + (/\bcoins\b/i.test(text) ? "" : "");
    document.getElementById("rwin-casino-modal").classList.add("open");
    if (win) sounds.win();
    else if (lose) sounds.lose();
    else sounds.chip();
  }

  const nativeAlert = window.alert.bind(window);
  window.alert = function casinoAlert(message) {
    try { showResult(message); } catch (_) { nativeAlert(message); }
  };

  function pipDice(value) {
    const n = Math.max(1, Math.min(6, Number(value) || 1));
    const map = {
      1: [5],
      2: [1, 9],
      3: [1, 5, 9],
      4: [1, 3, 7, 9],
      5: [1, 3, 5, 7, 9],
      6: [1, 3, 4, 6, 7, 9]
    };
    return `<div class="rwin-die" data-face="${n}">${[1,2,3,4,5,6,7,8,9].map((i) => `<span class="${map[n].includes(i) ? "pip" : ""}"></span>`).join("")}</div>`;
  }

  function upgradeDiceBoxes() {
    document.querySelectorAll(".dice-box").forEach((box) => {
      const raw = (box.textContent || "").trim();
      const num = parseInt(raw, 10);
      if (num >= 1 && num <= 6 && !box.querySelector(".rwin-die")) {
        box.innerHTML = pipDice(num);
      }
    });
  }

  const observer = new MutationObserver(() => upgradeDiceBoxes());
  document.addEventListener("DOMContentLoaded", () => {
    ensureChrome();
    observer.observe(document.body, { childList: true, subtree: true, characterData: true });
    upgradeDiceBoxes();
    document.body.classList.add("rwin-casino-table");
  });

  window.RWIN_CASINO = { sounds, showResult, pipDice, tone };
})();

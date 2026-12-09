/* ============================================================
   PERSONA — FIVE FACES. ONE MIND.
   Application logic: authentication, starfield, constellation
   diagram, dossier renderer, J.A. reveal sequence, audio.
   Vanilla JS — no build step. Works from file:// locally.
   ============================================================ */

"use strict";

/* ------------------------------------------------------------
   0. SAFE CONFIG ACCESS
   ------------------------------------------------------------ */
const CONFIG = (typeof ARCHIVE_CONFIG !== "undefined" && ARCHIVE_CONFIG)
  ? ARCHIVE_CONFIG
  : { audio: {}, users: [], owner: { name: "OWNER", code: "" } };

const CHARACTER_MAP = (typeof CHARACTERS !== "undefined" && CHARACTERS) ? CHARACTERS : {};
const JA_STAGE_DATA = (typeof JA_STAGES !== "undefined" && JA_STAGES) ? JA_STAGES : [];

const SESSION_KEY = "persona_session_v1";
const JA_STAGE_KEY = "persona_ja_stage_v1";
const SOUND_KEY = "persona_sound";

const reducedMotion = window.matchMedia &&
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/* ------------------------------------------------------------
   1. DOM REFERENCES
   ------------------------------------------------------------ */
const $ = (id) => document.getElementById(id);

const views = {
  login: $("view-login"),
  welcome: $("view-welcome"),
  archive: $("view-archive"),
  dossier: $("view-dossier")
};

const nobelInput = $("nobel-input");
const toggleEye = $("toggle-eye");
const loginSubmit = $("login-submit");
const loginFeedback = $("login-feedback");
const loginPanel = $("login-panel");
const soundToggle = $("sound-toggle");
const dimOverlay = $("cinematic-dim");
const toast = $("toast");
const sessionChip = $("session-chip");
const constellation = $("constellation");
const lineSvg = $("constellation-lines");
const dossierContent = $("dossier-content");
const dossierCode = $("dossier-code");
const jaFlash = $("ja-flash");

/* ------------------------------------------------------------
   2. SESSION STATE
   ------------------------------------------------------------ */
let session = null;
try {
  const raw = sessionStorage.getItem(SESSION_KEY);
  if (raw) session = JSON.parse(raw);
} catch (e) { session = null; }

function saveSession(data) {
  session = data;
  try { sessionStorage.setItem(SESSION_KEY, JSON.stringify(data)); } catch (e) {}
}

function authenticate(code) {
  code = (code || "").trim();
  if (!code) return null;

  if (CONFIG.owner && CONFIG.owner.code && code === String(CONFIG.owner.code)) {
    return { name: CONFIG.owner.name || "OWNER", owner: true };
  }
  const user = (CONFIG.users || []).find((u) => u && u.code && code === String(u.code));
  if (user) return { name: user.name, owner: false };
  return null;
}

/* ------------------------------------------------------------
   3. AUDIO ENGINE (graceful silence when files are missing)
   ------------------------------------------------------------ */
const audio = {
  enabled: false,
  ambient: $("audio-ambient"),
  click: $("audio-click"),
  ja: $("audio-ja"),
  missing: { ambient: false, click: false, ja: false },
  init() {
    try {
      this.enabled = localStorage.getItem(SOUND_KEY) === "on";
    } catch (e) { this.enabled = false; }

    const a = CONFIG.audio || {};
    this.ambient.volume = a.ambientVolume || 0.32;
    this.click.volume = a.clickVolume || 0.25;
    this.ja.volume = a.jaVolume || 0.5;

    this.ambient.addEventListener("error", () => { this.missing.ambient = true; });
    this.click.addEventListener("error", () => { this.missing.click = true; });
    this.ja.addEventListener("error", () => { this.missing.ja = true; });

    this.syncToggle();

    // Audio may only start after a user gesture.
    document.addEventListener("pointerdown", () => {
      if (this.enabled) this.playAmbient();
    }, { once: false });
  },
  syncToggle() {
    soundToggle.setAttribute("aria-checked", this.enabled ? "true" : "false");
    soundToggle.querySelector(".sound-label").textContent = this.enabled ? "SOUND ON" : "SOUND OFF";
  },
  toggle() {
    this.enabled = !this.enabled;
    try { localStorage.setItem(SOUND_KEY, this.enabled ? "on" : "off"); } catch (e) {}
    this.syncToggle();
    if (this.enabled) {
      this.playAmbient();
      this.playClick();
    } else {
      this.ambient.pause();
    }
  },
  playAmbient() {
    if (!this.enabled || this.missing.ambient) return;
    try {
      const p = this.ambient.play();
      if (p && p.catch) p.catch(() => {});
    } catch (e) {}
  },
  playClick() {
    if (!this.enabled || this.missing.click) return;
    try {
      this.click.currentTime = 0;
      const p = this.click.play();
      if (p && p.catch) p.catch(() => {});
    } catch (e) {}
  },
  playJA() {
    if (!this.enabled || this.missing.ja) return;
    try {
      this.ja.currentTime = 0;
      const p = this.ja.play();
      if (p && p.catch) p.catch(() => {});
    } catch (e) {}
  }
};

/* ------------------------------------------------------------
   4. STARFIELD — layered parallax canvas with independent twinkle
   ------------------------------------------------------------ */
const starfield = {
  canvas: null,
  ctx: null,
  stars: [],
  dpr: 1,
  w: 0,
  h: 0,
  layers: [
    { factor: 0.04, count: 90, rMin: 0.4, rMax: 0.9, base: 0.28, amp: 0.22, speedMin: 0.3, speedMax: 0.8 },
    { factor: 0.10, count: 60, rMin: 0.7, rMax: 1.3, base: 0.38, amp: 0.28, speedMin: 0.5, speedMax: 1.1 },
    { factor: 0.18, count: 34, rMin: 1.0, rMax: 1.8, base: 0.5,  amp: 0.32, speedMin: 0.7, speedMax: 1.5 }
  ],
  init() {
    this.canvas = $("starfield");
    this.ctx = this.canvas.getContext("2d");
    this.resize();
    window.addEventListener("resize", () => this.resize());
    if (reducedMotion) {
      this.drawStatic();
    } else {
      this.loop(0);
    }
  },
  resize() {
    this.dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    this.w = window.innerWidth;
    this.h = window.innerHeight;
    this.canvas.width = Math.floor(this.w * this.dpr);
    this.canvas.height = Math.floor(this.h * this.dpr);
    this.canvas.style.width = this.w + "px";
    this.canvas.style.height = this.h + "px";
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.buildStars();
    if (reducedMotion) this.drawStatic();
  },
  buildStars() {
    this.stars = [];
    const mobile = this.w < 640;
    this.layers.forEach((layer, li) => {
      const count = Math.round(layer.count * (mobile ? 0.62 : 1));
      for (let i = 0; i < count; i++) {
        this.stars.push({
          layer: li,
          x: Math.random() * this.w,
          y: Math.random() * this.h,
          r: layer.rMin + Math.random() * (layer.rMax - layer.rMin),
          phase: Math.random() * Math.PI * 2,
          speed: layer.speedMin + Math.random() * (layer.speedMax - layer.speedMin),
          bright: Math.random() < 0.08
        });
      }
    });
  },
  drawStatic() {
    const ctx = this.ctx;
    ctx.clearRect(0, 0, this.w, this.h);
    this.stars.forEach((s) => {
      const layer = this.layers[s.layer];
      ctx.globalAlpha = layer.base + 0.12;
      ctx.fillStyle = "#cfe0ff";
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      ctx.fill();
    });
    ctx.globalAlpha = 1;
  },
  loop(t) {
    const ctx = this.ctx;
    const scrollY = window.scrollY || 0;
    ctx.clearRect(0, 0, this.w, this.h);
    this.stars.forEach((s) => {
      const layer = this.layers[s.layer];
      const twinkle = layer.base + layer.amp * Math.sin(t * 0.001 * s.speed + s.phase);
      const yRaw = s.y + scrollY * layer.factor;
      const y = ((yRaw % (this.h + 40)) + (this.h + 40)) % (this.h + 40) - 20;
      ctx.globalAlpha = Math.max(0.05, Math.min(1, twinkle));
      ctx.fillStyle = s.bright ? "#e8f1ff" : "#b9cdf2";
      if (s.bright) {
        ctx.shadowBlur = 6;
        ctx.shadowColor = "rgba(180,210,255,0.7)";
      } else {
        ctx.shadowBlur = 0;
      }
      ctx.beginPath();
      ctx.arc(s.x, y, s.r, 0, Math.PI * 2);
      ctx.fill();
    });
    ctx.shadowBlur = 0;
    ctx.globalAlpha = 1;
    requestAnimationFrame((tt) => this.loop(tt));
  }
};

/* ------------------------------------------------------------
   5. VIEW MANAGER
   ------------------------------------------------------------ */
function showView(name) {
  Object.keys(views).forEach((key) => {
    views[key].classList.toggle("hidden", key !== name);
  });
  if (name === "archive") {
    requestAnimationFrame(() => drawLines());
  }
  window.scrollTo(0, 0);
}

function cinematicTo(callback) {
  dimOverlay.classList.add("active");
  setTimeout(() => {
    callback();
    setTimeout(() => dimOverlay.classList.remove("active"), 120);
  }, 380);
}

/* ------------------------------------------------------------
   6. LOGIN
   ------------------------------------------------------------ */
function initLogin() {
  loginSubmit.addEventListener("click", handleLogin);
  nobelInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") handleLogin();
  });

  toggleEye.addEventListener("click", () => {
    const revealed = nobelInput.type === "text";
    nobelInput.style.opacity = "0.15";
    setTimeout(() => {
      nobelInput.type = revealed ? "password" : "text";
      nobelInput.style.opacity = "1";
    }, 130);
    toggleEye.classList.toggle("revealed", !revealed);
    toggleEye.setAttribute("aria-pressed", revealed ? "false" : "true");
    nobelInput.focus();
  });
}

function handleLogin() {
  if (loginSubmit.classList.contains("loading")) return;

  audio.playClick();
  loginFeedback.className = "login-feedback";
  loginFeedback.textContent = "";
  loginSubmit.classList.add("loading");
  loginSubmit.disabled = true;

  setTimeout(() => {
    const result = authenticate(nobelInput.value);
    loginSubmit.classList.remove("loading");
    loginSubmit.disabled = false;

    if (!result) {
      loginPanel.classList.remove("shake");
      void loginPanel.offsetWidth; // restart animation
      loginPanel.classList.add("shake");
      loginFeedback.classList.add("denied");
      loginFeedback.textContent = "ACCESS DENIED — INVALID NOBEL SIGNATURE";
      nobelInput.value = "";
      nobelInput.focus();
      return;
    }

    loginFeedback.classList.add("granted");
    loginFeedback.textContent = "ACCESS GRANTED";
    saveSession(result);

    setTimeout(() => {
      showWelcome(result);
    }, 750);
  }, 1100);
}

/* ------------------------------------------------------------
   7. WELCOME SEQUENCE
   ------------------------------------------------------------ */
function showWelcome(result) {
  showView("welcome");
  $("welcome-granted").textContent = "ACCESS GRANTED";
  $("welcome-name").textContent = "WELCOME, " + result.name.toUpperCase() + ".";
  $("welcome-line").textContent = "Your presence has been acknowledged.";
  spawnWelcomeParticles();

  setTimeout(() => {
    enterArchive();
  }, 2700);
}

function spawnWelcomeParticles() {
  const host = $("welcome-particles");
  host.innerHTML = "";
  if (reducedMotion) return;
  const count = 26;
  for (let i = 0; i < count; i++) {
    const p = document.createElement("span");
    const angle = (Math.PI * 2 * i) / count + Math.random() * 0.5;
    const dist = 70 + Math.random() * 150;
    p.style.setProperty("--dx", Math.cos(angle) * dist + "px");
    p.style.setProperty("--dy", Math.sin(angle) * dist + "px");
    p.style.animationDelay = (Math.random() * 0.35) + "s";
    host.appendChild(p);
  }
}

function enterArchive() {
  sessionChip.textContent = "CLEARANCE: " + (session ? session.name.toUpperCase() : "—");
  showView("archive");
}

function logout() {
  audio.playClick();
  session = null;
  try {
    sessionStorage.removeItem(SESSION_KEY);
    sessionStorage.removeItem(JA_STAGE_KEY);
  } catch (e) {}
  document.body.classList.remove("ja-mode");
  sessionChip.textContent = "CLEARANCE: —";
  sessionChip.style.color = "";
  loginFeedback.className = "login-feedback";
  loginFeedback.textContent = "";
  nobelInput.value = "";
  showView("login");
  nobelInput.focus();
}

/* ------------------------------------------------------------
   8. CONSTELLATION DIAGRAM
   J.A. (top) connects DIRECTLY to all four children.
   No parent-child links between the four children.
   ------------------------------------------------------------ */
const ORB_LAYOUT = {
  desktop: {
    ja: { x: 50, y: 15 },
    soon: { x: 8, y: 63 },
    fd: { x: 23, y: 63 },
    oa: { x: 39, y: 63 },
    mm: { x: 61, y: 63 },
    ak: { x: 77, y: 63 }
  },
  mobile: {
    ja: { x: 50, y: 7 },
    soon: { x: 14, y: 40 },
    fd: { x: 44, y: 40 },
    oa: { x: 78, y: 40 },
    mm: { x: 30, y: 74 },
    ak: { x: 68, y: 74 }
  }
};

function applyOrbLayout() {
  const layout = window.innerWidth <= 900 ? ORB_LAYOUT.mobile : ORB_LAYOUT.desktop;
  Object.keys(layout).forEach((id) => {
    const orb = document.querySelector('.orb[data-id="' + id + '"]');
    if (!orb) return;
    orb.style.left = layout[id].x + "%";
    orb.style.top = layout[id].y + "%";
  });
}

function drawLines() {
  if (views.archive.classList.contains("hidden")) return;
  applyOrbLayout();

  const rect = constellation.getBoundingClientRect();
  lineSvg.setAttribute("viewBox", "0 0 " + rect.width + " " + rect.height);
  lineSvg.innerHTML = "";

  const jaOrb = document.querySelector('.orb[data-id="ja"]');
  if (!jaOrb) return;
  const jaCenter = orbCenter(jaOrb, rect);
  const jaR = jaOrb.offsetWidth / 2;

  // New "SOON" face flows out of F.D to its left.
  const soonOrb = document.querySelector('.orb[data-id="soon"]');
  const fdOrb = document.querySelector('.orb[data-id="fd"]');
  if (soonOrb && fdOrb) {
    const fc = orbCenter(fdOrb, rect);
    const fr = fdOrb.offsetWidth / 2;
    const sc = orbCenter(soonOrb, rect);
    const sr = soonOrb.offsetWidth / 2;
    const sd = "M " + (fc.x - fr * 0.85) + " " + fc.y +
               " C " + (fc.x - (fc.x - sc.x) * 0.5) + " " + fc.y +
               ", " + (sc.x + (fc.x - sc.x) * 0.5) + " " + sc.y +
               ", " + (sc.x + sr * 0.85) + " " + sc.y;
    const soonBase = document.createElementNS("http://www.w3.org/2000/svg", "path");
    soonBase.setAttribute("class", "line-base");
    soonBase.setAttribute("d", sd);
    lineSvg.appendChild(soonBase);
    const soonFlow = document.createElementNS("http://www.w3.org/2000/svg", "path");
    soonFlow.setAttribute("class", "line-flow teal");
    soonFlow.setAttribute("d", sd);
    lineSvg.appendChild(soonFlow);
  }

  const children = ["fd", "oa", "mm", "ak"];
  children.forEach((id) => {
    const orb = document.querySelector('.orb[data-id="' + id + '"]');
    if (!orb) return;
    const c = orbCenter(orb, rect);
    const r = orb.offsetWidth / 2;

    const sx = jaCenter.x;
    const sy = jaCenter.y - jaR * 0.85;
    const ex = c.x;
    const ey = c.y - r * 0.85;
    const c1y = sy + (ey - sy) * 0.45;
    const c2y = ey - (ey - sy) * 0.45;
    const d = "M " + sx + " " + sy +
              " C " + sx + " " + c1y + ", " + ex + " " + c2y + ", " + ex + " " + ey;

    const base = document.createElementNS("http://www.w3.org/2000/svg", "path");
    base.setAttribute("class", "line-base");
    base.setAttribute("d", d);
    lineSvg.appendChild(base);

    const flow = document.createElementNS("http://www.w3.org/2000/svg", "path");
    flow.setAttribute("class", "line-flow red");
    flow.setAttribute("d", d);
    lineSvg.appendChild(flow);
  });
}

function orbCenter(orb, containerRect) {
  const r = orb.getBoundingClientRect();
  return {
    x: r.left - containerRect.left + r.width / 2,
    y: r.top - containerRect.top + r.height / 2
  };
}

/* ------------------------------------------------------------
   9. AUTHOR-CODE LOCKS — SOON face & J.A.
   Codes are never stored in plain form: only their hashes live
   here, and they are never displayed in the UI. They are shared
   privately by the author (WhatsApp button inside the modal).
   ------------------------------------------------------------ */
const UNLOCK_KEY = "persona_unlock_v1";
const UNLOCKS = { soon: false, ja: false };
try { Object.assign(UNLOCKS, JSON.parse(localStorage.getItem(UNLOCK_KEY) || "{}")); } catch (e) {}

function codeHash(str) {
  let x = 7;
  for (let i = 0; i < str.length; i++) x = ((x * 31) + str.charCodeAt(i)) >>> 0;
  return x;
}
const HASH_SOON = 7974274; /* author code for the new face */
const HASH_JA = 8031657;   /* author code to unseal J.A.   */

function saveUnlocks() {
  try { localStorage.setItem(UNLOCK_KEY, JSON.stringify(UNLOCKS)); } catch (e) {}
}

function syncOrbLocks() {
  const soonOrb = document.querySelector('.orb[data-id="soon"]');
  const jaOrb = document.querySelector('.orb[data-id="ja"]');
  if (soonOrb) soonOrb.classList.toggle("is-locked", !UNLOCKS.soon);
  if (jaOrb) jaOrb.classList.toggle("is-locked", !UNLOCKS.ja);
}

const codeModal = {
  el: $("code-modal"),
  input: $("code-modal-input"),
  feedback: $("code-modal-feedback"),
  target: null,
  open(target) {
    this.target = target;
    const isSoon = target === "soon";
    $("code-modal-kicker").textContent = isSoon ? "EARLY ACCESS" : "RESTRICTED FILE";
    $("code-modal-title").textContent = isSoon ? "KARAKTER BARU" : "J.A — THE AUTHOR";
    $("code-modal-msg").innerHTML = isSoon
      ? "Karakter baru ini <b>sedang di garap</b>. Pengunjung bisa membuka akses awal dengan <b>kode author</b>."
      : "File J.A. <b>terkunci</b>. Hanya bisa dibuka dengan <b>kode author</b>.";
    this.input.value = "";
    this.setFeedback("", "");
    this.el.classList.remove("hidden");
    setTimeout(() => this.input.focus(), 60);
  },
  close() {
    this.el.classList.add("hidden");
    this.target = null;
  },
  setFeedback(err, ok) {
    this.feedback.className = "code-modal-feedback" + (err ? " error" : ok ? " ok" : "");
    this.feedback.textContent = err || ok || "";
  },
  submit() {
    if (!this.target) return;
    const expected = this.target === "soon" ? HASH_SOON : HASH_JA;
    if (codeHash(this.input.value.trim()) === expected) {
      UNLOCKS[this.target] = true;
      saveUnlocks();
      syncOrbLocks();
      drawLines();
      this.setFeedback("", this.target === "soon"
        ? "Akses awal terbuka — wajah baru bisa dibuka sekarang."
        : "J.A. telah terbuka.");
      audio.playClick();
      setTimeout(() => { this.close(); }, 900);
    } else {
      this.setFeedback("Kode salah. Kode author hanya dibagikan oleh author.", "");
      audio.playClick();
      this.input.value = "";
    }
  }
};

function initCodeModal() {
  $("code-submit").addEventListener("click", () => codeModal.submit());
  $("code-modal-close").addEventListener("click", () => codeModal.close());
  codeModal.input.addEventListener("keydown", (e) => {
    if (e.key === "Enter") codeModal.submit();
  });
  codeModal.el.addEventListener("click", (e) => {
    if (e.target === codeModal.el) codeModal.close();
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !codeModal.el.classList.contains("hidden")) codeModal.close();
  });
}

/* ------------------------------------------------------------
   10. CONSTELLATION ORBS
   ------------------------------------------------------------ */
function initOrbs() {
  document.querySelectorAll(".orb").forEach((orb) => {
    orb.addEventListener("click", () => {
      const id = orb.getAttribute("data-id");
      audio.playClick();
      if (id === "soon" && !UNLOCKS.soon) { codeModal.open("soon"); return; }
      if (id === "ja" && !UNLOCKS.ja) { codeModal.open("ja"); return; }
      openDossier(id);
    });
  });

  $("btn-back").addEventListener("click", () => {
    audio.playClick();
    exitDossier();
  });
}

function openDossier(id) {
  cinematicTo(() => {
    if (id === "ja") {
      renderJADossier();
    } else if (id === "soon") {
      renderSoonDossier();
    } else {
      renderCharacterDossier(CHARACTER_MAP[id]);
    }
    showView("dossier");
  });
}

/* Early-access dossier for the unlocked new face. */
function renderSoonDossier() {
  document.body.classList.remove("ja-mode");
  dossierCode.textContent = "SUBJECT ?? // EARLY ACCESS";

  dossierContent.innerHTML =
    '<div class="dossier-body">' +
      '<div class="portrait-col">' +
        '<div class="portrait soon-portrait"><span class="soon-mark">?</span></div>' +
        '<div class="portrait-caption">SUBJECT ?? // EARLY ACCESS</div>' +
      "</div>" +
      '<div class="dossier-info">' +
        '<span class="ja-stage-tag soon-tag">EARLY ACCESS // ACTIVE</span>' +
        '<h2 class="dossier-name" style="color:#8fe6dd">???</h2>' +
        '<p class="dossier-title" style="color:rgba(143,230,221,.75)">THE UNKNOWN</p>' +
        '<div class="dossier-meta">' +
          metaRow("STATUS", "IN DEVELOPMENT", "s-redacted") +
          metaRow("DESIGNATION", "REDACTED", "s-redacted") +
          metaRow("PERSONALITY", "UNKNOWN", "s-redacted") +
          metaRow("ARCHIVE ENTRY", "SUBJECT ?? // EARLY ACCESS") +
        "</div>" +
        '<div class="dossier-section-label">RECORD</div>' +
        '<div class="dossier-about">' +
          "<p>Karakter baru ini masih sedang di garap oleh author.</p>" +
          "<p>Akses awal sudah aktif untukmu — catatan lengkap akan muncul di sini begitu record-nya selesai ditulis.</p>" +
        "</div>" +
        '<div class="dossier-section-label">TRAITS</div>' +
        traitChips(["SOON", "UNKNOWN", "IN PROGRESS"]) +
      "</div>" +
    "</div>";
}

function exitDossier() {
  document.body.classList.remove("ja-mode");
  cinematicTo(() => showView("archive"));
}

function portraitBlock(ch) {
  return (
    '<div class="portrait-col">' +
      '<div class="portrait">' +
        '<img src="' + ch.image + '" alt="' + ch.code + ' portrait" onerror="this.style.display=\'none\'">' +
      "</div>" +
      '<div class="portrait-caption">' + ch.caption + "</div>" +
    "</div>"
  );
}

function metaRow(label, value, extraClass) {
  return (
    '<div class="meta-item">' +
      '<div class="meta-label">' + label + "</div>" +
      '<div class="meta-value">' + (extraClass
        ? '<span class="status-tag ' + extraClass + '">' + value + "</span>"
        : value) + "</div>" +
    "</div>"
  );
}

function traitChips(traits) {
  return '<div class="trait-chips">' +
    traits.map((t) => '<span class="trait-chip">' + t + "</span>").join("") +
    "</div>";
}

function renderCharacterDossier(ch) {
  if (!ch) return;
  document.body.classList.remove("ja-mode");
  dossierCode.textContent = ch.caption;

  const aboutHtml = ch.about.map((p) => "<p>" + p + "</p>").join("");

  dossierContent.innerHTML =
    '<div class="dossier-body">' +
      portraitBlock(ch) +
      '<div class="dossier-info">' +
        '<h2 class="dossier-name">' + ch.code + "</h2>" +
        '<p class="dossier-title">' + ch.title + "</p>" +
        '<div class="dossier-meta">' +
          metaRow("STATUS", ch.status, ch.statusClass) +
          metaRow("DESIGNATION", ch.designation) +
          metaRow("PERSONALITY", ch.personality) +
          metaRow("ARCHIVE ENTRY", ch.caption) +
        "</div>" +
        '<div class="dossier-section-label">RECORD</div>' +
        '<div class="dossier-about">' + aboutHtml + "</div>" +
        '<div class="dossier-section-label">TRAITS</div>' +
        traitChips(ch.traits) +
      "</div>" +
    "</div>";
}

/* ------------------------------------------------------------
   11. J.A. REVEAL SEQUENCE (unlocked with the author code)
   Stages 1–5 are denial layers; stage 6 is the final reveal.
   ------------------------------------------------------------ */
function getJAStageIndex() {
  let idx = 0;
  try { idx = parseInt(sessionStorage.getItem(JA_STAGE_KEY) || "0", 10) || 0; } catch (e) { idx = 0; }
  return Math.max(0, Math.min(JA_STAGE_DATA.length - 1, idx));
}

function setJAStageIndex(idx) {
  try { sessionStorage.setItem(JA_STAGE_KEY, String(idx)); } catch (e) {}
}

function renderJADossier() {
  document.body.classList.add("ja-mode");
  dossierCode.textContent = CHARACTER_MAP.ja.caption;

  // Dramatic entry effects for the owner only.
  jaFlash.classList.remove("active");
  void jaFlash.offsetWidth;
  jaFlash.classList.add("active");
  audio.playJA();

  const idx = getJAStageIndex();
  const stage = JA_STAGE_DATA[idx];

  if (stage.final) {
    renderJAFinal(stage);
    return;
  }

  const aboutHtml = stage.about.map((p) => "<p>" + p + "</p>").join("");

  dossierContent.innerHTML =
    '<div class="dossier-body">' +
      '<div class="portrait-col">' +
        '<div class="portrait" style="border-color:rgba(224,69,95,.35)"></div>' +
        '<div class="portrait-caption">' + CHARACTER_MAP.ja.caption + "</div>" +
      "</div>" +
      '<div class="dossier-info">' +
        '<span class="ja-stage-tag">CLEARANCE ATTEMPT ' + (idx + 1) + " / " + JA_STAGE_DATA.length + "</span>" +
        '<h2 class="dossier-name" style="color:#f0c9d1">J.A</h2>' +
        '<p class="dossier-title" style="color:rgba(224,138,151,.8)">THE AUTHOR</p>' +
        '<div class="dossier-meta">' +
          metaRow("STATUS", stage.status, "s-redacted") +
          metaRow("DESIGNATION", stage.designation, "s-redacted") +
          metaRow("PERSONALITY", stage.personality, "s-redacted") +
          metaRow("ARCHIVE ENTRY", CHARACTER_MAP.ja.caption) +
        "</div>" +
        '<div class="dossier-section-label">RECORD</div>' +
        '<div class="dossier-about">' + aboutHtml + "</div>" +
        '<div class="dossier-section-label">TRAITS</div>' +
        traitChips(stage.traits) +
        '<button class="ja-retry" id="ja-retry" type="button">RETRY ACCESS // ATTEMPT ' + (idx + 2) + "</button>" +
      "</div>" +
    "</div>";

  $("ja-retry").addEventListener("click", () => {
    audio.playClick();
    setJAStageIndex(idx + 1);
    jaFlash.classList.remove("active");
    void jaFlash.offsetWidth;
    jaFlash.classList.add("active");
    audio.playJA();
    renderJADossier();
  });
}

function renderJAFinal(stage) {
  const aboutHtml = stage.about.map((p) => "<p>" + p + "</p>").join("");
  const closingHtml = stage.closing.map((line) => "<p>" + line + "</p>").join("");

  dossierContent.innerHTML =
    '<div class="dossier-body ja-final-reveal">' +
      '<div class="portrait-col">' +
        '<div class="portrait" style="border-color:rgba(224,69,95,.45)">' +
          '<img src="' + CHARACTER_MAP.ja.image + '" alt="J.A portrait" onerror="this.style.display=\'none\'">' +
        "</div>" +
        '<div class="portrait-caption">' + CHARACTER_MAP.ja.caption + "</div>" +
      "</div>" +
      '<div class="dossier-info">' +
        '<span class="ja-stage-tag">FINAL RECORD // UNSEALED</span>' +
        '<h2 class="dossier-name" style="color:#f0c9d1">' + stage.title + "</h2>" +
        '<p class="dossier-title" style="color:rgba(224,138,151,.8)">NOT A PERSONA — THE CREATOR</p>' +
        '<div class="dossier-meta">' +
          metaRow("STATUS", stage.status, "s-redacted") +
          metaRow("DESIGNATION", stage.designation, "s-redacted") +
          metaRow("PERSONALITY", stage.personality) +
          metaRow("ARCHIVE ENTRY", CHARACTER_MAP.ja.caption) +
        "</div>" +
        '<div class="dossier-section-label">RECORD</div>' +
        '<div class="dossier-about">' + aboutHtml + "</div>" +
        '<div class="dossier-section-label">TRAITS</div>' +
        traitChips(stage.traits) +
        '<p class="reveal-line">' + stage.revealLine + "</p>" +
        '<div class="closing-lines">' + closingHtml + "</div>" +
      "</div>" +
    "</div>";
}

/* ------------------------------------------------------------
   11. TOAST
   ------------------------------------------------------------ */
let toastTimer = null;
function showToast(message) {
  toast.textContent = message;
  toast.classList.remove("hidden");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.add("hidden"), 3200);
}

/* ------------------------------------------------------------
   12. INIT
   ------------------------------------------------------------ */
function init() {
  audio.init();
  starfield.init();
  initLogin();
  initOrbs();
  initCodeModal();
  syncOrbLocks();

  soundToggle.addEventListener("click", () => audio.toggle());
  $("btn-logout").addEventListener("click", logout);

  window.addEventListener("resize", () => {
    applyOrbLayout();
    drawLines();
  });
  window.addEventListener("orientationchange", () => {
    setTimeout(() => drawLines(), 250);
  });
  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(() => drawLines());
  }

  if (session && session.name) {
    enterArchive();
  } else {
    showView("login");
    nobelInput.focus();
  }
}

document.addEventListener("DOMContentLoaded", init);

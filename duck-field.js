// ═════════════════════════════════════════════════════════
// DUCKS — main application logic
// ═════════════════════════════════════════════════════════

import {
  onDucksChanged, addDuckToDatabase, validateUniqueness,
  recordWinner, onWinnersChanged,
  broadcastPosition, onPositionsChanged,
  broadcastStats, onStatsChanged,
  broadcastInteraction, onInteractionsChanged,
  setFightState, updateBorderPct, onFightStateChanged,
  castVote, clearVotes, onVotesChanged,
  addToTotals, onTotalsChanged,
  registerPresence, updateHeartbeat, onPresenceChanged,
  broadcastFightStat, clearFightStats, onFightStatsChanged,
  initDivision,
} from "./duck-field-firebase.js";
import {
  VALID_TEAMS, TEAM_COLORS,
  ELEMENTARY_VALID_TEAMS, ELEMENTARY_TEAM_COLORS,
} from "./duck-field-teams.js";

// ═════════════════════════════════════════════════════════
// CONFIG
// ═════════════════════════════════════════════════════════
const DUCK_SKINS = [
  { id: "default", src: "duck-field-skin.png", label: "Default" },
];

// To enable the tophat, add:
// { id:"tophat", src:"duck-field-tophat.png", label:"Tophat",
//   x:-2, y:-18, width:32, height:20 }
const DUCK_ACCESSORIES = [];

const FIGHT_START_PW = "08412";
const FIGHT_STOP_PW  = "05821";
const TREE_SRC       = "duck-field-tree.png";

const NAME_MAX_LEN = 20;
const BANNED_NAMES = [];

// Stats / XP
const GAIN         = { xp: 5, damage: 0.04, defense: 0.012 };
const XP_PER_LEVEL = 60;
const MAX_LEVEL    = 50;
const MAX_DEFENSE  = 5;
const BASE_HP      = 100;
const HP_PER_LEVEL = 15;

// Movement / fight
const WANDER_TRANS     = 3.0;  // seconds per wander step
const WANDER_WAIT      = 2500; // ms between wander steps
const FIGHT_COOLDOWN   = 1200; // ms between repeat fights for same pair
const BORDER_MAX_PCT   = 40;   // how far arena can shrink (% per side)
const BORDER_STEP_BASE = 0.1;  // base % shrink per tick
const LUNGE_PROB_BASE  = 0.1;  // base chance a duck lunges during fight
const COLLISION_DIST   = 3.5;  // % of field — collision radius

// Profile image resize — keeps Firebase payload small
const PROFILE_IMG_MAX  = 256;
const PROFILE_IMG_QUAL = 0.82;

// Presence / host election
const HEARTBEAT_MS = 4000;
const HOST_TIMEOUT = 10000;

// Winner popup lifetime — aligned with fight-state-flip delay
const WINNER_POPUP_MS = 8000;

// Minimum ducks required to trigger winner detection
const MIN_FIGHT_DUCKS = 2;

const INTERACTIONS = [
  { type: "greet", emote: "👋", prob: 0.35 },
  { type: "chase", emote: "🏃", prob: 0.20 },
  { type: "dance", emote: "💃", prob: 0.20 },
  { type: "sleep", emote: "💤", prob: 0.15 },
  { type: "heart", emote: "❤️", prob: 0.10 },
];

// ═════════════════════════════════════════════════════════
// STATE
// ═════════════════════════════════════════════════════════
const TAB_ID = `tab_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

let activeValidTeams = VALID_TEAMS;
let activeTeamColors = TEAM_COLORS;

let currentDivision   = null;
let listenersAttached = false;

let liveDucks        = [];
let myTeam           = null;
let allPositions     = {};
let allStats         = {};
let globalTotals     = {};
let globalFightStats = {};

let fightModeActive = false;
let winnerDeclared  = false;
let showdownShown   = false;
let currentBorderPct = 0;

let fightCheckInterval = null;
let borderInterval     = null;

let voteTeams   = [];
let myVotedTeam = null;

const wanderTimers  = {};
const lastFightTime = {};
const duckMotion    = {}; // { fromX, fromY, toX, toY, startedAt, duration }

// Bounded map; purged periodically so it doesn't grow forever
const seenInteractions = new Map();

// Host election
let amHost = false;
let presenceTabs = [];
let heartbeatInterval = null;

// Registration form state
let selectedSkin        = DUCK_SKINS[0]?.id ?? null;
let selectedAccessory   = null;
let pendingProfileImage = null;

// ═════════════════════════════════════════════════════════
// UTILITIES
// ═════════════════════════════════════════════════════════

/** HTML-escape a user-provided string before injecting into innerHTML. */
function esc(s) {
  if (s == null) return "";
  return String(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function hexToRgb(hex) {
  const m = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex || "");
  return m
    ? `${parseInt(m[1], 16)},${parseInt(m[2], 16)},${parseInt(m[3], 16)}`
    : "245,200,66";
}

const $ = (id) => document.getElementById(id);

function openModal(id)  { const el = $(id); if (el) el.style.display = "flex"; }
function closeModal(id) { const el = $(id); if (el) el.style.display = "none"; }

/** Shared normalize-and-score logic used by rank strip and leaderboard. */
function computeOverallRanking(rows) {
  if (!rows.length) return [];
  const normKey = (arr, key) => {
    const mx = Math.max(...arr.map(r => r[key]), 1);
    return arr.map(r => ({ ...r, [key + "_n"]: r[key] / mx }));
  };
  let r = normKey(rows, "kills");
  r = normKey(r, "damage");
  r = normKey(r, "health");
  r = normKey(r, "level");
  r.forEach(row => {
    row.score = row.kills_n * 0.4
              + row.damage_n * 0.35
              + row.health_n * 0.15
              + row.level_n  * 0.10;
  });
  r.sort((a, b) => b.score - a.score);
  return r;
}

/** Sync walk-cycle animation on a duck wrapper based on movement direction. */
function applyWaddle(el, movingRight) {
  if (!el) return;
  const wrapper = el.querySelector(".duck-wrapper");
  const body    = el.querySelector(".duck-body");
  const acc     = el.querySelector(".duck-accessory");
  const img     = el.querySelector(".duck-body img");
  if (!wrapper) return;
  wrapper.style.transform = movingRight ? "scaleX(-1)" : "scaleX(1)";
  wrapper.style.animation = "";
  if (body) body.style.animation = "waddle 0.55s ease-in-out infinite";
  if (acc)  acc.style.animation  = "waddle 0.55s ease-in-out infinite";
  if (img) { img.style.transform = ""; img.style.animation = ""; }
}

// ═════════════════════════════════════════════════════════
// SIZING / SCENE
// ═════════════════════════════════════════════════════════
function getDuckSize(n) {
  if (n <=  2) return 52;
  if (n <=  4) return 44;
  if (n <=  8) return 36;
  if (n <= 14) return 28;
  return 22;
}

function applyDuckSizes() {
  const sz = getDuckSize(liveDucks.length);
  document.querySelectorAll(".duck-sprite").forEach(el => {
    const w   = el.querySelector(".duck-wrapper");
    const img = el.querySelector(".duck-body img");
    const bar = el.querySelector(".duck-stats-bar");
    if (w)   { w.style.width = sz + "px"; w.style.height = sz + "px"; }
    if (img) { img.style.width = sz + "px"; img.style.height = sz + "px"; }
    if (bar) { bar.style.width = sz + "px"; }
  });
}

function updatePondSize() {
  const pond = $("pond-img"); if (!pond) return;
  const vw = window.innerWidth;
  const pct = Math.max(10, Math.min(18, 10 + (vw - 320) / (1920 - 320) * 8));
  pond.style.width = pct + "vw";
}

function buildTrees() {
  const c = $("tree-border"); if (!c) return;
  c.innerHTML = "";
  const W = window.innerWidth, H = window.innerHeight;
  const sz  = Math.max(28, Math.min(56, Math.round(W * 0.038)));
  const gap = sz * 0.72;
  const positions = [];
  for (let x = 0; x < W; x += gap) positions.push({ left: x, top: -6 });
  for (let x = 0; x < W; x += gap) positions.push({ left: x, top: H - sz + 40 });
  for (let y = gap; y < H - gap; y += gap) {
    positions.push({ left: -6, top: y });
    positions.push({ left: W - sz + 6, top: y });
  }
  positions.forEach(({ left, top }) => {
    const el = document.createElement("div");
    el.className = "tree";
    el.style.left   = left + "px";
    el.style.top    = top + "px";
    el.style.width  = sz + "px";
    el.style.height = sz + "px";
    const s = (1.1 + Math.random() * 2.2).toFixed(2);
    el.style.transform = `scale(${s})`;
    el.style.transformOrigin = "bottom center";
    el.innerHTML = `<img src="${TREE_SRC}" alt=""/>`;
    c.appendChild(el);
  });
  updatePondSize();
}

function buildFireflies() {
  $("firefly-layer")?.remove();
  const layer = document.createElement("div");
  layer.id = "firefly-layer";
  $("field-screen").appendChild(layer);

  const COUNT = 38;
  for (let i = 0; i < COUNT; i++) {
    const f = document.createElement("div");
    f.className = "firefly";
    const x = 5 + Math.random() * 90;
    const y = 8 + Math.random() * 80;
    const driftDur  = (6   + Math.random() * 10 ).toFixed(2);
    const glowDur   = (1.4 + Math.random() * 2.2).toFixed(2);
    const glowDelay = (Math.random() * 4).toFixed(2);
    const driftDx   = ((Math.random() - 0.5) * 18).toFixed(1);
    const driftDy   = ((Math.random() - 0.5) * 14).toFixed(1);
    const size      = (2.5 + Math.random() * 2).toFixed(1);
    f.style.cssText = `
      left:${x}%;top:${y}%;
      width:${size}px;height:${size}px;
      --dx:${driftDx}px;--dy:${driftDy}px;
      animation:
        fireflyDrift ${driftDur}s ease-in-out ${(Math.random()*6).toFixed(2)}s infinite alternate,
        fireflyGlow  ${glowDur}s ease-in-out  ${glowDelay}s infinite;
    `;
    layer.appendChild(f);
  }
}

// ═════════════════════════════════════════════════════════
// STATS
// ═════════════════════════════════════════════════════════
function defaultStats() {
  return { level: 1, xp: 0, maxHealth: BASE_HP, health: BASE_HP, damage: 10, defense: 0, ko: false };
}
function getStats(team) { return allStats[team] || defaultStats(); }

function updateStatsDisplay(team) {
  const el = $(`duck-${team}`); if (!el) return;
  const s = getStats(team);
  const fill = el.querySelector(".hp-bar-fill");
  const lvl  = el.querySelector(".duck-level");
  if (fill) {
    const p = Math.max(0, (s.health / s.maxHealth) * 100);
    fill.style.width      = p + "%";
    fill.style.background = p > 50 ? "#4cde6a" : p > 25 ? "#f0c040" : "#e84040";
  }
  if (lvl) lvl.textContent = `Lv${s.level}`;
}

function showLevelUp(team) {
  const el = $(`duck-${team}`); if (!el) return;
  const b = document.createElement("div");
  b.className = "levelup-badge";
  b.textContent = "✨ LEVEL UP!";
  el.appendChild(b);
  setTimeout(() => b.remove(), 1800);
}

/** Host-only per-tick stat update. */
async function tickStats(team) {
  const s = { ...getStats(team) };
  if (s.ko || s.level >= MAX_LEVEL) return;
  s.xp      += GAIN.xp;
  s.damage  += GAIN.damage;
  s.defense  = Math.min(MAX_DEFENSE, s.defense + GAIN.defense);
  if (s.xp >= s.level * XP_PER_LEVEL && s.level < MAX_LEVEL) {
    s.xp       -= s.level * XP_PER_LEVEL;
    s.level     = Math.min(MAX_LEVEL, s.level + 1);
    s.maxHealth += HP_PER_LEVEL;
    s.health    = s.maxHealth;
    showLevelUp(team);
  }
  await broadcastStats(team, s);
}

async function applyInteractionXP(team) {
  const s = { ...getStats(team) };
  if (s.ko || s.level >= MAX_LEVEL) return;
  s.xp += 15;
  if (s.xp >= s.level * XP_PER_LEVEL && s.level < MAX_LEVEL) {
    s.xp       -= s.level * XP_PER_LEVEL;
    s.level     = Math.min(MAX_LEVEL, s.level + 1);
    s.maxHealth += HP_PER_LEVEL;
    s.health    = s.maxHealth;
    showLevelUp(team);
  }
  await broadcastStats(team, s);
}

// ═════════════════════════════════════════════════════════
// HOST ELECTION
// Oldest live tab is the host. It drives ALL duck movement &
// stat ticking. If it disconnects, Firebase removes its
// presence entry and the next tab becomes host automatically.
// ═════════════════════════════════════════════════════════
function electHost(tabs) {
  presenceTabs = tabs;
  const wasHost = amHost;

  const now = Date.now();
  const alive = tabs.filter(t => now - (t.lastSeen || t.joinedAt) < HOST_TIMEOUT);

  if (!alive.length) { amHost = false; return; }

  amHost = (alive[0].tabId === TAB_ID);

  if (amHost && !wasHost) {
    console.log("[host] This tab is now the host");
    startHostLoop();
  } else if (!amHost && wasHost) {
    console.log("[host] Lost host status");
    stopHostLoop();
  }
}

function startHostLoop() {
  Object.keys(wanderTimers).forEach(team => {
    clearTimeout(wanderTimers[team]);
    delete wanderTimers[team];
  });
  liveDucks.forEach(duck => {
    if (!wanderTimers[duck.team]) startWander(duck.team);
  });
}

function stopHostLoop() {
  Object.keys(wanderTimers).forEach(team => {
    clearTimeout(wanderTimers[team]);
    delete wanderTimers[team];
  });
}

// ═════════════════════════════════════════════════════════
// INIT
// ═════════════════════════════════════════════════════════
function setup() {
  // Division picker
  $("div-elementary").addEventListener("click", () => chooseDivision("elementary"));
  $("div-middle").addEventListener("click",     () => chooseDivision("middle"));

  // Going back needs a clean slate — once listeners are up, reload to detach
  // everything cleanly rather than stacking duplicates on re-subscribe.
  $("back-to-division").addEventListener("click", () => {
    if (listenersAttached) { location.reload(); return; }
    $("registration-screen").style.display = "none";
    $("division-screen").style.display     = "flex";
  });

  // Name char counter
  const nameInput = $("name-input");
  const charCount = $("name-char-count");
  nameInput.addEventListener("input", () => {
    const len = nameInput.value.length;
    charCount.textContent = `${len} / ${NAME_MAX_LEN}`;
    charCount.style.color =
      len >= NAME_MAX_LEN        ? "#e05555"
    : len >= NAME_MAX_LEN * 0.8  ? "#f0c040"
    :                              "#555";
  });

  buildSkinPicker();
  buildAccessoryPicker();

  $("submit-btn").addEventListener("click",         handleSubmit);
  $("profile-upload").addEventListener("change",    handleImageUpload);
  $("popup-close-btn").addEventListener("click",    closePopupDirect);
  $("duck-popup").addEventListener("click",         e => { if (e.target === e.currentTarget) closePopupDirect(); });
  $("fight-btn").addEventListener("click",          handleFightStop);
  $("fight-start-btn").addEventListener("click",    handleFightStart);
  $("vote-btn").addEventListener("click",           () => openModal("vote-modal"));
  $("lb-btn").addEventListener("click",             openLbModal);
  $("vote-modal-close").addEventListener("click",   () => closeModal("vote-modal"));
  $("lb-modal-close").addEventListener("click",     () => closeModal("lb-modal"));
  $("vote-submit-btn").addEventListener("click",    handleVote);
  $("vote-modal").addEventListener("click",         e => { if (e.target === e.currentTarget) closeModal("vote-modal"); });
  $("lb-modal").addEventListener("click",           e => { if (e.target === e.currentTarget) closeModal("lb-modal"); });

  window.addEventListener("resize", () => {
    if ($("field-screen").style.display === "block") {
      buildTrees();
      buildFireflies();
    }
  });

  // Periodic cleanup: drop seenInteractions entries older than 30s
  setInterval(() => {
    const cutoff = Date.now() - 30000;
    for (const [ts] of seenInteractions) {
      if (ts < cutoff) seenInteractions.delete(ts);
    }
  }, 10000);
}

function chooseDivision(div) {
  currentDivision  = div;
  initDivision(div);
  activeValidTeams = div === "elementary" ? ELEMENTARY_VALID_TEAMS : VALID_TEAMS;
  activeTeamColors = div === "elementary" ? ELEMENTARY_TEAM_COLORS : TEAM_COLORS;
  $("division-screen").style.display     = "none";
  $("registration-screen").style.display = "flex";
  const badge = $("reg-division-badge");
  badge.textContent = div === "elementary" ? "🐣 Elementary" : "🦆 Middle School";
  badge.className   = "reg-division-badge div-" + div;
  startFirebaseListeners();
}

function startFirebaseListeners() {
  if (listenersAttached) return;
  listenersAttached = true;

  registerPresence(TAB_ID);
  heartbeatInterval = setInterval(() => updateHeartbeat(TAB_ID), HEARTBEAT_MS);

  onDucksChanged(ducks => {
    const onField = $("field-screen").style.display === "block";
    liveDucks = ducks;

    // Clean up motion/wander state for removed ducks
    const liveTeams = new Set(ducks.map(d => d.team));
    Object.keys(wanderTimers).forEach(team => {
      if (!liveTeams.has(team)) {
        clearTimeout(wanderTimers[team]);
        delete wanderTimers[team];
        delete duckMotion[team];
      }
    });

    if (onField) syncField();
    if (amHost) {
      ducks.forEach(d => {
        if (!wanderTimers[d.team]) startWander(d.team);
      });
    }
  });

  onPositionsChanged(positions => {
    allPositions = positions;
    applyPositions();
  });

  onStatsChanged(stats => {
    const prevStats = { ...allStats };
    allStats = stats;
    Object.keys(stats).forEach(team => {
      updateStatsDisplay(team);
      const s    = stats[team];
      const prev = prevStats[team] || {};

      // Non-host tabs diff stats to produce visual effects
      if (!amHost) {
        if (prev.health !== undefined && s.health < prev.health) {
          showHit(team, Math.round(prev.health - s.health));
          pulseVignette();
        }
        if (s.level > (prev.level || 1)) showLevelUp(team);
        if (s.ko && !prev.ko) {
          showKOBurst(team);
          // Infer most likely killer: alive duck with most kills right now
          const killer = liveDucks
            .filter(d => d.team !== team && !(allStats[d.team] || {}).ko)
            .sort((a, b) =>
              (globalFightStats[b.team] || { kills: 0 }).kills
            - (globalFightStats[a.team] || { kills: 0 }).kills
            )[0];
          if (killer) pushKillFeed(killer.team, team);
        }
      }

      // KO / revive DOM state
      const el = $(`duck-${team}`);
      if (!el) return;

      if (s.ko && !el.classList.contains("knocked-out")) {
        el.classList.add("knocked-out");
        const wrapper = el.querySelector(".duck-wrapper");
        const body    = el.querySelector(".duck-body");
        const acc     = el.querySelector(".duck-accessory");
        if (wrapper) { wrapper.style.animation = "none"; wrapper.style.transform = "scaleX(1)"; }
        if (body)    body.style.animation = "none";
        if (acc)     acc.style.animation  = "none";
        if (!el.querySelector(".ko-badge")) {
          const b = document.createElement("div");
          b.className = "ko-badge"; b.textContent = "KO";
          el.appendChild(b);
        }
        if (amHost) {
          clearTimeout(wanderTimers[team]);
          delete wanderTimers[team];
        }
      } else if (!s.ko && el.classList.contains("knocked-out")) {
        el.classList.remove("knocked-out");
        el.querySelector(".ko-badge")?.remove();
        const wrapper = el.querySelector(".duck-wrapper");
        const body    = el.querySelector(".duck-body");
        const acc     = el.querySelector(".duck-accessory");
        if (wrapper) wrapper.style.animation = "";
        if (body)    body.style.animation    = "";
        if (acc)     acc.style.animation     = "";
        if (amHost && !wanderTimers[team]) startWander(team);
      }
    });
    updateRankStrip();
    if (fightModeActive) {
      checkForFightWinner();
      maybeShowShowdown();
    }
  });

  onFightStatsChanged(fs => {
    globalFightStats = fs;
    updateRankStrip();
  });

  onFightStateChanged(state => {
    if (state.active && !fightModeActive) {
      startFightLocally(state.borderPct ?? 0);
    } else if (!state.active && fightModeActive) {
      stopFightLocally();
    } else if (state.active && fightModeActive
               && Math.abs(state.borderPct - currentBorderPct) > 1) {
      currentBorderPct = state.borderPct;
      applyFightBorder(currentBorderPct);
      updateFireBorder();
    }
  });

  onPresenceChanged(tabs => electHost(tabs));
  onVotesChanged(teams => { voteTeams = teams; updateVoteUI(); });
  onWinnersChanged(renderWinners);
  onTotalsChanged(t => { globalTotals = t; });
  onInteractionsChanged(events => {
    events.forEach(ev => {
      if (!ev || seenInteractions.has(ev.ts)) return;
      seenInteractions.set(ev.ts, true);
      showInteractionEmote(ev);
    });
  });
}

// ═════════════════════════════════════════════════════════
// WINNERS LIST (shown on registration screen)
// ═════════════════════════════════════════════════════════
function renderWinners(winners) {
  const wrap = $("winners-wrap");
  const list = $("winners-list");
  if (!winners.length) { wrap.style.display = "none"; return; }
  wrap.style.display = "block";
  list.innerHTML = [...winners]
    .sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0))
    .slice(0, 10)
    .map(w => `<div class="winner-row">
        <span>🏆 ${esc(w.name)}</span>
        <span class="winner-team">${esc(w.team)}</span>
      </div>`)
    .join("");
}

// ═════════════════════════════════════════════════════════
// SKIN / ACCESSORY PICKERS
// ═════════════════════════════════════════════════════════
function buildSkinPicker() {
  const c = $("skin-picker"); c.innerHTML = "";
  if (!DUCK_SKINS.length) {
    c.innerHTML = `<span style="font-size:12px;color:#555;">No skins yet</span>`;
    return;
  }
  DUCK_SKINS.forEach(skin => {
    const el = document.createElement("div");
    el.className = "picker-option" + (skin.id === selectedSkin ? " selected" : "");
    el.title = skin.label;
    el.innerHTML = `<img src="${esc(skin.src)}" alt="${esc(skin.label)}"/>`;
    el.onclick = () => {
      selectedSkin = skin.id;
      c.querySelectorAll(".picker-option").forEach(o => o.classList.remove("selected"));
      el.classList.add("selected");
    };
    c.appendChild(el);
  });
}

function buildAccessoryPicker() {
  const c = $("accessory-picker"); c.innerHTML = "";
  const none = document.createElement("div");
  none.className = "picker-option" + (selectedAccessory === null ? " selected" : "");
  none.title = "None"; none.textContent = "✕";
  none.onclick = () => {
    selectedAccessory = null;
    c.querySelectorAll(".picker-option").forEach(o => o.classList.remove("selected"));
    none.classList.add("selected");
  };
  c.appendChild(none);
  if (!DUCK_ACCESSORIES.length) {
    const n = document.createElement("span");
    n.style.cssText = "font-size:12px;color:#555;line-height:46px;margin-left:8px;";
    n.textContent = "No accessories yet";
    c.appendChild(n);
    return;
  }
  DUCK_ACCESSORIES.forEach(acc => {
    const el = document.createElement("div");
    el.className = "picker-option" + (acc.id === selectedAccessory ? " selected" : "");
    el.title = acc.label;
    el.innerHTML = `<img src="${esc(acc.src)}" alt="${esc(acc.label)}"/>`;
    el.onclick = () => {
      selectedAccessory = acc.id;
      c.querySelectorAll(".picker-option").forEach(o => o.classList.remove("selected"));
      el.classList.add("selected");
    };
    c.appendChild(el);
  });
}

// ═════════════════════════════════════════════════════════
// UPLOAD — resize + compress before storing in Firebase
// ═════════════════════════════════════════════════════════
function handleImageUpload(e) {
  const file = e.target.files[0]; if (!file) return;
  const r = new FileReader();
  r.onload = ev => {
    const img = new Image();
    img.onload = () => {
      let { width, height } = img;
      if (width > PROFILE_IMG_MAX || height > PROFILE_IMG_MAX) {
        const scale = Math.min(PROFILE_IMG_MAX / width, PROFILE_IMG_MAX / height);
        width  = Math.round(width  * scale);
        height = Math.round(height * scale);
      }
      const canvas = document.createElement("canvas");
      canvas.width  = width;
      canvas.height = height;
      canvas.getContext("2d").drawImage(img, 0, 0, width, height);
      pendingProfileImage = canvas.toDataURL("image/jpeg", PROFILE_IMG_QUAL);
      $("upload-preview").src = pendingProfileImage;
      $("upload-preview").style.display = "block";
      $("upload-text").style.display    = "none";
    };
    img.onerror = () => {
      // Fall back to raw data URL if decoding fails
      pendingProfileImage = ev.target.result;
      $("upload-preview").src = pendingProfileImage;
      $("upload-preview").style.display = "block";
      $("upload-text").style.display    = "none";
    };
    img.src = ev.target.result;
  };
  r.readAsDataURL(file);
}

// ═════════════════════════════════════════════════════════
// REGISTRATION
// ═════════════════════════════════════════════════════════
function validateLocalTeam(t) {
  if (!t) return "Please enter a team number.";
  if (!activeValidTeams.includes(t)) return `"${t}" isn't a recognised team number.`;
  return null;
}
function validateLocalName(n) {
  if (!n) return "Please give your duck a name.";
  if (n.length > NAME_MAX_LEN) return `Name must be ${NAME_MAX_LEN} characters or fewer.`;
  if (BANNED_NAMES.find(w => n.toLowerCase().includes(w.toLowerCase()))) {
    return "That name isn't allowed.";
  }
  return null;
}

async function handleSubmit() {
  const teamRaw = $("team-input").value.trim().toUpperCase();
  const name    = $("name-input").value.trim();
  $("team-error").textContent = "";
  $("name-error").textContent = "";

  const te = validateLocalTeam(teamRaw);
  const ne = validateLocalName(name);
  if (te) { $("team-error").textContent = te; return; }
  if (ne) { $("name-error").textContent = ne; return; }

  const btn = $("submit-btn");
  btn.textContent = "Checking…";
  btn.disabled    = true;

  // Re-join as an existing duck for this team — skip uniqueness check
  if (liveDucks.find(d => d.team === teamRaw)) {
    myTeam = teamRaw;
    btn.textContent = "Add duck to field →";
    btn.disabled    = false;
    showField();
    return;
  }

  const { teamError, nameError } = await validateUniqueness(teamRaw, name);
  btn.textContent = "Add duck to field →";
  btn.disabled    = false;
  if (teamError) { $("team-error").textContent = teamError; return; }
  if (nameError) { $("name-error").textContent = nameError; return; }

  await addDuckToDatabase({
    name,
    team: teamRaw,
    skin: selectedSkin,
    accessory: selectedAccessory,
    profileImageDataUrl: pendingProfileImage,
    startX: 10 + Math.random() * 70,
    startY: 10 + Math.random() * 70,
  });
  await broadcastStats(teamRaw, defaultStats());

  myTeam = teamRaw;
  pendingProfileImage = null;
  selectedSkin        = DUCK_SKINS[0]?.id ?? null;
  selectedAccessory   = null;
  $("team-input").value = "";
  $("name-input").value = "";
  $("upload-preview").style.display = "none";
  $("upload-text").style.display    = "inline";
  showField();
}

// ═════════════════════════════════════════════════════════
// FIELD
// ═════════════════════════════════════════════════════════
function showField() {
  $("registration-screen").style.display = "none";
  $("field-screen").style.display        = "block";
  buildTrees();
  buildFireflies();
  syncField();
}

function syncField() {
  const field = $("field-screen");
  $("field-title").textContent =
    `${currentDivision === "elementary" ? "🐣 Elementary" : "🦆 Middle School"} · `
    + `${liveDucks.length} duck${liveDucks.length !== 1 ? "s" : ""}`;

  // Add new ducks
  liveDucks.forEach(duck => {
    if ($(`duck-${duck.team}`)) return;
    const el  = makeDuckElement(duck);
    const pos = allPositions[duck.team] || { x: duck.startX ?? 20, y: duck.startY ?? 20 };
    el.style.transition = "none";
    el.style.left = pos.x + "%";
    el.style.top  = pos.y + "%";
    field.appendChild(el);
    requestAnimationFrame(() => requestAnimationFrame(() => {
      el.style.transition = "";
      if (amHost && !wanderTimers[duck.team]) {
        setTimeout(() => startWander(duck.team), 200 + Math.random() * 400);
      }
    }));
  });

  // Remove ducks no longer in list
  field.querySelectorAll(".duck-sprite").forEach(el => {
    const team = el.id.replace("duck-", "");
    if (!liveDucks.find(d => d.team === team)) {
      el.remove();
      clearTimeout(wanderTimers[team]);
      delete wanderTimers[team];
      delete duckMotion[team];
    }
  });

  applyDuckSizes();
}

function applyPositions() {
  // Host drives its own DOM via startWander; skip position echo on host
  if (amHost) return;

  Object.entries(allPositions).forEach(([team, pos]) => {
    const el = $(`duck-${team}`); if (!el) return;
    const t = pos.trans ?? (WANDER_TRANS + Math.random() * 0.5);
    el.style.transition = `left ${t}s linear, top ${t}s linear`;
    el.style.left = pos.x + "%";
    el.style.top  = pos.y + "%";
    const curX = parseFloat(el.dataset.lastX || pos.x);
    applyWaddle(el, pos.x > curX);
    el.dataset.lastX = pos.x;
  });
}

// ═════════════════════════════════════════════════════════
// DUCK ELEMENT
// ═════════════════════════════════════════════════════════
function getSkinSrc(id) {
  return DUCK_SKINS.find(s => s.id === id)?.src ?? DUCK_SKINS[0]?.src ?? "duck.png";
}

function makeDuckElement(duck) {
  const color = activeTeamColors[duck.team] || "#f5c842";
  const sz    = getDuckSize(liveDucks.length);
  const src   = getSkinSrc(duck.skin);

  let accHTML = "";
  if (duck.accessory) {
    const acc = DUCK_ACCESSORIES.find(a => a.id === duck.accessory);
    if (acc) {
      accHTML = `<div class="duck-accessory">
        <img src="${esc(acc.src)}"
             style="left:${acc.x}px;top:${acc.y}px;width:${acc.width}px;height:${acc.height}px;"/>
      </div>`;
    }
  }

  const el = document.createElement("div");
  el.className = "duck-sprite";
  el.id        = `duck-${duck.team}`;
  el.innerHTML = `
    <div class="duck-wrapper" style="width:${sz}px;height:${sz}px;">
      <div class="duck-shadow"></div>
      <div class="duck-body">
        <img src="${esc(src)}" alt="${esc(duck.name)}" style="width:${sz}px;height:${sz}px;"/>
      </div>
      ${accHTML}
    </div>
    <div class="duck-stats-bar" style="width:${sz}px;">
      <span class="duck-level">Lv1</span>
      <div class="hp-bar"><div class="hp-bar-fill"></div></div>
    </div>
    <div class="duck-label" style="border-left:3px solid ${color};">${esc(duck.name)}</div>
    <div class="duck-tag">${esc(duck.team)}</div>`;
  el.addEventListener("click", () => openPopup(duck.team));
  return el;
}

// ═════════════════════════════════════════════════════════
// WANDER — host only, moves ALL ducks
// ═════════════════════════════════════════════════════════
function startWander(team) {
  clearTimeout(wanderTimers[team]);
  let currentX = allPositions[team]?.x ?? 30;

  async function move() {
    if (!amHost) { delete wanderTimers[team]; return; }
    const s = getStats(team);
    if (s.ko && fightModeActive) { wanderTimers[team] = setTimeout(move, 600);  return; }
    if (s.ko)                    { wanderTimers[team] = setTimeout(move, 1000); return; }

    const margin = fightModeActive ? currentBorderPct + 1 : 7;

    // Lunge probability ramps up as arena shrinks and ducks die
    let lungeProb = LUNGE_PROB_BASE;
    if (fightModeActive) {
      const aliveCount = Math.max(1, liveDucks.filter(d => !(getStats(d.team) || {}).ko).length);
      const totalCount = Math.max(2, liveDucks.length);
      const fewnessFactor = 1 - (aliveCount - 1) / (totalCount - 1);
      const borderFactor  = currentBorderPct / BORDER_MAX_PCT;
      lungeProb = LUNGE_PROB_BASE + fewnessFactor * 0.6 + borderFactor * 0.3;
    }

    let nextX, nextY, transTime;
    const aliveFoes = fightModeActive
      ? liveDucks.filter(d => d.team !== team && !(getStats(d.team) || {}).ko)
      : [];

    if (fightModeActive && aliveFoes.length && Math.random() < lungeProb) {
      // Lunge: aim at (and slightly past) a target
      const target = aliveFoes[Math.floor(Math.random() * aliveFoes.length)];
      const tPos = getDuckCurrentPos(target.team);
      const cPos = getDuckCurrentPos(team);
      const dx = tPos.x - cPos.x, dy = tPos.y - cPos.y;
      nextX = Math.max(margin,     Math.min(100 - margin,     tPos.x + dx * 0.15));
      nextY = Math.max(margin + 4, Math.min(100 - margin - 4, tPos.y + dy * 0.15));
      transTime = 0.8 + Math.random() * 0.4;
    } else {
      nextX = margin     + Math.random() * (100 - margin * 2);
      nextY = margin + 4 + Math.random() * (100 - margin * 2 - 4);
      transTime = WANDER_TRANS + Math.random() * 1.0;
    }

    // Record motion for collision interpolation
    const prevPos = duckMotion[team];
    const fromX = prevPos ? prevPos.toX : (allPositions[team]?.x ?? nextX);
    const fromY = prevPos ? prevPos.toY : (allPositions[team]?.y ?? nextY);
    duckMotion[team] = {
      fromX, fromY, toX: nextX, toY: nextY,
      startedAt: Date.now(),
      duration: transTime * 1000,
    };

    const el = $(`duck-${team}`);
    if (el) {
      applyWaddle(el, nextX > currentX);
      el.style.transition = `left ${transTime}s linear, top ${transTime}s linear`;
      el.style.left = nextX + "%";
      el.style.top  = nextY + "%";
    }

    currentX = nextX;
    await broadcastPosition(team, nextX, nextY, transTime);
    await tickStats(team);
    if (!fightModeActive) checkFieldInteractions(team, nextX, nextY);

    const wait = (fightModeActive && transTime < 1.5)
      ? transTime * 1000 + 200
      : WANDER_WAIT + Math.random() * 1500;
    wanderTimers[team] = setTimeout(move, wait);
  }

  move();
}

// ═════════════════════════════════════════════════════════
// FIELD INTERACTIONS (non-fight)
// ═════════════════════════════════════════════════════════
function checkFieldInteractions(teamA, ax, ay) {
  liveDucks.forEach(duck => {
    if (duck.team === teamA) return;
    const pos = allPositions[duck.team]; if (!pos) return;
    if (Math.hypot(ax - pos.x, ay - pos.y) < 12) {
      const rand = Math.random();
      let cumul = 0;
      for (const inter of INTERACTIONS) {
        cumul += inter.prob;
        if (rand < cumul) {
          broadcastInteraction({
            type: inter.type, emote: inter.emote,
            teamA, teamB: duck.team, ts: Date.now(),
          });
          break;
        }
      }
    }
  });
}

function showInteractionEmote(ev) {
  [ev.teamA, ev.teamB].forEach(team => {
    const el = $(`duck-${team}`); if (!el) return;
    const e = document.createElement("div");
    e.className = "duck-emote";
    e.textContent = ev.emote;
    el.appendChild(e);
    setTimeout(() => e.remove(), 1400);
  });
  if (amHost) {
    [ev.teamA, ev.teamB].forEach(team => applyInteractionXP(team));
  }
}

// ═════════════════════════════════════════════════════════
// FIGHT MODE
// ═════════════════════════════════════════════════════════
async function handleFightStart() {
  const pw = prompt("Enter fight password:"); if (!pw) return;
  if (pw !== FIGHT_START_PW) { alert("Incorrect password."); return; }
  await clearVotes();
  await setFightState(true, 0);
}

async function handleFightStop() {
  const pw = prompt("Enter stop code:"); if (!pw) return;
  if (pw !== FIGHT_STOP_PW) { alert("Incorrect code."); return; }
  await setFightState(false, 0);
}

function startFightLocally(startBorder = 0) {
  fightModeActive  = true;
  currentBorderPct = startBorder;
  winnerDeclared   = false;
  showdownShown    = false;

  $("winner-popup-overlay")?.remove();
  $("kill-feed")?.remove();
  if (amHost) clearFightStats();

  $("fight-btn").style.display       = "inline-block";
  $("fight-start-btn").style.display = "none";
  $("vote-btn").style.display        = "none";
  $("field-screen").classList.add("fight-mode");
  $("rank-strip").style.display      = "flex";

  applyFightBorder(currentBorderPct);
  fightCheckInterval = setInterval(checkCollisions, 50);
  if (amHost) borderInterval = setInterval(shrinkAndBroadcastBorder, 800);

  myVotedTeam = null;
  updateVoteUI();
  updateRankStrip();
  showFightIntroBanner();

  // Only check once ducks have a chance to register; guard handles single-duck case
  setTimeout(checkForFightWinner, 500);
}

function stopFightLocally() {
  fightModeActive = false;
  $("fight-btn").style.display       = "none";
  $("fight-start-btn").style.display = "inline-block";
  $("vote-btn").style.display        = "inline-block";
  $("field-screen").classList.remove("fight-mode");
  $("rank-strip").style.display      = "none";

  clearInterval(fightCheckInterval); fightCheckInterval = null;
  clearInterval(borderInterval);     borderInterval     = null;

  currentBorderPct = 0;
  applyFightBorder(0);
  $("field-screen").classList.remove("fire-border");
  $("kill-feed")?.remove();

  // Only host writes totals — otherwise every tab multiplies them
  if (amHost) {
    Object.entries(globalFightStats).forEach(([team, fs]) => {
      if (fs.kills > 0 || fs.damage > 0) addToTotals(team, fs.kills, fs.damage);
    });
    clearFightStats();

    // Reset health/KO state and restart wander
    liveDucks.forEach(async duck => {
      const s = getStats(duck.team);
      await broadcastStats(duck.team, { ...s, health: s.maxHealth, ko: false });
    });
    setTimeout(() => {
      liveDucks.forEach(duck => {
        clearTimeout(wanderTimers[duck.team]);
        delete wanderTimers[duck.team];
        startWander(duck.team);
      });
    }, 500);
  }

  Object.keys(lastFightTime).forEach(k => delete lastFightTime[k]);
  myVotedTeam = null;
  updateVoteUI();
}

// ═════════════════════════════════════════════════════════
// FIGHT BORDER
// ═════════════════════════════════════════════════════════
function shrinkAndBroadcastBorder() {
  if (currentBorderPct >= BORDER_MAX_PCT) return;
  // Shrink faster as fewer ducks remain alive
  const aliveCount = Math.max(1, liveDucks.filter(d => !(getStats(d.team) || {}).ko).length);
  const totalCount = Math.max(1, liveDucks.length);
  const speedMult  = 1 + 2 * Math.sqrt(1 - aliveCount / totalCount);
  const step       = BORDER_STEP_BASE * speedMult;
  currentBorderPct = Math.min(BORDER_MAX_PCT, currentBorderPct + step);
  applyFightBorder(currentBorderPct);
  updateFireBorder();
  // Throttle broadcast to ~once per integer %
  if (currentBorderPct % 1 < step * 2) {
    updateBorderPct(parseFloat(currentBorderPct.toFixed(2)));
  }
}

function applyFightBorder(pct) {
  const el = $("fight-border"); if (!el) return;
  el.style.top    = pct + "%";
  el.style.left   = pct + "%";
  el.style.right  = pct + "%";
  el.style.bottom = pct + "%";
  el.style.opacity = pct > 0 ? "1" : "0";
}

// ═════════════════════════════════════════════════════════
// COLLISIONS (host only, interpolated positions)
// ═════════════════════════════════════════════════════════
function getDuckCurrentPos(team) {
  const m = duckMotion[team];
  if (!m) return allPositions[team] || { x: 50, y: 50 };
  const t = Math.min(1, (Date.now() - m.startedAt) / m.duration);
  return {
    x: m.fromX + (m.toX - m.fromX) * t,
    y: m.fromY + (m.toY - m.fromY) * t,
  };
}

function checkCollisions() {
  if (!amHost) return;
  const now = Date.now();
  const alive = liveDucks.filter(d => !getStats(d.team).ko);
  for (let i = 0; i < alive.length; i++) {
    for (let j = i + 1; j < alive.length; j++) {
      const tA = alive[i].team, tB = alive[j].team;
      const pairKey = [tA, tB].sort().join("-");
      if (lastFightTime[pairKey] && now - lastFightTime[pairKey] < FIGHT_COOLDOWN) continue;
      const pA = getDuckCurrentPos(tA);
      const pB = getDuckCurrentPos(tB);
      if (Math.hypot(pA.x - pB.x, pA.y - pB.y) < COLLISION_DIST) {
        lastFightTime[pairKey] = now;
        resolveFight(tA, tB);
      }
    }
  }
}

async function resolveFight(tA, tB) {
  const sA = getStats(tA), sB = getStats(tB);
  if (!sA || !sB || sA.ko || sB.ko) return;

  const [atkStats, defStats, defTeam] = Math.random() < 0.5 ? [sA, sB, tB] : [sB, sA, tA];
  const atkTeam  = defTeam === tB ? tA : tB;
  const rawDmg   = atkStats.damage;
  const absorbed = Math.min(defStats.defense, rawDmg - 1);
  const finalDmg = Math.max(1, Math.round(rawDmg - absorbed));
  const newDef   = { ...defStats, health: Math.max(0, defStats.health - finalDmg) };

  await broadcastStats(defTeam, newDef);
  showHit(defTeam, finalDmg);
  pulseVignette();

  const cur       = globalFightStats[atkTeam] || { kills: 0, damage: 0 };
  const newKills  = cur.kills  + (newDef.health <= 0 ? 1 : 0);
  const newDamage = cur.damage + finalDmg;
  await broadcastFightStat(atkTeam, newKills, newDamage);

  if (newDef.health <= 0) {
    await broadcastStats(defTeam, { ...newDef, ko: true });
    showKOBurst(defTeam);
    pushKillFeed(atkTeam, defTeam);
  }
  updateRankStrip();
  maybeShowShowdown();
}

function showHit(team, dmg) {
  const el = $(`duck-${team}`); if (!el) return;
  const hit = document.createElement("div");
  hit.className = "hit-effect";
  hit.textContent = `-${dmg}`;
  el.appendChild(hit);
  setTimeout(() => hit.remove(), 900);
  const w = el.querySelector(".duck-wrapper");
  if (w) {
    w.classList.add("hit-flash");
    setTimeout(() => w.classList.remove("hit-flash"), 350);
  }
  $("field-screen").classList.add("hit-shake");
  setTimeout(() => $("field-screen").classList.remove("hit-shake"), 250);
}

// ═════════════════════════════════════════════════════════
// WINNER DETECTION
// ═════════════════════════════════════════════════════════
function checkForFightWinner() {
  if (!fightModeActive || winnerDeclared) return;
  if (liveDucks.length < MIN_FIGHT_DUCKS) return; // avoid solo-duck instant-win

  const alive = liveDucks.filter(d => !(allStats[d.team] || {}).ko);
  if (alive.length > 1) return;

  winnerDeclared = true;

  let winner;
  if (alive.length === 1) {
    winner = alive[0];
  } else {
    // All KO'd — pick the one with most remaining HP
    winner = liveDucks.reduce((best, d) => {
      const hp     = (allStats[d.team] || {}).health || 0;
      const bestHp = (allStats[best.team] || {}).health || 0;
      return hp > bestHp ? d : best;
    }, liveDucks[0]);
  }
  if (!winner) return;

  if (amHost) {
    recordWinner({ name: winner.name, team: winner.team, timestamp: Date.now() });
    setTimeout(() => setFightState(false, 0), WINNER_POPUP_MS);
  }
  showWinnerPopup(winner);
}

function showWinnerPopup(winner) {
  $("winner-popup-overlay")?.remove();

  const overlay = document.createElement("div");
  overlay.id = "winner-popup-overlay";
  overlay.style.cssText = `
    position:fixed;inset:0;background:rgba(0,0,0,.78);
    display:flex;align-items:center;justify-content:center;
    z-index:300;padding:1rem;animation:fadeInWinner .4s ease;
  `;

  const duck  = liveDucks.find(d => d.team === winner.team);
  const color = activeTeamColors[winner.team] || "#f5c842";
  const skin  = duck ? getSkinSrc(duck.skin) : "";
  const seconds = Math.round(WINNER_POPUP_MS / 1000);

  overlay.innerHTML = `
    <style>
      @keyframes fadeInWinner  { from{opacity:0;transform:scale(.9)} to{opacity:1;transform:scale(1)} }
      @keyframes crownBounce   { 0%,100%{transform:translateY(0) scale(1)} 50%{transform:translateY(-6px) scale(1.1)} }
      #winner-popup-overlay .win-card {
        background:#1c1c1e;border:0.5px solid rgba(255,255,255,.12);border-radius:18px;
        padding:2rem 2rem 1.5rem;width:100%;max-width:300px;text-align:center;
        box-shadow:0 0 40px rgba(${hexToRgb(color)},0.35);
      }
      #winner-popup-overlay .win-crown    { font-size:40px;animation:crownBounce 1s ease-in-out infinite;display:inline-block;margin-bottom:.3rem; }
      #winner-popup-overlay .win-title    { font-size:13px;color:#888;letter-spacing:.08em;text-transform:uppercase;margin-bottom:.6rem; }
      #winner-popup-overlay .win-duck-img { width:80px;height:80px;object-fit:contain;margin:.4rem auto; }
      #winner-popup-overlay .win-name     { font-size:22px;font-weight:600;color:#f0f0f0;margin:.5rem 0 .2rem; }
      #winner-popup-overlay .win-team     { font-size:13px;color:${color};margin-bottom:1.2rem;font-weight:500; }
      #winner-popup-overlay .win-bar      { height:3px;background:rgba(255,255,255,.08);border-radius:2px;overflow:hidden;margin-bottom:.8rem; }
      #winner-popup-overlay .win-bar-fill { height:100%;width:100%;background:${color};border-radius:2px;transition:width 1s linear; }
      #winner-popup-overlay .win-countdown{ font-size:12px;color:#555; }
    </style>
    <div class="win-card">
      <div class="win-crown">👑</div>
      <p class="win-title">🏆 Winner!</p>
      ${skin
        ? `<img class="win-duck-img" src="${esc(skin)}" alt="${esc(winner.name)}"/>`
        : `<div style="font-size:60px;line-height:1;">🦆</div>`}
      <p class="win-name">${esc(winner.name)}</p>
      <p class="win-team">Team ${esc(winner.team)}</p>
      <div class="win-bar"><div class="win-bar-fill" id="win-bar-fill"></div></div>
      <p class="win-countdown">Returning to field in <span id="win-countdown-num">${seconds}</span>s…</p>
    </div>
  `;
  document.body.appendChild(overlay);

  requestAnimationFrame(() => {
    const fill = $("win-bar-fill");
    if (fill) { fill.style.transition = `width ${seconds}s linear`; fill.style.width = "0%"; }
  });

  let countdown = seconds;
  const tick = setInterval(() => {
    countdown--;
    const el = $("win-countdown-num");
    if (el) el.textContent = countdown;
    if (countdown <= 0) {
      clearInterval(tick);
      overlay.remove();
    }
  }, 1000);
}

// ═════════════════════════════════════════════════════════
// VISUAL SPECTACLE
// ═════════════════════════════════════════════════════════
function showFightIntroBanner() {
  $("fight-intro-banner")?.remove();
  const el = document.createElement("div");
  el.id = "fight-intro-banner";
  el.innerHTML = `<span>⚔️</span><span class="fight-intro-text">FIGHT!</span><span>⚔️</span>`;
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 1800);
}

function maybeShowShowdown() {
  if (!fightModeActive || showdownShown) return;
  const alive = liveDucks.filter(d => !(allStats[d.team] || {}).ko);
  if (alive.length !== 2) return;

  showdownShown = true;
  const [a, b] = alive;
  const el = document.createElement("div");
  el.id = "showdown-banner";
  el.innerHTML = `
    <div class="showdown-inner">
      <span class="showdown-name" style="color:${activeTeamColors[a.team] || '#fff'}">${esc(a.name)}</span>
      <span class="showdown-vs">VS</span>
      <span class="showdown-name" style="color:${activeTeamColors[b.team] || '#fff'}">${esc(b.name)}</span>
    </div>
    <div class="showdown-sub">🔥 FINAL SHOWDOWN 🔥</div>`;
  document.body.appendChild(el);
  setTimeout(() => el.classList.add("showdown-out"), 2800);
  setTimeout(() => el.remove(), 3400);
}

function pushKillFeed(killerTeam, victimTeam) {
  const killer = liveDucks.find(d => d.team === killerTeam);
  const victim = liveDucks.find(d => d.team === victimTeam);
  if (!killer || !victim) return;

  let feed = $("kill-feed");
  if (!feed) {
    feed = document.createElement("div");
    feed.id = "kill-feed";
    $("field-screen").appendChild(feed);
  }
  const row = document.createElement("div");
  row.className = "kf-row";
  row.innerHTML = `
    <span style="color:${activeTeamColors[killerTeam] || '#fff'}">${esc(killer.name)}</span>
    <span class="kf-skull">💀</span>
    <span style="color:${activeTeamColors[victimTeam] || '#aaa'};opacity:.7">${esc(victim.name)}</span>`;
  feed.prepend(row);
  setTimeout(() => row.classList.add("kf-fade"), 3200);
  setTimeout(() => row.remove(), 3700);
  while (feed.children.length > 5) feed.lastChild.remove();
}

function showKOBurst(team) {
  const el = $(`duck-${team}`); if (!el) return;
  const rect = el.getBoundingClientRect();
  const cx = rect.left + rect.width  / 2;
  const cy = rect.top  + rect.height / 2;
  const particles = ["💥", "⭐", "✨", "🌟", "💫", "🔥"];
  for (let i = 0; i < 14; i++) {
    const p = document.createElement("div");
    p.className = "ko-particle";
    const angle = (i / 14) * 360;
    const dist  = 28 + Math.random() * 45;
    const dur   = 0.45 + Math.random() * 0.45;
    const tx = Math.cos(angle * Math.PI / 180) * dist;
    const ty = Math.sin(angle * Math.PI / 180) * dist;
    p.style.cssText = `left:${cx}px;top:${cy}px;--tx:${tx}px;--ty:${ty}px;animation-duration:${dur}s`;
    p.textContent = particles[Math.floor(Math.random() * particles.length)];
    document.body.appendChild(p);
    setTimeout(() => p.remove(), dur * 1000 + 100);
  }
}

function pulseVignette() {
  let v = $("hit-vignette");
  if (!v) {
    v = document.createElement("div");
    v.id = "hit-vignette";
    $("field-screen").appendChild(v);
  }
  v.classList.remove("vignette-pulse");
  void v.offsetWidth; // reflow to restart animation
  v.classList.add("vignette-pulse");
}

function updateFireBorder() {
  const field = $("field-screen");
  if (fightModeActive && currentBorderPct >= BORDER_MAX_PCT - 0.5) {
    field.classList.add("fire-border");
  } else {
    field.classList.remove("fire-border");
  }
}

// ═════════════════════════════════════════════════════════
// VOTING
// ═════════════════════════════════════════════════════════
async function handleVote() {
  const raw = $("vote-team-input").value.trim().toUpperCase();
  $("vote-error").textContent = "";
  if (!activeValidTeams.includes(raw))     { $("vote-error").textContent = `"${raw}" isn't valid.`;             return; }
  if (!liveDucks.find(d => d.team === raw)){ $("vote-error").textContent = "That team doesn't have a duck yet."; return; }
  if (voteTeams.includes(raw))             { $("vote-error").textContent = "That team already voted.";          return; }
  if (myVotedTeam)                         { $("vote-error").textContent = "You already voted this round.";      return; }

  myVotedTeam = raw;
  await castVote(raw);
  $("vote-team-input").value = "";
  $("vote-btn").classList.add("voted");
}

function updateVoteUI() {
  $("vote-count").textContent = `(${voteTeams.length})`;
  const wrap = $("vote-list-wrap");
  wrap.innerHTML = voteTeams.length
    ? `<p class="vote-list-title">Voted:</p>`
      + voteTeams.map(t => `<span class="vote-chip">${esc(t)}</span>`).join("")
    : "";
  $("vote-btn").classList.toggle("voted", !!myVotedTeam);
}

// ═════════════════════════════════════════════════════════
// RANK STRIP
// ═════════════════════════════════════════════════════════
function updateRankStrip() {
  const strip = $("rank-strip");
  if (!strip || !fightModeActive) return;

  const rows = liveDucks.map(duck => {
    const s  = getStats(duck.team);
    const fs = globalFightStats[duck.team] || { kills: 0, damage: 0 };
    return {
      name:   duck.name,
      team:   duck.team,
      kills:  fs.kills,
      damage: Math.round(fs.damage),
      health: Math.round(s.health),
      level:  s.level,
    };
  });
  if (!rows.length) return;

  const ranked = computeOverallRanking(rows);
  const medals = ["🥇", "🥈", "🥉"];
  strip.innerHTML = ranked.map((row, i) =>
    `<div class="rank-chip">
      <span class="rank-medal">${medals[i] || (i + 1)}</span>
      <span class="rank-name">${esc(row.name)}</span>
      <span class="rank-score">${Math.round(row.score * 100)}pts</span>
    </div>`
  ).join("");
}

// ═════════════════════════════════════════════════════════
// LEADERBOARD MODAL
// ═════════════════════════════════════════════════════════
function openLbModal() {
  const title = $("lb-modal-title");
  const body  = $("lb-modal-body");
  if (fightModeActive) {
    title.textContent = "⚔️ Fight rankings";
    body.innerHTML    = buildFightLeaderboard();
  } else {
    title.textContent = "📊 All-time leaderboard";
    body.innerHTML    = buildFieldLeaderboard();
  }
  openModal("lb-modal");
}

function buildFightLeaderboard() {
  const rows = liveDucks.map(duck => {
    const s  = getStats(duck.team);
    const fs = globalFightStats[duck.team] || { kills: 0, damage: 0 };
    return {
      name:   duck.name,
      team:   duck.team,
      kills:  fs.kills,
      damage: Math.round(fs.damage),
      health: Math.round(s.health),
      level:  s.level,
    };
  });
  if (!rows.length) return `<p style="font-size:12px;color:#666;text-align:center;">No ducks yet</p>`;

  const ranked = computeOverallRanking(rows);
  const overallHTML = ranked.map((row, i) => {
    const label = i === 0 ? "🥇" : i === 1 ? "🥈" : i === 2 ? "🥉" : `${i + 1}`;
    const cls   = i === 1 ? "silver" : i === 2 ? "bronze" : "";
    return `<div class="lb-overall-row">
        <span class="lb-overall-rank ${cls}">${label}</span>
        <span class="lb-name">${esc(row.name)}</span>
        <span class="lb-team-tag">${esc(row.team)}</span>
        <div class="lb-overall-bar"><div class="lb-overall-fill" style="width:${Math.round(row.score * 100)}%"></div></div>
      </div>`;
  }).join("");

  const sects = [
    { title: "💀 Kills",        key: "kills",  fmt: r => `${r.kills} KO` },
    { title: "💥 Damage",       key: "damage", fmt: r => `${r.damage}` },
    { title: "❤️ Most health",  key: "health", fmt: r => `${r.health} HP` },
    { title: "💔 Least health", key: "health", sort: "asc", fmt: r => `${r.health} HP` },
    { title: "⭐ Level",         key: "level",  fmt: r => `Lv${r.level}` },
  ];
  const sectHTML = sects.map(sec => {
    const sorted = [...rows].sort((a, b) =>
      sec.sort === "asc" ? a[sec.key] - b[sec.key] : b[sec.key] - a[sec.key]
    );
    return `<div class="lb-section">
      <p class="lb-section-title">${sec.title}</p>
      ${sorted.slice(0, 5).map((row, i) => `
        <div class="lb-row">
          <span class="lb-rank">${i + 1}</span>
          <span class="lb-name">${esc(row.name)}</span>
          <span class="lb-team-tag">${esc(row.team)}</span>
          <span class="lb-val">${sec.fmt(row)}</span>
        </div>`).join("")}
    </div>`;
  }).join("");

  return `<div class="lb-section">
      <p class="lb-section-title">🏆 Overall rank</p>${overallHTML}
    </div>${sectHTML}`;
}

function buildFieldLeaderboard() {
  const rows = liveDucks.map(duck => {
    const s  = getStats(duck.team);
    const gt = globalTotals[duck.team] || { kills: 0, damage: 0 };
    return {
      name:        duck.name,
      team:        duck.team,
      level:       s.level,
      totalKills:  gt.kills,
      totalDamage: gt.damage,
    };
  });
  if (!rows.length) return `<p style="font-size:12px;color:#666;text-align:center;">No ducks yet</p>`;

  const sects = [
    { title: "⭐ Level",        key: "level",       fmt: r => `Lv${r.level}` },
    { title: "💀 Total kills",  key: "totalKills",  fmt: r => `${r.totalKills} KO` },
    { title: "💥 Total damage", key: "totalDamage", fmt: r => `${r.totalDamage}` },
  ];
  return sects.map(sec => {
    const sorted = [...rows].sort((a, b) => b[sec.key] - a[sec.key]);
    return `<div class="lb-section">
      <p class="lb-section-title">${sec.title}</p>
      ${sorted.slice(0, 10).map((row, i) => `
        <div class="lb-row">
          <span class="lb-rank">${i + 1}</span>
          <span class="lb-name">${esc(row.name)}</span>
          <span class="lb-team-tag">${esc(row.team)}</span>
          <span class="lb-val">${sec.fmt(row)}</span>
        </div>`).join("")}
    </div>`;
  }).join("");
}

// ═════════════════════════════════════════════════════════
// DUCK POPUP
// ═════════════════════════════════════════════════════════
function openPopup(team) {
  const duck = liveDucks.find(d => d.team === team); if (!duck) return;
  const s = getStats(team);

  // textContent is XSS-safe by default — keep it that way
  $("popup-name").textContent    = duck.name;
  $("popup-team").textContent    = `Team ${duck.team}`;
  $("popup-level").textContent   = s.level;
  $("popup-health").textContent  = `${Math.round(s.health)} / ${s.maxHealth}`;
  $("popup-damage").textContent  = s.damage.toFixed(1);
  $("popup-defense").textContent = `${s.defense.toFixed(1)} / ${MAX_DEFENSE}`;

  const img = $("popup-profile-img");
  const nop = $("popup-no-photo");
  if (duck.profileImageDataUrl) {
    img.src = duck.profileImageDataUrl;
    img.style.display = "block";
    nop.style.display = "none";
  } else {
    img.style.display = "none";
    nop.style.display = "flex";
  }
  $("duck-popup").style.display = "flex";
}

function closePopupDirect() {
  $("duck-popup").style.display = "none";
}

setup();

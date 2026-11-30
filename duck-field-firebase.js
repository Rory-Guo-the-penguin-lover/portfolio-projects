// ═════════════════════════════════════════════════════════
// FIREBASE — data layer
// All reads/writes are scoped under the chosen division
// ("elementary" | "middle") so the two divisions are isolated.
// Every on*Changed() returns its unsubscribe function so
// callers can tear listeners down cleanly.
// ═════════════════════════════════════════════════════════

const config = globalThis.duckFieldFirebaseConfig;
const sdk = config
  ? await import('https://www.gstatic.com/firebasejs/10.12.0/firebase-database.js')
  : await import('./duck-field-local-database.js');
const { ref, push, set, onValue, get, update, remove, onDisconnect } = sdk;
const db = config
  ? sdk.getDatabase((await import('https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js')).initializeApp(config))
  : null;

let _div = "elementary"; // default; overridden by initDivision()
export function initDivision(division) { _div = division; }

// Scoped ref helper
const d = (path) => ref(db, `${_div}/${path}`);

// ── Ducks ────────────────────────────────────────────────
export function onDucksChanged(cb) {
  return onValue(d("ducks"), s => cb(s.val() ? Object.values(s.val()) : []));
}
export function addDuckToDatabase(duck) { return push(d("ducks"), duck); }

export async function validateUniqueness(team, name) {
  const snap = await get(d("ducks"));
  const existing = snap.val() ? Object.values(snap.val()) : [];
  const teamTaken = existing.find(x => x.team === team);
  if (teamTaken) {
    return {
      teamError: `Team ${team} already has a duck (${teamTaken.name}) — one duck per team!`,
      nameError: null,
    };
  }
  const nameTaken = existing.find(x => x.name.toLowerCase() === name.toLowerCase());
  if (nameTaken) {
    return {
      teamError: null,
      nameError: `A duck named "${nameTaken.name}" already exists!`,
    };
  }
  return { teamError: null, nameError: null };
}

// ── Positions ────────────────────────────────────────────
export function broadcastPosition(team, x, y, trans) {
  return set(ref(db, `${_div}/positions/${team}`), {
    x, y, t: Date.now(), trans: trans ?? null,
  });
}
export function onPositionsChanged(cb) {
  return onValue(d("positions"), s => cb(s.val() || {}));
}

// ── Stats ────────────────────────────────────────────────
export function broadcastStats(team, stats) {
  return set(ref(db, `${_div}/stats/${team}`), stats);
}
export function onStatsChanged(cb) {
  return onValue(d("stats"), s => cb(s.val() || {}));
}

// ── Interactions ─────────────────────────────────────────
export async function broadcastInteraction(event) {
  const r = await push(d("interactions"), event);
  setTimeout(() => remove(r), 3000);
}
export function onInteractionsChanged(cb) {
  return onValue(d("interactions"), s => cb(s.val() ? Object.values(s.val()) : []));
}

// ── Fight state ──────────────────────────────────────────
export function setFightState(active, borderPct = 0) {
  return set(d("fightState"), { active, borderPct, updatedAt: Date.now() });
}
export function updateBorderPct(pct) {
  return update(d("fightState"), { borderPct: pct });
}
export function onFightStateChanged(cb) {
  return onValue(d("fightState"), s => cb(s.val() || { active: false, borderPct: 0 }));
}

// ── Votes ────────────────────────────────────────────────
export function castVote(team) {
  return set(ref(db, `${_div}/fightVotes/${team}`), true);
}
export function clearVotes() { return remove(d("fightVotes")); }
export function onVotesChanged(cb) {
  return onValue(d("fightVotes"), s => cb(Object.keys(s.val() || {})));
}

// ── Winners ──────────────────────────────────────────────
export function recordWinner(w) { return push(d("winners"), w); }
export function onWinnersChanged(cb) {
  return onValue(d("winners"), s => cb(s.val() ? Object.values(s.val()) : []));
}

// ── Totals ───────────────────────────────────────────────
export async function addToTotals(team, kills, damage) {
  const snap = await get(ref(db, `${_div}/totals/${team}`));
  const cur  = snap.val() || { kills: 0, damage: 0 };
  await set(ref(db, `${_div}/totals/${team}`), {
    kills:  cur.kills  + kills,
    damage: Math.round(cur.damage + damage),
  });
}
export function onTotalsChanged(cb) {
  return onValue(d("totals"), s => cb(s.val() || {}));
}

// ── Fight stats ──────────────────────────────────────────
export function broadcastFightStat(team, kills, damage) {
  return set(ref(db, `${_div}/fightStats/${team}`), { kills, damage: Math.round(damage) });
}
export function clearFightStats() { return remove(d("fightStats")); }
export function onFightStatsChanged(cb) {
  return onValue(d("fightStats"), s => cb(s.val() || {}));
}

// ── Presence / host election ─────────────────────────────
export function registerPresence(tabId) {
  const myRef = ref(db, `${_div}/presence/${tabId}`);
  set(myRef, { joinedAt: Date.now(), alive: true });
  onDisconnect(myRef).remove();
  return myRef;
}

export function updateHeartbeat(tabId) {
  return update(ref(db, `${_div}/presence/${tabId}`), {
    alive: true,
    lastSeen: Date.now(),
  });
}

export function onPresenceChanged(cb) {
  return onValue(d("presence"), s => {
    const data = s.val() || {};
    const tabs = Object.entries(data)
      .map(([tabId, v]) => ({
        tabId,
        joinedAt: v.joinedAt || 0,
        lastSeen: v.lastSeen || v.joinedAt || 0,
      }))
      .sort((a, b) => a.joinedAt - b.joinedAt);
    cb(tabs);
  });
}

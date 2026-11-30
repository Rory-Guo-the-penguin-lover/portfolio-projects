// ─────────────────────────────────────────────────────────
// TEAMS
// Add or remove team numbers from this list freely.
// Colors are assigned automatically from the palette below —
// teams cycle through the palette in order, so nearby teams
// may share a color, but that's fine for large lists.
// ─────────────────────────────────────────────────────────

const TEAM_LIST = ["201A", "202A", "203A", "204A", "205A", "206A"];

// Color palette — add more hex values if you want more variety
const COLOR_PALETTE = [
  "#f5c842", "#f5a623", "#7ed321", "#4a90e2",
  "#e05c8a", "#50c8a8", "#a78bfa", "#f97316",
  "#22d3ee", "#84cc16", "#fb7185", "#fbbf24",
  "#34d399", "#60a5fa", "#c084fc", "#f472b6",
  "#facc15", "#4ade80", "#38bdf8", "#e879f9",
  "#ef4444", "#f87171", "#fb923c", "#fcd34d", "#fde68a",
  "#a3e635", "#86efac", "#6ee7b7", "#2dd4bf", "#5eead4",
  "#67e8f9", "#93c5fd", "#818cf8", "#a5b4fc", "#c7d2fe",
  "#d8b4fe", "#f0abfc", "#f9a8d4", "#fda4af", "#fecaca",
  "#d1fae5", "#bbf7d0", "#cffafe", "#e0f2fe", "#f1f5f9"
];

// ─────────────────────────────────────────────────────────
// ELEMENTARY TEAMS
// Add or remove elementary team numbers from this list freely.
// Colors are assigned automatically from the same palette.
// ─────────────────────────────────────────────────────────

const ELEMENTARY_TEAM_LIST = ["101A", "102A", "103A", "104A", "105A", "106A"];

// Build the VALID_TEAMS array and TEAM_COLORS map automatically
export const VALID_TEAMS = TEAM_LIST;

export const TEAM_COLORS = Object.fromEntries(
  TEAM_LIST.map((team, i) => [team, COLOR_PALETTE[i % COLOR_PALETTE.length]])
);

// Elementary team exports
export const ELEMENTARY_VALID_TEAMS = ELEMENTARY_TEAM_LIST;

export const ELEMENTARY_TEAM_COLORS = Object.fromEntries(
  ELEMENTARY_TEAM_LIST.map((team, i) => [team, COLOR_PALETTE[i % COLOR_PALETTE.length]])
);
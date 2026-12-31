export const GRID_SIZE = 8;
export const BUG_COUNT = 10;
export const HARD_BUG_COUNT = 14;
export const UPTIME_PENALTY = 35;
export const STREAK_LENGTH = 5;
export const HELPER_TYPES = ["hint", "shield", "undo", "scan"];

export const GAME_MODES = {
  standard: { label: "Standard", bugCount: BUG_COUNT, uptimeLoss: true },
  practice: { label: "Practice", bugCount: BUG_COUNT, uptimeLoss: false },
  speedrun: { label: "Speedrun", bugCount: BUG_COUNT, uptimeLoss: true },
  hard: { label: "Hard", bugCount: HARD_BUG_COUNT, uptimeLoss: true },
  daily: { label: "Daily", bugCount: BUG_COUNT, uptimeLoss: true }
};

const neighborsOf = (index) => {
  const row = Math.floor(index / GRID_SIZE);
  const col = index % GRID_SIZE;
  const neighbors = [];
  for (let y = Math.max(0, row - 1); y <= Math.min(GRID_SIZE - 1, row + 1); y += 1) {
    for (let x = Math.max(0, col - 1); x <= Math.min(GRID_SIZE - 1, col + 1); x += 1) {
      const neighbor = y * GRID_SIZE + x;
      if (neighbor !== index) neighbors.push(neighbor);
    }
  }
  return neighbors;
};

function seededRandom(seed) {
  let value = 0;
  for (const char of seed) value = (value * 31 + char.charCodeAt(0)) >>> 0;
  return () => {
    value += 0x6d2b79f5;
    let next = value;
    next = Math.imul(next ^ (next >>> 15), next | 1);
    next ^= next + Math.imul(next ^ (next >>> 7), next | 61);
    return ((next ^ (next >>> 14)) >>> 0) / 4294967296;
  };
}

export function createGame(options = {}) {
  const config = typeof options === "function" ? { random: options } : options;
  const mode = config.mode ?? "standard";
  if (!GAME_MODES[mode]) throw new RangeError(`Unknown game mode: ${mode}`);
  const dailyDate = mode === "daily" ? (config.dailyDate ?? new Date().toISOString().slice(0, 10)) : null;
  const random = config.random ?? (mode === "daily" ? seededRandom(dailyDate) : Math.random);
  if (typeof random !== "function") throw new TypeError("random must be a function");

  return {
    cells: Array.from({ length: GRID_SIZE * GRID_SIZE }, () => ({
      bug: false,
      adjacent: 0,
      revealed: false,
      flagged: false,
      scanned: null
    })),
    random,
    generated: false,
    mode,
    bugCount: GAME_MODES[mode].bugCount,
    dailyDate,
    status: "ready",
    uptime: 100,
    startedAt: null,
    endedAt: null,
    incident: null,
    powerups: { hint: 1, shield: 1, undo: 1, scan: 1 },
    shieldArmed: false,
    hintIndex: null,
    safeStreak: 0,
    pendingReward: false,
    undoSnapshot: null
  };
}

function generateBoard(state, safeIndex) {
  const cells = state.cells.map((cell) => ({ ...cell }));
  const candidates = cells.map((_, index) => index).filter((index) => index !== safeIndex);
  for (let i = candidates.length - 1; i > 0; i -= 1) {
    const j = Math.floor(state.random() * (i + 1));
    [candidates[i], candidates[j]] = [candidates[j], candidates[i]];
  }
  for (const index of candidates.slice(0, state.bugCount)) cells[index].bug = true;
  for (let index = 0; index < cells.length; index += 1) {
    cells[index].adjacent = neighborsOf(index).filter((neighbor) => cells[neighbor].bug).length;
  }
  return cells;
}

export function toggleFlag(state, index) {
  if (!Number.isInteger(index) || index < 0 || index >= state.cells.length ||
      state.status === "won" || state.status === "lost" || state.pendingReward ||
      state.cells[index].revealed) return state;
  const placing = !state.cells[index].flagged;
  if (placing && state.cells.filter((cell) => cell.flagged).length >= state.bugCount) return state;
  const cells = state.cells.slice();
  cells[index] = { ...cells[index], flagged: placing };
  return { ...state, cells, hintIndex: state.hintIndex === index && placing ? null : state.hintIndex };
}

export function reveal(state, index, now = Date.now(), incidents = []) {
  if (!Number.isInteger(index) || index < 0 || index >= state.cells.length ||
      state.status === "won" || state.status === "lost" || state.pendingReward ||
      state.cells[index].flagged || state.cells[index].revealed) return { state, event: "none" };

  const cells = state.generated ? state.cells.map((cell) => ({ ...cell })) : generateBoard(state, index);
  const next = {
    ...state,
    cells,
    generated: true,
    status: "playing",
    startedAt: state.startedAt ?? now,
    incident: null,
    hintIndex: null
  };

  if (cells[index].bug) {
    cells[index].revealed = true;
    next.safeStreak = 0;
    next.undoSnapshot = state.undoSnapshot;
    if (state.shieldArmed) {
      next.shieldArmed = false;
      next.incident = { title: "Shield absorbed the hit", excuse: "Production took zero damage. Nice save." };
      return { state: next, event: "shield" };
    }
    const protectedMode = !GAME_MODES[state.mode].uptimeLoss;
    next.uptime = protectedMode ? state.uptime : Math.max(0, state.uptime - UPTIME_PENALTY);
    const incident = incidents.length
      ? incidents[Math.floor(state.random() * incidents.length)]
      : null;
    next.incident = incident;
    if (next.uptime === 0) {
      next.status = "lost";
      next.endedAt = now;
      return { state: next, event: "lose" };
    }
    return { state: next, event: protectedMode ? "practice-bug" : "bug" };
  }

  const queue = [index];
  const queued = new Set(queue);
  const revealedIndices = [];
  while (queue.length) {
    const current = queue.shift();
    if (cells[current].revealed || cells[current].flagged || cells[current].bug) continue;
    cells[current].revealed = true;
    revealedIndices.push(current);
    if (cells[current].adjacent === 0) {
      for (const neighbor of neighborsOf(current)) {
        if (!queued.has(neighbor)) {
          queued.add(neighbor);
          queue.push(neighbor);
        }
      }
    }
  }

  const safeStreak = state.safeStreak + 1;
  const earnedReward = safeStreak >= STREAK_LENGTH;
  next.safeStreak = earnedReward ? 0 : safeStreak;
  next.pendingReward = earnedReward;
  next.undoSnapshot = {
    revealedIndices,
    safeStreak: state.safeStreak,
    pendingReward: state.pendingReward
  };

  if (cells.filter((cell) => !cell.bug && !cell.revealed).length === 0) {
    next.status = "won";
    next.endedAt = now;
    return { state: next, event: "win" };
  }
  return { state: next, event: earnedReward ? "streak" : "reveal" };
}

export function useHelper(state, helper, index) {
  if (!HELPER_TYPES.includes(helper) || state.status !== "playing" || (state.pendingReward && helper !== "undo") ||
      !state.generated || state.powerups[helper] < 1) return { state, event: "none" };

  if (helper === "undo") {
    if (!state.undoSnapshot) return { state, event: "none" };
    const cells = state.cells.map((cell) => ({ ...cell }));
    for (const revealedIndex of state.undoSnapshot.revealedIndices) cells[revealedIndex].revealed = false;
    return {
      state: {
        ...state,
        cells,
        status: "playing",
        endedAt: null,
        hintIndex: null,
        safeStreak: state.undoSnapshot.safeStreak,
        pendingReward: state.undoSnapshot.pendingReward,
        undoSnapshot: null,
        powerups: { ...state.powerups, undo: state.powerups.undo - 1 }
      },
      event: "undo"
    };
  }

  if (helper === "scan") {
    if (!Number.isInteger(index) || index < 0 || index >= state.cells.length ||
        state.cells[index].revealed || state.cells[index].flagged) return { state, event: "none" };
    const cells = state.cells.slice();
    cells[index] = { ...cells[index], scanned: cells[index].adjacent };
    return {
      state: { ...state, cells, undoSnapshot: null, powerups: { ...state.powerups, scan: state.powerups.scan - 1 } },
      event: "scan"
    };
  }

  if (helper === "hint") {
    const safeTiles = state.cells.flatMap((cell, tileIndex) =>
      !cell.bug && !cell.revealed && !cell.flagged ? [tileIndex] : []
    );
    if (!safeTiles.length) return { state, event: "none" };
    const hintIndex = safeTiles[Math.floor(state.random() * safeTiles.length)];
    return {
      state: { ...state, hintIndex, undoSnapshot: null, powerups: { ...state.powerups, hint: state.powerups.hint - 1 } },
      event: "hint"
    };
  }

  return {
    state: {
      ...state,
      shieldArmed: true,
      undoSnapshot: null,
      powerups: { ...state.powerups, shield: state.powerups.shield - 1 }
    },
    event: "shield-armed"
  };
}

export function collectStreakReward(state, helper) {
  if (!state.pendingReward || !HELPER_TYPES.includes(helper) || state.powerups[helper] < 0) {
    return { state, event: "none" };
  }
  return {
    state: {
      ...state,
      powerups: { ...state.powerups, [helper]: state.powerups[helper] + 1 },
      pendingReward: false,
      undoSnapshot: null
    },
    event: "reward"
  };
}

export function remainingBugs(state) {
  return state.bugCount - state.cells.filter((cell) => cell.flagged).length;
}

export function elapsedSeconds(state, now = Date.now()) {
  if (state.startedAt === null) return 0;
  return Math.max(0, Math.floor(((state.endedAt ?? now) - state.startedAt) / 1000));
}

export function scoreValue(state, seconds = elapsedSeconds(state)) {
  return Math.round(state.uptime * 0.6 + Math.max(0, 120 - seconds) / 3);
}

export function scoreGrade(state, seconds = elapsedSeconds(state)) {
  if (state.status !== "won") return "F";
  const score = scoreValue(state, seconds);
  return score >= 90 ? "S" : score >= 75 ? "A" : score >= 60 ? "B" : "C";
}

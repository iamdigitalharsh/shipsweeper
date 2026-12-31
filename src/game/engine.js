export const GRID_SIZE = 8;
export const BUG_COUNT = 10;
export const UPTIME_PENALTY = 35;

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

export function createGame(random = Math.random) {
  return {
    cells: Array.from({ length: GRID_SIZE * GRID_SIZE }, () => ({
      bug: false,
      adjacent: 0,
      revealed: false,
      flagged: false
    })),
    random,
    generated: false,
    status: "ready",
    uptime: 100,
    startedAt: null,
    endedAt: null,
    incident: null
  };
}

function generateBoard(state, safeIndex) {
  const cells = state.cells.map((cell) => ({ ...cell }));
  const candidates = cells.map((_, index) => index).filter((index) => index !== safeIndex);
  for (let i = candidates.length - 1; i > 0; i -= 1) {
    const j = Math.floor(state.random() * (i + 1));
    [candidates[i], candidates[j]] = [candidates[j], candidates[i]];
  }
  for (const index of candidates.slice(0, BUG_COUNT)) cells[index].bug = true;
  for (let index = 0; index < cells.length; index += 1) {
    if (!cells[index].bug) {
      cells[index].adjacent = neighborsOf(index).filter((neighbor) => cells[neighbor].bug).length;
    }
  }
  return cells;
}

export function toggleFlag(state, index) {
  if (!Number.isInteger(index) || index < 0 || index >= state.cells.length ||
      state.status === "won" || state.status === "lost" || state.cells[index].revealed) return state;
  const placing = !state.cells[index].flagged;
  if (placing && state.cells.filter((cell) => cell.flagged).length >= BUG_COUNT) return state;
  const cells = state.cells.slice();
  cells[index] = { ...cells[index], flagged: placing };
  return { ...state, cells };
}

export function reveal(state, index, now = Date.now(), incidents = []) {
  if (!Number.isInteger(index) || index < 0 || index >= state.cells.length ||
      state.status === "won" || state.status === "lost" || state.cells[index].flagged ||
      state.cells[index].revealed) return { state, event: "none" };

  const cells = state.generated ? state.cells.map((cell) => ({ ...cell })) : generateBoard(state, index);
  const next = {
    ...state,
    cells,
    generated: true,
    status: "playing",
    startedAt: state.startedAt ?? now,
    incident: null
  };

  if (cells[index].bug) {
    next.uptime = Math.max(0, state.uptime - UPTIME_PENALTY);
    cells[index].revealed = true;
    const incident = incidents.length
      ? incidents[Math.floor(state.random() * incidents.length)]
      : null;
    next.incident = incident;
    if (next.uptime === 0) {
      next.status = "lost";
      next.endedAt = now;
    }
    return { state: next, event: next.status === "lost" ? "lose" : "bug" };
  }

  const queue = [index];
  const queued = new Set(queue);
  while (queue.length) {
    const current = queue.shift();
    if (cells[current].revealed || cells[current].flagged || cells[current].bug) continue;
    cells[current].revealed = true;
    if (cells[current].adjacent === 0) {
      for (const neighbor of neighborsOf(current)) {
        if (!queued.has(neighbor)) {
          queued.add(neighbor);
          queue.push(neighbor);
        }
      }
    }
  }

  if (cells.filter((cell) => !cell.bug && !cell.revealed).length === 0) {
    next.status = "won";
    next.endedAt = now;
    return { state: next, event: "win" };
  }
  return { state: next, event: "reveal" };
}

export function remainingBugs(state) {
  return BUG_COUNT - state.cells.filter((cell) => cell.flagged).length;
}

export function elapsedSeconds(state, now = Date.now()) {
  if (state.startedAt === null) return 0;
  return Math.max(0, Math.floor(((state.endedAt ?? now) - state.startedAt) / 1000));
}

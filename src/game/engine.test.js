import test from "node:test";
import assert from "node:assert/strict";
import {
  BUG_COUNT,
  HARD_BUG_COUNT,
  collectStreakReward,
  createGame,
  elapsedSeconds,
  remainingBugs,
  reveal,
  toggleFlag,
  useHelper
} from "./engine.js";
import {
  defaultSettings,
  emptyRecords,
  loadRecords,
  loadSettings,
  saveRecords,
  saveSettings,
  SETTINGS_KEY,
  updateRecords
} from "./storage.js";

const constantRandom = () => 0;

test("first reveal is always safe and populates the requested number of bugs", () => {
  const { state } = reveal(createGame(constantRandom), 0, 1000);
  assert.equal(state.cells[0].bug, false);
  assert.equal(state.generated, true);
  assert.equal(state.cells.filter((cell) => cell.bug).length, BUG_COUNT);
  assert.equal(state.cells[0].revealed, true);
});

test("revealing an empty area flood-fills connected safe tiles", () => {
  const opening = Array.from({ length: 64 }, (_, index) => {
    const { state } = reveal(createGame(constantRandom), index, 0);
    return state.cells[index].adjacent === 0 ? state : null;
  }).find(Boolean);
  assert.ok(opening, "at least one opening should expose an empty area");
  const state = opening;
  assert.ok(state.cells.filter((cell) => cell.revealed).length > 1);
  assert.ok(state.cells.filter((cell) => cell.revealed).every((cell) => !cell.bug));
});

test("shielding toggles safely and counts remaining bugs", () => {
  const state = toggleFlag(createGame(), 5);
  assert.equal(state.cells[5].flagged, true);
  assert.equal(remainingBugs(state), BUG_COUNT - 1);
  assert.equal(toggleFlag(state, 5).cells[5].flagged, false);
});

test("a bug removes 35 uptime and the third hit ends the run", () => {
  let state = reveal(createGame(constantRandom), 0, 0).state;
  const bugs = state.cells.flatMap((cell, index) => cell.bug ? [index] : []).slice(0, 3);
  for (let hit = 1; hit <= bugs.length; hit += 1) {
    const result = reveal(state, bugs[hit - 1], hit * 1000, [{ title: "Bug", excuse: "Oops" }]);
    state = result.state;
    assert.equal(state.uptime, Math.max(0, 100 - hit * 35));
    assert.equal(result.event, hit === bugs.length ? "lose" : "bug");
  }
  assert.equal(state.status, "lost");
  assert.equal(state.endedAt, 3000);
  assert.equal(elapsedSeconds(state), 3);
});

test("terminal state ignores further actions and winning requires all safe tiles", () => {
  let state = reveal(createGame(() => 0.999), 0, 100).state;
  for (let i = 0; i < state.cells.length && state.status !== "won"; i += 1) {
    if (!state.cells[i].bug && !state.cells[i].revealed) state = reveal(state, i, 200).state;
    if (state.pendingReward) state = collectStreakReward(state, "hint").state;
  }
  assert.equal(state.status, "won");
  assert.equal(reveal(state, 1, 300).event, "none");
  assert.equal(toggleFlag(state, 1), state);
});

test("hard and daily modes use their selected bug counts and daily seed", () => {
  const hard = reveal(createGame({ mode: "hard", random: constantRandom }), 0, 100).state;
  assert.equal(hard.cells.filter((cell) => cell.bug).length, HARD_BUG_COUNT);
  const daily = (date) => reveal(createGame({ mode: "daily", dailyDate: date }), 0, 100).state;
  const firstDay = daily("2027-01-01").cells.map((cell) => cell.bug);
  assert.deepEqual(firstDay, daily("2027-01-01").cells.map((cell) => cell.bug));
  assert.notDeepEqual(firstDay, daily("2027-01-02").cells.map((cell) => cell.bug));
});

test("hint selects a hidden safe tile and scan reveals a count without revealing its tile", () => {
  let state = reveal(createGame(constantRandom), 0, 100).state;
  const hint = useHelper(state, "hint");
  state = hint.state;
  assert.equal(hint.event, "hint");
  assert.equal(state.cells[state.hintIndex].bug, false);
  assert.equal(state.cells[state.hintIndex].revealed, false);

  const index = state.cells.findIndex((cell) => !cell.bug && !cell.revealed && !cell.flagged);
  const scan = useHelper(state, "scan", index);
  assert.equal(scan.event, "scan");
  assert.equal(scan.state.cells[index].scanned, scan.state.cells[index].adjacent);
  assert.equal(scan.state.cells[index].revealed, false);
});

test("armed shield absorbs one bug hit without losing uptime", () => {
  let state = reveal(createGame(constantRandom), 0, 100).state;
  state = useHelper(state, "shield").state;
  const bug = state.cells.findIndex((cell) => cell.bug);
  const result = reveal(state, bug, 200);
  assert.equal(result.event, "shield");
  assert.equal(result.state.uptime, 100);
  assert.equal(result.state.shieldArmed, false);
  assert.equal(result.state.powerups.shield, 0);
});

test("practice mode never loses uptime when a bug is revealed", () => {
  let state = reveal(createGame({ mode: "practice", random: constantRandom }), 0, 100).state;
  const bug = state.cells.findIndex((cell) => cell.bug);
  const result = reveal(state, bug, 200);
  assert.equal(result.event, "practice-bug");
  assert.equal(result.state.uptime, 100);
  assert.equal(result.state.status, "playing");
});

test("a five-safe streak offers a chosen helper charge", () => {
  let state = reveal(createGame(constantRandom), 0, 100).state;
  while (!state.pendingReward) {
    const index = state.cells.findIndex((cell) => !cell.bug && !cell.revealed && !cell.flagged && cell.adjacent > 0);
    assert.notEqual(index, -1, "a numbered safe tile should be available");
    state = reveal(state, index, 200).state;
  }
  assert.equal(state.powerups.hint, 1);
  const reward = collectStreakReward(state, "hint");
  assert.equal(reward.event, "reward");
  assert.equal(reward.state.powerups.hint, 2);
  assert.equal(reward.state.pendingReward, false);
});

test("undo can cancel a streak reward without reversing uptime", () => {
  let state = reveal(createGame(constantRandom), 0, 100).state;
  while (!state.pendingReward) {
    const index = state.cells.findIndex((cell) => !cell.bug && !cell.revealed && !cell.flagged && cell.adjacent > 0);
    state = reveal(state, index, 200).state;
  }
  const undo = useHelper(state, "undo");
  assert.equal(undo.event, "undo");
  assert.equal(undo.state.pendingReward, false);
  assert.equal(undo.state.safeStreak, 4);
  assert.equal(undo.state.powerups.undo, 0);
});

test("undo removes the entire last safe reveal cluster without changing uptime", () => {
  let cluster;
  for (let seed = 0; seed < 20 && !cluster; seed += 1) {
    for (let index = 0; index < 64 && !cluster; index += 1) {
      const state = reveal(createGame({ mode: "daily", dailyDate: `seed-${seed}` }), index, 100).state;
      if (state.status === "playing" && state.cells[index].adjacent === 0 &&
          state.undoSnapshot.revealedIndices.length > 1) cluster = state;
    }
  }
  assert.ok(cluster, "a non-winning opening cluster should be available in the seeded fixtures");
  const uptime = cluster.uptime;
  const revealed = cluster.undoSnapshot.revealedIndices;
  const undo = useHelper(cluster, "undo");
  assert.equal(undo.event, "undo");
  assert.equal(undo.state.uptime, uptime);
  assert.ok(revealed.every((index) => !undo.state.cells[index].revealed));
});

test("local settings and records persist with validated browser storage", () => {
  const data = new Map();
  const storage = {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => data.set(key, value)
  };
  const settings = { ...defaultSettings(), theme: "light", muted: true };
  saveSettings(storage, settings);
  assert.deepEqual(loadSettings(storage), settings);
  data.set(SETTINGS_KEY, "{");
  assert.throws(() => loadSettings(storage), /not valid JSON/);
  data.delete(SETTINGS_KEY);
  const game = { mode: "standard", status: "won", uptime: 95 };
  const records = updateRecords(emptyRecords(), game, 42, "S");
  saveRecords(storage, records);
  assert.deepEqual(loadRecords(storage), records);
  assert.equal(records.bestByMode.standard.time, 42);
  assert.equal(records.bestByMode.standard.score, 83);
  assert.equal(records.currentWinStreak, 1);
});

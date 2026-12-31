import test from "node:test";
import assert from "node:assert/strict";
import { BUG_COUNT, createGame, elapsedSeconds, remainingBugs, reveal, toggleFlag } from "./engine.js";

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
    if (!state.cells[i].bug) state = reveal(state, i, 200).state;
  }
  assert.equal(state.status, "won");
  assert.equal(reveal(state, 1, 300).event, "none");
  assert.equal(toggleFlag(state, 1), state);
});

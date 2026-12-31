import { BUG_COUNT, elapsedSeconds, remainingBugs } from "../game/engine.js";

const formatTime = (seconds) => `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;

function scoreTitle(state, seconds) {
  if (state.status === "won") return state.uptime === 100 ? "Zero-Downtime Legend" : "Prod's Favorite Person";
  if (state.uptime <= 35) return "Friday Deploy Survivor";
  if (seconds < 30) return "Main Branch Gambler";
  return "It Was Staging, Right?";
}

function renderCard(state, now) {
  if (state.status !== "won" && state.status !== "lost") return "";
  const seconds = elapsedSeconds(state, now);
  return `<section class="result-card" aria-live="polite">
    <div class="result-sticker">${state.status === "won" ? "🚀 SHIPPED" : "🧯 INCIDENT"}</div>
    <p class="eyebrow">DEPLOY REPORT · ${formatTime(seconds)}</p>
    <h2>${scoreTitle(state, seconds)}</h2>
    <p class="result-copy">${state.status === "won" ? "All clear. Production is looking dangerously stable." : "The incident channel is typing… but you can run it back."}</p>
    <div class="result-stats"><span><b>${state.uptime}%</b><small>uptime left</small></span><span><b>${formatTime(seconds)}</b><small>time to ${state.status === "won" ? "ship" : "oops"}</small></span></div>
    <button class="button primary copy-score" data-action="share">Copy score to clipboard</button>
    <button class="button quiet play-again" data-action="restart">Ship another build ↗</button>
  </section>`;
}

function cellLabel(cell, index) {
  if (cell.flagged) return `Tile ${index + 1}, shielded`;
  if (!cell.revealed) return `Tile ${index + 1}, unrevealed`;
  if (cell.bug) return `Tile ${index + 1}, breaking bug`;
  return `Tile ${index + 1}, ${cell.adjacent ? `${cell.adjacent} nearby bugs` : "clear"}`;
}

function renderCell(cell, index, status) {
  const classes = ["tile", cell.revealed ? "revealed" : "", cell.flagged ? "flagged" : "", cell.bug && cell.revealed ? "bug" : ""].filter(Boolean).join(" ");
  const face = cell.flagged ? "◈" : cell.revealed ? (cell.bug ? "✹" : cell.adjacent || "") : "";
  return `<button class="${classes}" data-index="${index}" aria-label="${cellLabel(cell, index)}" ${status === "won" || status === "lost" ? "disabled" : ""}>${face}</button>`;
}

export function render(root, state, { muted, shieldMode, notice, now = Date.now() }) {
  const uptime = state.uptime;
  const statusText = state.status === "ready" ? "READY TO SHIP" : state.status === "playing" ? "PRODUCTION LIVE" : state.status === "won" ? "ALL SYSTEMS GO" : "DEPLOY FAILED";
  root.innerHTML = `<main class="shell">
    <header class="topbar"><a class="wordmark" href="#" aria-label="ShipSweeper home"><span class="brand-icon">▦</span> ship<span>sweeper</span></a>
      <button class="sound-toggle" data-action="mute" aria-label="${muted ? "Unmute sound" : "Mute sound"}">${muted ? "◌" : "♫"} <span>${muted ? "sound off" : "sound on"}</span></button>
    </header>
    <section class="intro">
      <div><span class="sticker">PROD IS CALLING</span><h1>Ship it.<br><span>Maybe.</span></h1>
      <p>8 pull requests. 10 breaking bugs. One production environment you definitely shouldn’t be touching.</p></div>
      <div class="intro-doodle" aria-hidden="true"><span>🚀</span><i>✦</i><b>deploy<br>carefully?</b></div>
    </section>
    <section class="game-panel" aria-label="ShipSweeper game">
      <div class="status-row">
        <div class="status-label"><span class="live-dot ${state.status === "lost" ? "offline" : ""}"></span><span>${statusText}</span></div>
        <div class="stat"><span class="stat-icon">◷</span><span id="timer">${formatTime(elapsedSeconds(state, now))}</span></div>
        <div class="stat bugs-stat"><span class="stat-icon">✹</span><span><b id="bugs-left">${remainingBugs(state)}</b><small> bugs left</small></span></div>
        <div class="uptime-stat"><div class="uptime-copy"><span>UPTIME</span><b id="uptime-value">${uptime}%</b></div><div class="uptime-track" role="progressbar" aria-label="Uptime" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${uptime}"><span style="width:${uptime}%"></span></div></div>
      </div>
      <div class="board-heading"><div><span class="eyebrow">PULL REQUESTS</span><h2>Ready to ship <span>↘</span></h2></div><span class="board-count">8 × 8 GRID</span></div>
      <div class="board ${shieldMode ? "shield-mode" : ""}" role="group" aria-label="8 by 8 pull request grid">${state.cells.map((cell, index) => renderCell(cell, index, state.status)).join("")}</div>
      <div class="board-controls"><span class="hint"><kbd>↖</kbd> click to ship <span>·</span> <kbd>↗</kbd> right-click to shield</span><button class="button mode-button ${shieldMode ? "selected" : ""}" data-action="mode">${shieldMode ? "◈ Shield mode on" : "◈ Shield a PR"}</button></div>
    </section>
    <footer><span>MADE FOR THE DEPLOY-ANXIOUS</span><span>NO BACKEND. NO PRESSURE. (A LITTLE PRESSURE.)</span></footer>
    ${notice ? `<div class="toast ${notice.kind}" role="status"><span class="toast-icon">${notice.kind === "bug" ? "✹" : notice.kind === "win" ? "✦" : "↗"}</span><div><b>${notice.title}</b><span>${notice.message}</span></div><button data-action="dismiss" aria-label="Dismiss notification">×</button></div>` : ""}
    ${renderCard(state, now)}
  </main>`;
}

export function renderTimer(root, state, now = Date.now()) {
  const timer = root.querySelector("#timer");
  if (timer) timer.textContent = formatTime(elapsedSeconds(state, now));
}

export function shareText(state, now = Date.now()) {
  const seconds = elapsedSeconds(state, now);
  return `ShipSweeper: ${scoreTitle(state, seconds)} · ${formatTime(seconds)} · ${state.uptime}% uptime. Can you keep prod alive?`;
}

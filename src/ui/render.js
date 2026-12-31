import { GAME_MODES, elapsedSeconds, remainingBugs, scoreGrade, scoreValue } from "../game/engine.js";
import { THEMES } from "../game/storage.js";

const formatTime = (seconds) => `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
const modeLabel = (mode) => GAME_MODES[mode].label;
const themeLabels = {
  remix: "GitHub Remix",
  dark: "Dark dot-grid",
  aurora: "Aurora",
  matrix: "Matrix",
  space: "Starfield",
  light: "Light"
};
const helperDetails = {
  hint: ["✦", "Hint", "Highlight a safe tile"],
  shield: ["⬡", "Shield", "Absorb the next bug hit"],
  undo: ["↶", "Undo", "Undo the last safe reveal"],
  scan: ["⌕", "Scan", "Inspect a tile's nearby bugs"]
};

function scoreTitle(state, seconds) {
  if (state.status === "won") {
    if (scoreGrade(state, seconds) === "S") return "Zero-Downtime Legend";
    if (state.mode === "daily") return "Daily Deploy Champion";
    return "Prod's Favorite Person";
  }
  if (state.uptime <= 35) return "Friday Deploy Survivor";
  if (seconds < 30) return "Main Branch Gambler";
  return "It Was Staging, Right?";
}

function renderRecordSummary(state, records) {
  const record = records.bestByMode[state.mode];
  const bestTime = record?.time === undefined || record.time === null ? "—" : formatTime(record.time);
  const bestUptime = record?.uptime === undefined || record.uptime === null ? "—" : `${record.uptime}%`;
  const bestScore = record?.score === undefined || record.score === null ? "—" : record.score;
  return `<div class="record-strip" aria-label="Personal records">
    <span><b>${bestTime}</b><small>BEST TIME</small></span>
    <span><b>${bestUptime}</b><small>BEST UPTIME</small></span>
    <span><b>${bestScore}</b><small>BEST SCORE</small></span>
    <span><b>${records.currentWinStreak}</b><small>WIN STREAK</small></span>
    <span><b>${records.bestWinStreak}</b><small>BEST STREAK</small></span>
  </div>`;
}

function renderCell(cell, index, state, interactionMode) {
  const revealed = cell.revealed;
  const face = cell.flagged ? "◈"
    : revealed ? (cell.bug ? "✹" : cell.adjacent || "")
      : cell.scanned !== null ? cell.scanned
        : state.hintIndex === index ? "✦" : "";
  const classes = [
    "tile",
    revealed ? "revealed" : "",
    cell.flagged ? "flagged" : "",
    cell.bug && revealed ? "bug" : "",
    cell.scanned !== null && !revealed ? "scanned" : "",
    state.hintIndex === index && !revealed ? "hinted" : ""
  ].filter(Boolean).join(" ");
  const label = cell.flagged ? `Tile ${index + 1}, shielded`
    : cell.bug && revealed ? `Tile ${index + 1}, breaking bug`
      : cell.scanned !== null && !revealed ? `Tile ${index + 1}, scan found ${cell.scanned} nearby bugs`
        : state.hintIndex === index && !revealed ? `Tile ${index + 1}, hint: likely safe`
          : !revealed ? `Tile ${index + 1}, unrevealed`
            : `Tile ${index + 1}, ${cell.adjacent ? `${cell.adjacent} nearby bugs` : "clear"}`;
  const title = interactionMode === "scan" ? "Inspect this tile" : "Reveal this pull request";
  return `<button class="${classes}" data-index="${index}" aria-label="${label}" title="${title}" ${state.status === "won" || state.status === "lost" || state.pendingReward ? "disabled" : ""}>${face}</button>`;
}

function renderSettings(settings, settingsOpen) {
  if (!settingsOpen) return "";
  return `<section class="settings-panel" aria-label="Game settings">
    <div class="settings-heading"><div><span class="eyebrow">PREFERENCES</span><h2>Make it yours</h2></div><button class="icon-button" data-action="close-settings" aria-label="Close settings">×</button></div>
    <label class="setting-field">Background theme<select data-setting="theme">${THEMES.map((theme) => `<option value="${theme}" ${settings.theme === theme ? "selected" : ""}>${themeLabels[theme]}</option>`).join("")}</select></label>
    <label class="setting-toggle"><span><b>Sound effects</b><small>Procedural, no audio files</small></span><input type="checkbox" data-setting="muted" ${settings.muted ? "" : "checked"}></label>
    <label class="setting-toggle"><span><b>Reduce motion</b><small>Keep transitions calm</small></span><input type="checkbox" data-setting="reducedMotion" ${settings.reducedMotion ? "checked" : ""}></label>
    <button class="button quiet tutorial-again" data-action="show-tutorial">Show the quick guide</button>
  </section>`;
}

function renderTutorial(dismissed) {
  if (dismissed) return "";
  return `<section class="tutorial-card">
    <div><span class="tutorial-sticker">30-SECOND BRIEFING</span><h2>Ship safe. Save prod.</h2>
      <p>Open safe PRs to clear the board. Numbers count nearby bugs. Shield suspicious tiles; three unprotected bugs take uptime to zero. Find every safe PR to win.</p></div>
    <button data-action="dismiss-tutorial" class="icon-button" aria-label="Dismiss tutorial">×</button>
  </section>`;
}

function renderHelpers(state, interactionMode) {
  const labels = {
    hint: state.powerups.hint,
    shield: state.powerups.shield,
    undo: state.powerups.undo,
    scan: state.powerups.scan
  };
  return `<section class="helpers-panel" aria-label="Power-up tray">
    <div class="helpers-heading"><div><span class="eyebrow">DEPLOY TOOLKIT</span><h3>Backup plans</h3></div><span class="streak-badge">✦ ${state.safeStreak}/${5} safe streak</span></div>
    <div class="helper-grid">${Object.entries(helperDetails).map(([key, [icon, name, description]]) => {
      const active = (key === "shield" && state.shieldArmed) || (key === "scan" && interactionMode === "scan");
        const disabled = state.status !== "playing" || (state.pendingReward && key !== "undo") ||
        (key === "undo" ? !state.undoSnapshot || labels[key] < 1 : labels[key] < 1) ||
        (key === "shield" && state.shieldArmed);
      return `<button class="helper-button ${active ? "active" : ""}" data-action="helper" data-helper="${key}" ${disabled ? "disabled" : ""}>
        <span class="helper-icon">${icon}</span><span class="helper-copy"><b>${name}</b><small>${description}</small></span><span class="helper-count">${key === "shield" && state.shieldArmed ? "ARMED" : `×${labels[key]}`}</span>
      </button>`;
    }).join("")}</div>
    ${interactionMode === "scan" ? `<p class="mode-hint" role="status">Choose a tile to scan its nearby bug count. <button data-action="cancel-scan">Cancel</button></p>` : ""}
  </section>`;
}

function renderRewardPrompt(state) {
  if (!state.pendingReward) return "";
  return `<div class="reward-backdrop"><section class="reward-prompt" role="dialog" aria-modal="true" aria-labelledby="reward-title">
    <span class="reward-sticker">SAFE STREAK ✦</span><p class="eyebrow">FIVE SAFE REVEALS</p><h2 id="reward-title">Pick a helper charge</h2>
    <p>Choose one tool to add to your deploy kit.</p>
    <div class="reward-options">${Object.entries(helperDetails).map(([key, [icon, name]]) => `<button class="button reward-choice" data-action="claim-reward" data-helper="${key}">${icon} ${name}</button>`).join("")}</div>
    ${state.status === "playing" && state.undoSnapshot && state.powerups.undo > 0 ? `<button class="button quiet undo-streak" data-action="helper" data-helper="undo">Undo the last safe reveal instead</button>` : ""}
  </section></div>`;
}

function renderCard(state, records, now) {
  if (state.status !== "won" && state.status !== "lost") return "";
  const seconds = elapsedSeconds(state, now);
  const record = records.bestByMode[state.mode];
  const grade = scoreGrade(state, seconds);
  const runLabel = state.mode === "daily" ? `DAILY · ${state.dailyDate}` : modeLabel(state.mode).toUpperCase();
  return `<section class="result-card ${state.status}" aria-live="polite">
    <div class="result-sticker">${state.status === "won" ? "🚀 SHIPPED" : "🧯 INCIDENT"}</div>
    <p class="eyebrow">${runLabel} · ${formatTime(seconds)}</p>
    <h2>${scoreTitle(state, seconds)}</h2>
    <p class="result-copy">${state.status === "won" ? "All clear. Production is looking dangerously stable." : "The incident channel is typing… but you can run it back."}</p>
    <div class="grade-stamp">${grade}<small>GRADE</small></div>
    <div class="result-stats"><span><b>${state.uptime}%</b><small>uptime left</small></span><span><b>${formatTime(seconds)}</b><small>time to ${state.status === "won" ? "ship" : "oops"}</small></span></div>
    <p class="score-points">DEPLOY SCORE <b>${scoreValue(state, seconds)}</b> / 100</p>
    <p class="personal-best">${record ? `Personal best: ${formatTime(record.time)} · ${record.uptime}% uptime · ${record.score} pts` : "Your score stays on this device."}</p>
    ${state.pendingReward ? `<p class="reward-note">Choose your streak bonus after closing this report.</p>` : ""}
    <button class="button primary copy-score" data-action="share">Copy score to clipboard</button>
    <button class="button quiet play-again" data-action="restart">Ship another build ↗</button>
  </section>`;
}

export function render(root, state, {
  settings,
  records,
  settingsOpen,
  shieldMode,
  interactionMode,
  notice,
  storageError,
  now = Date.now()
}) {
  root.dataset.theme = settings.theme;
  root.dataset.reducedMotion = String(settings.reducedMotion);
  const uptime = state.uptime;
  const statusText = state.status === "ready" ? "READY TO SHIP" : state.status === "playing" ? "PRODUCTION LIVE" : state.status === "won" ? "ALL SYSTEMS GO" : "DEPLOY FAILED";
  const modeOptions = Object.entries(GAME_MODES).map(([mode, config]) =>
    `<option value="${mode}" ${state.mode === mode ? "selected" : ""}>${config.label}${mode === "hard" ? " · 14 bugs" : mode === "daily" ? " · UTC board" : ""}</option>`
  ).join("");

  root.innerHTML = `<main class="shell">
    <header class="topbar"><a class="wordmark" href="#" aria-label="ShipSweeper home"><span class="brand-icon">▦</span> ship<span>sweeper</span></a>
      <div class="header-actions"><button class="sound-toggle" data-action="mute" aria-label="${settings.muted ? "Unmute sound" : "Mute sound"}">${settings.muted ? "◌" : "♫"} <span>${settings.muted ? "sound off" : "sound on"}</span></button>
      <button class="settings-trigger" data-action="settings" aria-expanded="${settingsOpen}">⚙ <span>Settings</span></button></div>
    </header>
    ${renderSettings(settings, settingsOpen)}
    <section class="intro">
      <div><span class="sticker">PROD IS CALLING</span><h1>Ship it.<br><span>Maybe.</span></h1>
      <p>8 pull requests. ${state.bugCount} breaking bugs. One production environment you definitely shouldn’t be touching.</p></div>
      <div class="intro-doodle" aria-hidden="true"><span>🚀</span><i>✦</i><b>deploy<br>carefully?</b></div>
    </section>
    ${renderRecordSummary(state, records)}
    ${renderTutorial(settings.tutorialDismissed)}
    <section class="game-panel" aria-label="ShipSweeper game">
      <div class="status-row">
        <div class="status-label"><span class="live-dot ${state.status === "lost" ? "offline" : ""}"></span><span>${statusText}</span></div>
        <div class="stat"><span class="stat-icon">◷</span><span id="timer">${formatTime(elapsedSeconds(state, now))}</span></div>
        <div class="stat bugs-stat"><span class="stat-icon">✹</span><span><b id="bugs-left">${remainingBugs(state)}</b><small> bugs left</small></span></div>
        <div class="uptime-stat"><div class="uptime-copy"><span>UPTIME</span><b id="uptime-value">${uptime}%</b></div><div class="uptime-track" role="progressbar" aria-label="Uptime" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${uptime}"><span style="width:${uptime}%"></span></div></div>
      </div>
      <div class="board-heading"><div><span class="eyebrow">PULL REQUESTS · ${modeLabel(state.mode).toUpperCase()}</span><h2>Ready to ship <span>↘</span></h2></div>
        <label class="mode-picker">MODE<select data-setting="mode" ${state.status === "playing" || state.pendingReward ? "disabled" : ""}>${modeOptions}</select></label>
      </div>
      ${state.mode === "daily" ? `<p class="daily-note">Daily seed · ${state.dailyDate} UTC</p>` : ""}
      <div class="board ${shieldMode ? "shield-mode" : ""} ${interactionMode === "scan" ? "scan-mode" : ""}" role="group" aria-label="8 by 8 pull request grid">${state.cells.map((cell, index) => renderCell(cell, index, state, interactionMode)).join("")}</div>
      <div class="board-controls"><span class="hint">${interactionMode === "scan" ? "Tap a tile to inspect it" : "<kbd>↖</kbd> click to ship <span>·</span> <kbd>↗</kbd> right-click to shield"}</span><button class="button mode-button ${shieldMode ? "selected" : ""}" data-action="flag-mode">${shieldMode ? "◈ Shield mode on" : "◈ Shield a PR"}</button></div>
      ${renderHelpers(state, interactionMode)}
    </section>
    <footer><span>MADE FOR THE DEPLOY-ANXIOUS</span><span>NO BACKEND · PERSONAL RECORDS STAY HERE</span></footer>
    ${storageError ? `<div class="storage-warning" role="status">${storageError}</div>` : ""}
    ${notice ? `<div class="toast ${notice.kind}" role="status"><span class="toast-icon">${notice.kind === "bug" ? "✹" : notice.kind === "win" ? "✦" : "↗"}</span><div><b>${notice.title}</b><span>${notice.message}</span></div><button data-action="dismiss" aria-label="Dismiss notification">×</button></div>` : ""}
    ${renderCard(state, records, now)}
    ${renderRewardPrompt(state)}
  </main>`;
}

export function renderTimer(root, state, now = Date.now()) {
  const timer = root.querySelector("#timer");
  if (timer) timer.textContent = formatTime(elapsedSeconds(state, now));
}

export function shareText(state, now = Date.now()) {
  const seconds = elapsedSeconds(state, now);
  const mode = state.mode === "daily" ? `Daily ${state.dailyDate}` : modeLabel(state.mode);
  return `ShipSweeper ${mode}: ${scoreTitle(state, seconds)} · ${scoreValue(state, seconds)} points · Grade ${scoreGrade(state, seconds)} · ${formatTime(seconds)} · ${state.uptime}% uptime. Can you keep prod alive?`;
}

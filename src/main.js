import "./styles/theme.css";
import * as sfx from "./audio/sfx.js";
import {
  collectStreakReward,
  createGame,
  elapsedSeconds,
  reveal,
  scoreGrade,
  toggleFlag,
  useHelper
} from "./game/engine.js";
import { incidents } from "./data/incidents.js";
import {
  defaultSettings,
  emptyRecords,
  loadRecords,
  loadSettings,
  saveRecords,
  saveSettings,
  updateRecords
} from "./game/storage.js";
import { render, renderTimer, shareText } from "./ui/render.js";

const root = document.querySelector("#app");
let storage;
let settings = defaultSettings();
let records = emptyRecords();
let storageError = "";
let game = createGame({ mode: "standard" });
let shieldMode = false;
let interactionMode = "ship";
let settingsOpen = false;
let notice = null;
let noticeTimeout;

try {
  storage = window.localStorage;
} catch (error) {
  storageError = `Browser storage unavailable: ${error.message}`;
}
if (storage) {
  try {
    settings = loadSettings(storage);
  } catch (error) {
    storageError = `Saved preferences unavailable: ${error.message}`;
  }
  try {
    records = loadRecords(storage);
  } catch (error) {
    storageError = [storageError, `Saved records unavailable: ${error.message}`].filter(Boolean).join(" ");
  }
}
sfx.setMuted(settings.muted);

function draw() {
  render(root, game, {
    settings,
    records,
    settingsOpen,
    shieldMode,
    interactionMode,
    notice,
    storageError
  });
}

function showNotice(nextNotice) {
  notice = nextNotice;
  clearTimeout(noticeTimeout);
  noticeTimeout = setTimeout(() => {
    notice = null;
    draw();
  }, 4200);
}

function persistSettings() {
  try {
    if (!storage) throw new Error("This browser does not allow local storage.");
    saveSettings(storage, settings);
    storageError = "";
  } catch (error) {
    storageError = `Settings could not be saved: ${error.message}`;
  }
}

function setSetting(key, value) {
  settings = { ...settings, [key]: value };
  persistSettings();
  draw();
}

function finishRun() {
  const seconds = elapsedSeconds(game);
  records = updateRecords(records, game, seconds, scoreGrade(game, seconds));
  try {
    if (!storage) throw new Error("This browser does not allow local storage.");
    saveRecords(storage, records);
    storageError = "";
  } catch (error) {
    storageError = `Run finished, but personal records could not be saved: ${error.message}`;
  }
}

function runHelper(helper) {
  const result = useHelper(game, helper);
  if (result.event === "none") return;
  game = result.state;
  switch (result.event) {
    case "hint":
      showNotice({ kind: "win", title: "A likely-safe PR is glowing", message: "Ship the highlighted tile to keep your streak going." });
      break;
    case "shield-armed":
      showNotice({ kind: "win", title: "Emergency shield armed", message: "Your next bug hit won't cost uptime." });
      break;
    case "undo":
      showNotice({ kind: "info", title: "Last safe deploy rolled back", message: "Uptime damage and bug hits were not undone." });
      break;
    default:
      break;
  }
  draw();
}

function handleReveal(index) {
  const result = reveal(game, index, Date.now(), incidents);
  if (result.event === "none") return;
  game = result.state;
  if (result.event === "bug" || result.event === "lose") {
    sfx.error();
    showNotice({
      kind: "bug",
      title: game.incident?.title ?? "Breaking bug found",
      message: game.incident?.excuse ?? `Uptime dropped by 35%. ${game.uptime}% remains.`
    });
  } else if (result.event === "practice-bug") {
    sfx.error();
    showNotice({
      kind: "info",
      title: game.incident?.title ?? "Practice incident",
      message: `Practice mode keeps uptime at ${game.uptime}%. ${game.incident?.excuse ?? ""}`
    });
  } else if (result.event === "shield") {
    sfx.celebrate();
    showNotice({ kind: "win", title: "Shield absorbed the bug", message: "Uptime is untouched. Clean save." });
  } else if (result.event === "win") {
    sfx.celebrate();
    showNotice({ kind: "win", title: "Every PR shipped!", message: "Production is still standing. Iconic." });
    finishRun();
  } else if (result.event === "streak") {
    sfx.celebrate();
    showNotice({ kind: "win", title: "Five-safe streak!", message: "Choose one helper charge to add to your toolkit." });
  } else {
    sfx.click();
    if (game.cells[index].adjacent === 0) sfx.celebrate();
  }
  if (result.event === "lose") finishRun();
  draw();
}

function handleTile(index) {
  if (interactionMode === "scan") {
    const result = useHelper(game, "scan", index);
    if (result.event === "none") return;
    game = result.state;
    interactionMode = "ship";
    showNotice({
      kind: "info",
      title: `Scan: ${game.cells[index].scanned} nearby bug${game.cells[index].scanned === 1 ? "" : "s"}`,
      message: "The PR stays unrevealed. Use the number to choose your next move."
    });
    draw();
    return;
  }
  if (shieldMode) {
    const updated = toggleFlag(game, index);
    if (updated !== game) {
      const placing = !game.cells[index].flagged;
      game = updated;
      if (placing) sfx.flag();
      draw();
    }
    return;
  }
  handleReveal(index);
}

root.addEventListener("click", async (event) => {
  const action = event.target.closest("[data-action]");
  if (action) {
    switch (action.dataset.action) {
      case "mute":
        setSetting("muted", !settings.muted);
        sfx.setMuted(settings.muted);
        break;
      case "settings":
        settingsOpen = !settingsOpen;
        draw();
        break;
      case "close-settings":
        settingsOpen = false;
        draw();
        break;
      case "flag-mode":
        shieldMode = !shieldMode;
        interactionMode = "ship";
        draw();
        break;
      case "helper":
        if (action.dataset.helper === "scan") {
          if (!game.powerups.scan || game.status !== "playing") return;
          interactionMode = interactionMode === "scan" ? "ship" : "scan";
          shieldMode = false;
          draw();
        } else {
          runHelper(action.dataset.helper);
        }
        break;
      case "cancel-scan":
        interactionMode = "ship";
        draw();
        break;
      case "claim-reward": {
        const result = collectStreakReward(game, action.dataset.helper);
        if (result.event !== "none") {
          game = result.state;
          showNotice({ kind: "win", title: "Toolkit upgraded", message: `${action.dataset.helper} charge added.` });
          draw();
        }
        break;
      }
      case "dismiss-tutorial":
        setSetting("tutorialDismissed", true);
        break;
      case "show-tutorial":
        settingsOpen = false;
        setSetting("tutorialDismissed", false);
        break;
      case "restart":
        game = createGame({ mode: game.mode });
        notice = null;
        shieldMode = false;
        interactionMode = "ship";
        draw();
        break;
      case "dismiss":
        notice = null;
        draw();
        break;
      case "share":
        try {
          await navigator.clipboard.writeText(shareText(game));
          showNotice({ kind: "win", title: "Score copied!", message: "Paste it wherever the deploy stories live." });
        } catch {
          showNotice({ kind: "info", title: "Clipboard unavailable", message: "Your browser blocked clipboard access. Try the game again on HTTPS." });
        }
        draw();
        break;
      default:
        break;
    }
    return;
  }
  const tile = event.target.closest(".tile");
  if (tile) handleTile(Number(tile.dataset.index));
});

root.addEventListener("change", (event) => {
  const setting = event.target.dataset.setting;
  if (setting === "theme") {
    setSetting("theme", event.target.value);
  } else if (setting === "muted") {
    setSetting("muted", !event.target.checked);
    sfx.setMuted(settings.muted);
  } else if (setting === "reducedMotion") {
    setSetting("reducedMotion", event.target.checked);
  } else if (setting === "mode") {
    game = createGame({ mode: event.target.value });
    notice = null;
    interactionMode = "ship";
    shieldMode = false;
    draw();
  }
});

root.addEventListener("contextmenu", (event) => {
  const tile = event.target.closest(".tile");
  if (!tile) return;
  event.preventDefault();
  const updated = toggleFlag(game, Number(tile.dataset.index));
  if (updated !== game) {
    const placing = !game.cells[Number(tile.dataset.index)].flagged;
    game = updated;
    if (placing) sfx.flag();
    draw();
  }
});

draw();
setInterval(() => renderTimer(root, game), 1000);

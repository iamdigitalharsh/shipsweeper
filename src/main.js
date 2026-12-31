import "./styles/theme.css";
import * as sfx from "./audio/sfx.js";
import { createGame, reveal, toggleFlag } from "./game/engine.js";
import { incidents } from "./data/incidents.js";
import { render, renderTimer, shareText } from "./ui/render.js";

const root = document.querySelector("#app");
let game = createGame();
let muted = false;
let shieldMode = false;
let notice = null;
let noticeTimeout;

function draw() {
  render(root, game, { muted, shieldMode, notice });
}

function showNotice(nextNotice) {
  notice = nextNotice;
  clearTimeout(noticeTimeout);
  noticeTimeout = setTimeout(() => {
    notice = null;
    draw();
  }, 4200);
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
  } else if (result.event === "win") {
    sfx.celebrate();
    showNotice({ kind: "win", title: "Every PR shipped!", message: "Production is still standing. Iconic." });
  } else {
    sfx.click();
    if (result.event === "reveal" && game.cells[index].adjacent === 0) sfx.celebrate();
  }
  draw();
}

root.addEventListener("click", async (event) => {
  const action = event.target.closest("[data-action]");
  if (action) {
    switch (action.dataset.action) {
      case "mute":
        muted = !muted;
        sfx.setMuted(muted);
        draw();
        break;
      case "mode":
        shieldMode = !shieldMode;
        draw();
        break;
      case "restart":
        game = createGame();
        notice = null;
        shieldMode = false;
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
  if (!tile) return;
  const index = Number(tile.dataset.index);
  if (shieldMode) {
    const updated = toggleFlag(game, index);
    if (updated !== game) {
      const placing = !game.cells[index].flagged;
      game = updated;
      if (placing) sfx.flag();
      draw();
    }
  } else {
    handleReveal(index);
  }
});

root.addEventListener("contextmenu", (event) => {
  const tile = event.target.closest(".tile");
  if (!tile) return;
  event.preventDefault();
  const index = Number(tile.dataset.index);
  const updated = toggleFlag(game, index);
  if (updated !== game) {
    const placing = !game.cells[index].flagged;
    game = updated;
    if (placing) sfx.flag();
    draw();
  }
});

draw();
setInterval(() => renderTimer(root, game), 1000);

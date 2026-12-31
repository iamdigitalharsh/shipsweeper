import { GAME_MODES, scoreValue } from "./engine.js";

export const SETTINGS_KEY = "shipsweeper.settings.v1";
export const RECORDS_KEY = "shipsweeper.records.v1";
export const THEMES = ["remix", "dark", "aurora", "matrix", "space", "light"];

export function defaultSettings() {
  const reducedMotion = typeof globalThis.matchMedia === "function" &&
    globalThis.matchMedia("(prefers-reduced-motion: reduce)").matches;
  return { theme: "remix", muted: false, reducedMotion, tutorialDismissed: false };
}

export function emptyRecords() {
  return { version: 1, bestByMode: {}, dailyBest: {}, currentWinStreak: 0, bestWinStreak: 0 };
}

function readJson(storage, key, fallback) {
  const raw = storage.getItem(key);
  if (raw === null) return fallback;
  try {
    return JSON.parse(raw);
  } catch (error) {
    throw new Error(`Saved ${key.includes("settings") ? "settings" : "records"} are not valid JSON.`, { cause: error });
  }
}

export function loadSettings(storage) {
  const saved = readJson(storage, SETTINGS_KEY, defaultSettings());
  if (!saved || typeof saved !== "object" || Array.isArray(saved) ||
      !THEMES.includes(saved.theme) || typeof saved.muted !== "boolean" ||
      typeof saved.reducedMotion !== "boolean" || typeof saved.tutorialDismissed !== "boolean") {
    throw new Error("Saved settings have an unsupported format.");
  }
  return { ...defaultSettings(), ...saved };
}

export function saveSettings(storage, settings) {
  if (!THEMES.includes(settings.theme) || typeof settings.muted !== "boolean" ||
      typeof settings.reducedMotion !== "boolean" || typeof settings.tutorialDismissed !== "boolean") {
    throw new TypeError("Refusing to save invalid ShipSweeper settings.");
  }
  storage.setItem(SETTINGS_KEY, JSON.stringify(settings));
}

function validRunRecord(record) {
  return record && typeof record === "object" &&
    (record.time === null || (Number.isInteger(record.time) && record.time >= 0)) &&
    (record.uptime === null || (Number.isInteger(record.uptime) && record.uptime >= 0 && record.uptime <= 100)) &&
    (record.score === null || (Number.isInteger(record.score) && record.score >= 0 && record.score <= 100)) &&
    (record.grade === null || ["S", "A", "B", "C"].includes(record.grade));
}

export function loadRecords(storage) {
  const saved = readJson(storage, RECORDS_KEY, emptyRecords());
  if (!saved || typeof saved !== "object" || Array.isArray(saved) || saved.version !== 1 ||
      !saved.bestByMode || typeof saved.bestByMode !== "object" || Array.isArray(saved.bestByMode) ||
      !saved.dailyBest || typeof saved.dailyBest !== "object" || Array.isArray(saved.dailyBest) ||
      !Number.isInteger(saved.currentWinStreak) || saved.currentWinStreak < 0 ||
      !Number.isInteger(saved.bestWinStreak) || saved.bestWinStreak < 0) {
    throw new Error("Saved records have an unsupported format.");
  }
  for (const [mode, record] of Object.entries(saved.bestByMode)) {
    if (!Object.hasOwn(GAME_MODES, mode) || !validRunRecord(record)) throw new Error("Saved records contain an invalid mode entry.");
  }
  for (const [date, record] of Object.entries(saved.dailyBest)) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !validRunRecord(record)) {
      throw new Error("Saved daily records contain an invalid entry.");
    }
  }
  return saved;
}

export function saveRecords(storage, records) {
  loadRecords({ getItem: () => JSON.stringify(records) });
  storage.setItem(RECORDS_KEY, JSON.stringify(records));
}

export function updateRecords(records, game, seconds, grade) {
  const won = game.status === "won";
  const previous = records.bestByMode[game.mode] ?? { time: null, uptime: null, score: null, grade: null };
  const nextRun = won
    ? {
        time: previous.time === null ? seconds : Math.min(previous.time, seconds),
        uptime: previous.uptime === null ? game.uptime : Math.max(previous.uptime, game.uptime),
        score: previous.score === null ? scoreValue(game, seconds) : Math.max(previous.score, scoreValue(game, seconds)),
        grade: previous.grade === null ? grade : ["S", "A", "B", "C"].indexOf(grade) < ["S", "A", "B", "C"].indexOf(previous.grade) ? grade : previous.grade
      }
    : previous;
  const competitive = game.mode !== "practice";
  const currentWinStreak = competitive
    ? won ? records.currentWinStreak + 1 : 0
    : records.currentWinStreak;
  const updated = {
    ...records,
    bestByMode: won ? { ...records.bestByMode, [game.mode]: nextRun } : records.bestByMode,
    dailyBest: won && game.mode === "daily"
      ? { ...records.dailyBest, [game.dailyDate]: nextRun }
      : records.dailyBest,
    currentWinStreak,
    bestWinStreak: Math.max(records.bestWinStreak, currentWinStreak)
  };
  return updated;
}

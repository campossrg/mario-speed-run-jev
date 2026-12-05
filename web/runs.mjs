export const campaignStages = ["meadow", "canopy", "grotto", "vault", "foundry", "throne"];
export const courses = ["tutorial", "precision", "summit", ...campaignStages];
export const controllers = ["manual", "auto", "mock", "jev", "jev-timing"];
export const tickMs = 125;
const storageKey = "gap-run-races-v1";
const historyLimit = 12;

function isRecord(run) {
  const count = (value) => Number.isInteger(value) && value >= 0;
  return run && courses.includes(run.course) && controllers.includes(run.controller)
    && ["won", "lost"].includes(run.outcome)
    && count(run.wallMs) && count(run.requests) && count(run.fallbacks)
    && (run.coins === undefined || count(run.coins))
    && (run.shortcut === undefined || typeof run.shortcut === "boolean")
    && Array.isArray(run.actions) && run.actions.length > 0 && run.actions.length <= 1200
    && run.actions.every(action => count(action) && action <= 5);
}

export function campaignProgress(storage) {
  try {
    const value = Number(storage.getItem("gap-run-campaign-v1"));
    if (Number.isInteger(value) && value >= 0) return Math.min(campaignStages.length, value);
  } catch { /* Optional storage. */ }
  return 0;
}

export function saveCampaignProgress(storage, unlocked) {
  try { storage.setItem("gap-run-campaign-v1", String(unlocked)); } catch { /* Optional storage. */ }
}

export function bestKey(run) {
  return `${run.course}:${run.controller}`;
}

export function recordRun(history, run) {
  if (!isRecord(run)) return history;
  const best = { ...history.best };
  const key = bestKey(run);
  if (run.outcome === "won" && run.fallbacks === 0
    && (best[key] === undefined || run.actions.length < best[key].actions.length)) {
    best[key] = run;
  }
  return { best, recent: [run, ...history.recent].slice(0, historyLimit) };
}

export function loadHistory(storage) {
  try {
    const { best, recent } = JSON.parse(storage.getItem(storageKey));
    return {
      best: Object.fromEntries(Object.entries(best ?? {}).filter(([key, run]) =>
        isRecord(run) && key === bestKey(run) && run.outcome === "won" && run.fallbacks === 0)),
      recent: Array.isArray(recent) ? recent.filter(isRecord).slice(0, historyLimit) : [],
    };
  } catch {
    return { best: {}, recent: [] };
  }
}

export function saveHistory(storage, history) {
  try {
    storage.setItem(storageKey, JSON.stringify(history));
    return true;
  } catch {
    return false;
  }
}

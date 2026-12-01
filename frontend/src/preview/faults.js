import { PREVIEW_COLD_START_MS, PREVIEW_STORAGE_KEYS } from "./config.js";
import { tabStorage } from "./storage.js";

/**
 * Failure and latency injection for preview mode.
 *
 * Settings come from URL parameters or the dev control (grammar: see the top of
 * `config.js`), are kept for the tab in `tabStorage`, and are consulted by the adapter
 * for every request. "Reset data" and `?previewReset=1` clear them.
 */

function emptySettings() {
  return { slow: [], fail: [], failOnce: [], expire: null, coldStart: null };
}

let settings = null;
const listeners = new Set();

// Fail-once rules whose first failing request is still in flight (not persisted).
const inFlight = new Set();

function load() {
  if (settings) return settings;
  settings = emptySettings();
  try {
    const raw = tabStorage.get(PREVIEW_STORAGE_KEYS.faults);
    if (raw) settings = { ...emptySettings(), ...JSON.parse(raw) };
  } catch {
    // Start without failure settings.
  }
  return settings;
}

function save() {
  tabStorage.set(PREVIEW_STORAGE_KEYS.faults, JSON.stringify(settings));
  for (const listener of listeners) listener(settings);
}

export function subscribeToFaults(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

// ───────────────────────────── Grammar ─────────────────────────────

function isOff(value) {
  const text = String(value ?? "").trim().toLowerCase();
  return text === "" || text === "off" || text === "none";
}

/** `/api/auth/me` and `/auth/me` mean the same thing; `*` and an empty target match everything. */
function normalizeMatch(text) {
  const match = String(text ?? "").trim();
  if (match === "*") return "";
  return match.replace(/^\/api(?=\/)/, "");
}

/** `<ms>` or `<ms>:<target>`, comma-separated. */
export function parseSlow(value) {
  if (isOff(value)) return [];
  const rules = [];
  for (const item of String(value).split(",")) {
    const found = /^\s*(\d{1,7})\s*(?::(.*))?$/.exec(item);
    if (found) rules.push({ ms: Number(found[1]), match: normalizeMatch(found[2]) });
  }
  return rules;
}

/** `<target>` (network error) or `<target>:<status>`, comma-separated. */
export function parseFail(value) {
  if (isOff(value)) return [];
  const rules = [];
  for (const item of String(value).split(",")) {
    const text = item.trim();
    if (!text) continue;
    const found = /^(.*):(\d{3})$/.exec(text);
    const status = found ? Number(found[2]) : null;
    rules.push({ match: normalizeMatch(found ? found[1] : text), status: status >= 400 && status <= 599 ? status : null });
  }
  return rules;
}

/** A whole number of successful requests before the session expires; `off` disables. */
export function parseExpire(value) {
  if (isOff(value)) return null;
  const count = Number.parseInt(String(value), 10);
  return Number.isInteger(count) && count >= 0 ? { after: count, seen: 0, expired: count === 0 } : null;
}

/**
 * Replaces the settings named in `input` (strings in the URL grammar) and leaves the
 * others untouched. `coldStart: true` arms the cold-start preset; `false` disarms it.
 */
export function applyFaultSettings(input) {
  load();
  if (input.slow !== undefined) settings.slow = parseSlow(input.slow);
  if (input.fail !== undefined) settings.fail = parseFail(input.fail);
  if (input.failOnce !== undefined) {
    settings.failOnce = parseFail(input.failOnce).map((rule) => ({ ...rule, spent: false }));
    inFlight.clear();
  }
  if (input.expire !== undefined) settings.expire = parseExpire(input.expire);
  if (input.coldStart !== undefined) {
    settings.coldStart = input.coldStart ? { ms: PREVIEW_COLD_START_MS, wakeAt: null } : null;
  }
  save();
  return settings;
}

export function clearFaults() {
  settings = emptySettings();
  inFlight.clear();
  save();
}

// ───────────────────────────── Evaluation ─────────────────────────────

function matches(rule, target) {
  return rule.match === "" || target.includes(rule.match);
}

/**
 * Decides what happens to one request. Called once, when the request starts.
 * @param {string} method - Upper-case HTTP method.
 * @param {string} path - API path without the base URL or `/api` prefix.
 * @returns {{extraDelayMs: number, failure: null|{status: number|null}, settle: () => void}}
 */
export function planRequest(method, path) {
  load();
  const target = method + " " + path;
  const now = Date.now();
  let extraDelayMs = 0;
  let failure = null;
  const settleSteps = [];
  let changed = false;

  for (const rule of settings.slow) {
    if (matches(rule, target)) extraDelayMs = Math.max(extraDelayMs, rule.ms);
  }

  // Cold start: the "backend" wakes a fixed time after the first request of the tab. Every
  // request made before then is answered only at wake time, so the earliest ones exceed
  // the client timeout and later attempts succeed.
  const cold = settings.coldStart;
  if (cold) {
    if (!cold.wakeAt) {
      cold.wakeAt = now + cold.ms;
      changed = true;
    }
    if (cold.wakeAt > now) extraDelayMs = Math.max(extraDelayMs, cold.wakeAt - now);
  }

  // Fail once: the first matching request fails, together with any identical request that
  // starts before that failure has been delivered (React StrictMode doubles effects in
  // development). Everything after that succeeds, which is what a Retry button needs.
  settings.failOnce.forEach((rule, index) => {
    if (failure || rule.spent || !matches(rule, target)) return;
    failure = { status: rule.status };
    inFlight.add(index);
    settleSteps.push(() => {
      if (!inFlight.has(index)) return;
      inFlight.delete(index);
      rule.spent = true;
      save();
    });
  });

  if (!failure) {
    const rule = settings.fail.find((entry) => matches(entry, target));
    if (rule) failure = { status: rule.status };
  }

  if (changed) save();
  return { extraDelayMs, failure, settle: () => settleSteps.forEach((step) => step()) };
}

/** True once `preview401` has run out: protected requests must answer 401. */
export function isSessionExpired() {
  return Boolean(load().expire?.expired);
}

/**
 * Counts a successful response towards `preview401`. A successful sign-in ends the
 * simulated expiry, as a real new session would.
 */
export function recordSuccess(method, path) {
  const expire = load().expire;
  if (!expire) return;
  if (method === "POST" && (path === "/auth/login" || path === "/auth/google")) {
    settings.expire = null;
    save();
    return;
  }
  if (expire.expired) return;
  expire.seen += 1;
  if (expire.seen >= expire.after) expire.expired = true;
  save();
}

// ───────────────────────────── Description ─────────────────────────────

function describeTarget(match) {
  return match === "" ? "every request" : match;
}

export function hasActiveFaults() {
  load();
  return Boolean(settings.slow.length || settings.fail.length || settings.failOnce.length || settings.expire || settings.coldStart);
}

/** Human-readable list of active settings, for the dev control. Empty when nothing is on. */
export function describeFaults() {
  load();
  const lines = [];
  for (const rule of settings.slow) lines.push("slow +" + rule.ms + " ms · " + describeTarget(rule.match));
  for (const rule of settings.fail) lines.push("fail " + (rule.status || "network") + " · " + describeTarget(rule.match));
  for (const rule of settings.failOnce) {
    lines.push("fail once " + (rule.status || "network") + " · " + describeTarget(rule.match) + (rule.spent ? " (used)" : " (armed)"));
  }
  if (settings.expire) {
    const left = Math.max(0, settings.expire.after - settings.expire.seen);
    lines.push(settings.expire.expired ? "session expired (401)" : "401 after " + left + " more request" + (left === 1 ? "" : "s"));
  }
  if (settings.coldStart) {
    const wakeAt = settings.coldStart.wakeAt;
    if (!wakeAt) lines.push("cold start armed");
    else if (wakeAt > Date.now()) lines.push("cold start: waking");
    else lines.push("cold start (used)");
  }
  return lines;
}

/** The current settings in URL grammar, used to pre-fill the dev control's form. */
export function serializeFaults() {
  load();
  const target = (match) => (match === "" ? "*" : match);
  return {
    slow: settings.slow.map((rule) => (rule.match === "" ? String(rule.ms) : rule.ms + ":" + rule.match)).join(","),
    fail: settings.fail.map((rule) => target(rule.match) + (rule.status ? ":" + rule.status : "")).join(","),
    failOnce: settings.failOnce.map((rule) => target(rule.match) + (rule.status ? ":" + rule.status : "")).join(","),
    expire: settings.expire ? String(settings.expire.after) : "",
  };
}

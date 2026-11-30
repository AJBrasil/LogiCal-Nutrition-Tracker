// Each mutation has its own durable key, so independent tabs can enqueue safely.
const prefix = "logical.pending.";
const cacheKey = "logical.server.snapshot";

export type Records = Record<string, unknown>;
export type Change = [string, unknown];
type Mutation = { id: string; changes: Change[]; order: number };

export let lastBackup: string | null = null;
export let healthExports: Record<string, string> =
  typeof window === "undefined"
    ? {}
    : JSON.parse(localStorage.getItem("logical.receipts") || "{}");

let busy = false;
let lastOrder = 0;
let online = false;
let lastEtag: string | null = null;
let snapshotVersion = 0;

let lastRawBase: string | null = null;
let parsedBase: Records = {};
let cachedRecords: Records | null = null;
const listeners = new Set<() => void>();

const active =
  typeof window !== "undefined" && typeof window.fetch === "function";

function base(): Records {
  const raw = localStorage.getItem(cacheKey) || "{}";
  if (raw !== lastRawBase) {
    lastRawBase = raw;
    parsedBase = JSON.parse(raw) as Records;
    cachedRecords = null;
  }
  return parsedBase;
}

function queued(): Mutation[] {
  return Object.keys(localStorage)
    .filter((k) => k.startsWith(prefix))
    .map((k) => JSON.parse(localStorage.getItem(k)!) as Mutation)
    .sort((a, b) => a.order - b.order);
}

export function records(): Records {
  const b = base();
  if (cachedRecords) return cachedRecords;
  const result: Records = { ...b };
  for (const op of queued()) {
    for (const [key, value] of op.changes) {
      if (value === null) delete result[key];
      else result[key] = value;
    }
  }
  cachedRecords = result;
  return result;
}

export function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  if (typeof window !== "undefined" && typeof window.addEventListener === "function") {
    window.addEventListener("logical-state", listener);
    return () => {
      listeners.delete(listener);
      window.removeEventListener("logical-state", listener);
    };
  }
  return () => listeners.delete(listener);
}

export function getSnapshotVersion(): number {
  return snapshotVersion;
}

function notify() {
  snapshotVersion++;
  cachedRecords = null;
  for (const listener of listeners) listener();
  if (typeof window !== "undefined" && typeof window.dispatchEvent === "function") {
    window.dispatchEvent(new Event("logical-state"));
  }
}

export function change(changes: Change[]) {
  if (!changes.length) return;
  const id = crypto.randomUUID();
  lastOrder = Math.max(Date.now(), lastOrder + 0.001);
  localStorage.setItem(
    prefix + id,
    JSON.stringify({ id, changes, order: lastOrder }),
  );
  notify();
  void refresh();
}

export function syncLabel() {
  return queued().length ? "Pending" : online ? "Saved" : "Offline";
}

export function isReady() {
  return !!localStorage.getItem(cacheKey);
}

export async function post(path: string, body: unknown) {
  const r = await fetch("/api/" + path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(12000),
  });
  if (!r.ok) {
    const err = await r.json().catch(() => ({}));
    throw Error((err as { error?: string }).error || "Server unavailable");
  }
  return r.json();
}

export async function refresh() {
  if (busy || !active) return;
  busy = true;
  let changed = false;
  try {
    const syncOnce = async () => {
      const ops = queued().slice(0, 100);
      if (ops.length) {
        const data = await post("sync", ops);
        if (!data.records) throw Error("Missing server data");
        const serialized = JSON.stringify(data.records);
        localStorage.setItem(cacheKey, serialized);
        lastRawBase = serialized;
        parsedBase = data.records;
        cachedRecords = null;
        healthExports = data.exports;
        lastBackup = data.lastBackup ?? null;
        localStorage.setItem("logical.receipts", JSON.stringify(data.exports));
        for (const op of ops) localStorage.removeItem(prefix + op.id);
        online = true;
        changed = true;
        return;
      }

      const headers: Record<string, string> = {};
      if (lastEtag) headers["If-None-Match"] = lastEtag;
      const res = await fetch("/api/state", {
        cache: "no-store",
        headers,
        signal: AbortSignal.timeout(12000),
      });
      if (res.status === 304) {
        if (!online) changed = true;
        online = true;
        return;
      }
      if (!res.ok) throw Error("Server unavailable");
      const etag = res.headers?.get?.("ETag") ?? null;
      const data = await res.json();
      if (!data.records) throw Error("Missing server data");
      lastEtag = etag;
      const serialized = JSON.stringify(data.records);
      if (serialized !== lastRawBase) {
        localStorage.setItem(cacheKey, serialized);
        lastRawBase = serialized;
        parsedBase = data.records;
        cachedRecords = null;
        changed = true;
      }
      healthExports = data.exports;
      lastBackup = data.lastBackup ?? null;
      localStorage.setItem("logical.receipts", JSON.stringify(data.exports));
      if (!online) changed = true;
      online = true;
    };
    if (globalThis.navigator?.locks)
      await navigator.locks.request("logical-server-sync", syncOnce);
    else await syncOnce();
  } catch {
    if (online) changed = true;
    online = false;
  } finally {
    busy = false;
    if (changed) notify();
  }
  if (online && queued().length) void refresh();
}

export function startSync() {
  void refresh();
  for (const event of ["online", "focus"])
    window.addEventListener(event, refresh);
  window.addEventListener("storage", (e) => {
    if (e.key?.startsWith("logical.")) {
      lastRawBase = null;
      notify();
    }
  });
  setInterval(refresh, 5000);
}

export const serverMode = active;

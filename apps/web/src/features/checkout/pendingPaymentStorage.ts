export interface StoredPayment {
  code: string;
  token?: string;
  owner?: string;
}

const ACTIVE_KEY = "ww-payment";
const LIST_KEY = "ww-pending-payments";
const OPEN_INTENT_KEY = "ww-payment-open";
const MAX_STORED_PENDING = 5;

function getStorage(storage?: Storage | null): Storage | null {
  if (storage !== undefined) return storage;
  try {
    return typeof window !== "undefined" ? window.sessionStorage : null;
  } catch {
    return null;
  }
}

function parseEntry(raw: unknown): StoredPayment | null {
  if (!raw || typeof raw !== "object") return null;
  const candidate = raw as { code?: unknown; token?: unknown; owner?: unknown };
  if (typeof candidate.code !== "string" || !candidate.code.trim()) return null;
  return {
    code: candidate.code.trim(),
    token: typeof candidate.token === "string" && candidate.token ? candidate.token : undefined,
    owner: typeof candidate.owner === "string" && candidate.owner ? candidate.owner : undefined,
  };
}

function notifyPendingUpdated() {
  try {
    if (typeof window !== "undefined") {
      window.dispatchEvent(new Event("ww:pending-orders-updated"));
    }
  } catch {
    /* Ignore event dispatch failures in non-browser environments. */
  }
}

export function isPendingOrderActive(
  order: { status?: string; expiresAt?: string } | null | undefined,
  now = Date.now(),
): boolean {
  if (!order || order.status !== "PENDING_PAYMENT" || !order.expiresAt) return false;
  const expiresAtMs = Date.parse(order.expiresAt);
  return Number.isFinite(expiresAtMs) && expiresAtMs > now;
}

export function readPayment(owner?: string, storage?: Storage | null): StoredPayment | null {
  const store = getStorage(storage);
  if (!store) return null;
  try {
    const parsed = parseEntry(JSON.parse(store.getItem(ACTIVE_KEY) ?? "null"));
    return parsed && parsed.owner === owner ? parsed : null;
  } catch {
    return null;
  }
}

export function readPendingPayments(owner?: string, storage?: Storage | null): StoredPayment[] {
  const store = getStorage(storage);
  if (!store) return [];
  const byCode = new Map<string, StoredPayment>();
  try {
    const rawList = JSON.parse(store.getItem(LIST_KEY) ?? "[]");
    if (Array.isArray(rawList)) {
      for (const item of rawList) {
        const parsed = parseEntry(item);
        if (parsed && parsed.owner === owner) byCode.set(parsed.code, parsed);
      }
    }
  } catch {
    /* Ignore malformed list storage. */
  }
  const active = readPayment(owner, store);
  if (active && !byCode.has(active.code)) {
    byCode.set(active.code, active);
  }
  return [...byCode.values()];
}

export function findPendingPayment(
  code: string,
  owner?: string,
  storage?: Storage | null,
): StoredPayment | null {
  return readPendingPayments(owner, storage).find((item) => item.code === code) ?? null;
}

export function rememberPendingPayment(
  payment: StoredPayment,
  options: { setActive?: boolean; notify?: boolean; storage?: Storage | null } = {},
): void {
  const store = getStorage(options.storage);
  if (!store) return;
  const entry = parseEntry(payment);
  if (!entry) return;
  try {
    const rawList = JSON.parse(store.getItem(LIST_KEY) ?? "[]");
    const existing = Array.isArray(rawList)
      ? rawList.map(parseEntry).filter((item): item is StoredPayment => item !== null)
      : [];
    const next = [entry, ...existing.filter((item) => item.code !== entry.code)].slice(
      0,
      MAX_STORED_PENDING,
    );
    store.setItem(LIST_KEY, JSON.stringify(next));
    if (options.setActive !== false) {
      store.setItem(ACTIVE_KEY, JSON.stringify(entry));
    }
  } catch {
    /* Storage can be disabled; keep flow working in memory. */
  }
  if (options.notify !== false) notifyPendingUpdated();
}

export function forgetPendingPayment(
  code: string,
  options: { notify?: boolean; storage?: Storage | null } = {},
): void {
  const store = getStorage(options.storage);
  if (!store) return;
  let changed = false;
  try {
    const rawList = JSON.parse(store.getItem(LIST_KEY) ?? "[]");
    if (Array.isArray(rawList)) {
      const existing = rawList
        .map(parseEntry)
        .filter((item): item is StoredPayment => item !== null);
      const filtered = existing.filter((item) => item.code !== code);
      if (filtered.length !== existing.length) {
        changed = true;
        if (filtered.length > 0) store.setItem(LIST_KEY, JSON.stringify(filtered));
        else store.removeItem(LIST_KEY);
      }
    }
    const active = parseEntry(JSON.parse(store.getItem(ACTIVE_KEY) ?? "null"));
    if (active?.code === code) {
      changed = true;
      store.removeItem(ACTIVE_KEY);
    }
    const openIntent = parseEntry(JSON.parse(store.getItem(OPEN_INTENT_KEY) ?? "null"));
    if (openIntent?.code === code) {
      store.removeItem(OPEN_INTENT_KEY);
    }
  } catch {
    /* Storage may be disabled. */
  }
  if (changed && options.notify !== false) notifyPendingUpdated();
}

export function clearActivePayment(storage?: Storage | null): void {
  const store = getStorage(storage);
  if (!store) return;
  try {
    store.removeItem(ACTIVE_KEY);
    store.removeItem(OPEN_INTENT_KEY);
  } catch {
    /* Storage may be disabled. */
  }
}

export function requestResumePayment(
  code: string,
  owner?: string,
  storage?: Storage | null,
): void {
  const store = getStorage(storage);
  if (!store) return;
  try {
    store.setItem(OPEN_INTENT_KEY, JSON.stringify({ code, owner }));
  } catch {
    /* Storage may be disabled. */
  }
}

export function consumeResumePayment(
  owner?: string,
  storage?: Storage | null,
): StoredPayment | null {
  const store = getStorage(storage);
  if (!store) return null;
  try {
    const raw = store.getItem(OPEN_INTENT_KEY);
    if (!raw) return null;
    const intent = parseEntry(JSON.parse(raw));
    if (!intent) {
      store.removeItem(OPEN_INTENT_KEY);
      return null;
    }
    if (intent.owner !== owner) return null;
    store.removeItem(OPEN_INTENT_KEY);
    const stored = findPendingPayment(intent.code, owner, store);
    return stored ?? intent;
  } catch {
    try {
      store.removeItem(OPEN_INTENT_KEY);
    } catch {
      /* Ignore */
    }
    return null;
  }
}

export function shouldAutoRestoreActivePayment(input: {
  explicitResumeCode?: string | null;
  cartItemCount: number;
  hasActivePayment: boolean;
}): "explicit" | "active" | "none" {
  if (input.explicitResumeCode) return "explicit";
  if (input.cartItemCount > 0) return "none";
  return input.hasActivePayment ? "active" : "none";
}

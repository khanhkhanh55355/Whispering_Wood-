import { hashToken } from './crypto';

const WINDOW_MS = 15 * 60_000;
// Single-replica deployment; bounded, expiring entries never retain raw IP/email.
class ExpiringMap<T> {
  private entries = new Map<string, { value: T; expires: number }>();
  get(key: string): T | undefined {
    const entry = this.entries.get(key);
    if (!entry) return undefined;
    if (entry.expires <= Date.now()) {
      this.entries.delete(key);
      return undefined;
    }
    return entry.value;
  }
  set(key: string, value: T, ttl = WINDOW_MS) {
    this.entries.delete(key);
    if (this.entries.size >= 10000) this.entries.delete(this.entries.keys().next().value!);
    this.entries.set(key, { value, expires: Date.now() + ttl });
  }
  delete(key: string) {
    this.entries.delete(key);
  }
}
const failures = new ExpiringMap<number[]>();
const pairLocks = new ExpiringMap<boolean>();
const knownIps = new ExpiringMap<boolean>();
const alerts = new ExpiringMap<boolean>();
const accountKey = (id: string) => `account:${id}`;
const ipKey = (ip: string) => `ip:${hashToken(ip)}`;
const pairKey = (id: string, ip: string) => `pair:${id}:${hashToken(ip)}`;
function count(key: string) {
  return (failures.get(key) ?? []).filter((time) => time > Date.now() - WINDOW_MS).length;
}
function fail(key: string) {
  const recent = (failures.get(key) ?? []).filter((time) => time > Date.now() - WINDOW_MS);
  recent.push(Date.now());
  failures.set(key, recent.slice(-5));
  return Math.min(recent.length, 5);
}
export function loginChallengeRequired(userId: string | undefined, ip: string) {
  return count(ipKey(ip)) >= 2 || Boolean(userId && count(accountKey(userId)) >= 2);
}
export function loginPairLocked(userId: string, ip: string) {
  return Boolean(pairLocks.get(pairKey(userId, ip)));
}
export function recordLoginFailure(userId: string | undefined, ip: string) {
  fail(ipKey(ip));
  if (!userId) return { accountFailures: 0, pairFailures: 0, knownIp: false };
  const accountFailures = fail(accountKey(userId));
  const key = pairKey(userId, ip);
  const pairFailures = fail(key);
  if (pairFailures >= 5) pairLocks.set(key, true);
  return { accountFailures, pairFailures, knownIp: Boolean(knownIps.get(key)) };
}
export function recordLoginSuccess(userId: string, ip: string) {
  failures.delete(accountKey(userId));
  failures.delete(pairKey(userId, ip));
  knownIps.set(pairKey(userId, ip), true);
}
export function reserveLoginAlert(userId: string) {
  if (alerts.get(userId)) return false;
  alerts.set(userId, true, 60 * 60_000);
  return true;
}

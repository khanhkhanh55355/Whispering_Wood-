import { randomUUID } from 'node:crypto';
import { afterEach, expect, it, vi } from 'vitest';
import {
  loginChallengeRequired,
  loginPairLocked,
  recordLoginFailure,
  recordLoginSuccess,
  reserveLoginAlert,
} from '../src/lib/login-abuse';

afterEach(() => vi.useRealTimers());

it('tracks sliding failures, isolates pair locks, remembers a successful IP and expires state', () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  const user = randomUUID();
  const ip = randomUUID();
  recordLoginSuccess(user, ip);
  expect(recordLoginFailure(user, ip).knownIp).toBe(true);
  expect(loginChallengeRequired(user, ip)).toBe(false);
  recordLoginFailure(user, ip);
  expect(loginChallengeRequired(user, randomUUID())).toBe(true);
  for (let n = 0; n < 3; n++) recordLoginFailure(user, ip);
  expect(loginPairLocked(user, ip)).toBe(true);
  expect(loginPairLocked(user, randomUUID())).toBe(false);
  vi.setSystemTime(Date.now() + 15 * 60000 + 1);
  expect(loginChallengeRequired(user, ip)).toBe(false);
  expect(loginPairLocked(user, ip)).toBe(false);
  expect(recordLoginFailure(user, ip)).toMatchObject({
    knownIp: false,
    accountFailures: 1,
    pairFailures: 1,
  });
});

it('debounces alerts for exactly sixty minutes independently for each account', () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  const user = randomUUID();
  expect(reserveLoginAlert(user)).toBe(true);
  expect(reserveLoginAlert(user)).toBe(false);
  expect(reserveLoginAlert(randomUUID())).toBe(true);
  vi.setSystemTime(Date.now() + 60 * 60000 - 1);
  expect(reserveLoginAlert(user)).toBe(false);
  vi.setSystemTime(Date.now() + 1);
  expect(reserveLoginAlert(user)).toBe(true);
});

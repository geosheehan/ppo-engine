import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
   formatStoredPosition,
   parseStoredPosition,
   readPositionFor,
   readSession,
   SESSION_KEYS,
   throttle,
   writeSession,
} from '@layout/sessionStore';
import type { GetStorage } from '@layout/sessionStore';

function memoryStorage(): Storage {
   const items = new Map<string, string>();
   return {
      get length() {
         return items.size;
      },
      clear: () => items.clear(),
      getItem: (key) => items.get(key) ?? null,
      key: (index) => [...items.keys()][index] ?? null,
      removeItem: (key) => void items.delete(key),
      setItem: (key, value) => void items.set(key, value),
   };
}

const blockedAccess: GetStorage = () => {
   throw new DOMException('blocked', 'SecurityError');
};

const fullStorage: GetStorage = () => {
   const storage = memoryStorage();
   storage.setItem = () => {
      throw new DOMException('full', 'QuotaExceededError');
   };
   return storage;
};

describe('readSession and writeSession', () => {
   it('round-trips a value and removes it when empty', () => {
      const storage = memoryStorage();
      const get = () => storage;
      expect(writeSession(get, SESSION_KEYS.GAME_ID, '2025020001')).toBe(true);
      expect(readSession(get, SESSION_KEYS.GAME_ID)).toBe('2025020001');
      writeSession(get, SESSION_KEYS.GAME_ID, '');
      expect(readSession(get, SESSION_KEYS.GAME_ID)).toBeUndefined();
   });

   it('falls back quietly when storage is blocked', () => {
      expect(readSession(blockedAccess, SESSION_KEYS.GAME_ID)).toBeUndefined();
      expect(writeSession(blockedAccess, SESSION_KEYS.GAME_ID, 'x')).toBe(false);
   });

   it('reports a refused write', () => {
      expect(writeSession(fullStorage, SESSION_KEYS.SCENARIO, 'abc')).toBe(false);
   });
});

describe('parseStoredPosition', () => {
   const stored = { gameId: '2025020001', position: { index: 12, time: 345, changedTeamId: 6 } };

   it('round-trips a saved spot', () => {
      expect(parseStoredPosition(formatStoredPosition(stored))).toEqual(stored);
      const plain = { gameId: 'g', position: { index: 0, time: 0 } };
      expect(parseStoredPosition(formatStoredPosition(plain))).toEqual(plain);
   });

   it.each([
      ['missing', undefined],
      ['not JSON', '{oops'],
      ['null', 'null'],
      ['an array', '[1,2]'],
      ['no game id', '{"index":1,"time":2}'],
      ['empty game id', '{"gameId":"","index":1,"time":2}'],
      ['negative index', '{"gameId":"g","index":-1,"time":2}'],
      ['fractional time', '{"gameId":"g","index":1,"time":2.5}'],
      ['text time', '{"gameId":"g","index":1,"time":"2"}'],
      ['bad team id', '{"gameId":"g","index":1,"time":2,"changedTeamId":"x"}'],
   ])('drops a bad value: %s', (_name, raw) => {
      expect(parseStoredPosition(raw)).toBeUndefined();
   });
});

describe('readPositionFor', () => {
   it('only returns the spot saved for the same game', () => {
      const storage = memoryStorage();
      const get = () => storage;
      const position = { index: 3, time: 90 };
      writeSession(
         get,
         SESSION_KEYS.REPLAY_POSITION,
         formatStoredPosition({ gameId: 'a', position }),
      );
      expect(readPositionFor(get, 'a')).toEqual(position);
      expect(readPositionFor(get, 'b')).toBeUndefined();
      expect(readPositionFor(get, undefined)).toBeUndefined();
      expect(readPositionFor(blockedAccess, 'a')).toBeUndefined();
   });
});

describe('throttle', () => {
   beforeEach(() => vi.useFakeTimers());
   afterEach(() => vi.useRealTimers());

   it('runs at once, then keeps only the last value per interval', () => {
      const run = vi.fn();
      const throttled = throttle(run, 1000);
      throttled.call(1);
      throttled.call(2);
      throttled.call(3);
      expect(run.mock.calls).toEqual([[1]]);
      vi.advanceTimersByTime(1000);
      expect(run.mock.calls).toEqual([[1], [3]]);
      vi.advanceTimersByTime(5000);
      expect(run).toHaveBeenCalledTimes(2);
      throttled.call(4);
      expect(run).toHaveBeenLastCalledWith(4);
   });

   it('holds rapid calls to one run per interval', () => {
      const run = vi.fn();
      const throttled = throttle(run, 1000);
      for (let ms = 0; ms < 3000; ms += 50) {
         throttled.call(ms);
         vi.advanceTimersByTime(50);
      }
      expect(run.mock.calls.length).toBeLessThanOrEqual(4);
      vi.advanceTimersByTime(1000);
      expect(run).toHaveBeenLastCalledWith(2950);
   });

   it('flushes the waiting value now, and cancel drops it', () => {
      const run = vi.fn();
      const throttled = throttle(run, 1000);
      throttled.call(1);
      throttled.call(2);
      throttled.flush();
      expect(run).toHaveBeenLastCalledWith(2);
      throttled.call(3);
      expect(run).toHaveBeenLastCalledWith(3);
      throttled.call(4);
      throttled.cancel();
      vi.advanceTimersByTime(5000);
      expect(run).toHaveBeenCalledTimes(3);
   });
});

import type { ReplayPosition } from '@domain/types';

export const SESSION_KEYS = {
   GAME_ID: 'ppo.gameId',
   REPLAY_POSITION: 'ppo.replayPosition',
   SCENARIO: 'ppo.scenario',
} as const;

type SessionKey = (typeof SESSION_KEYS)[keyof typeof SESSION_KEYS];

export type GetStorage = () => Storage;

export const browserSession: GetStorage = () => window.sessionStorage;

export type StoredPosition = {
   gameId: string;
   position: ReplayPosition;
};

export function readSession(getStorage: GetStorage, key: SessionKey): string | undefined {
   try {
      return getStorage().getItem(key) ?? undefined;
   } catch {
      return undefined;
   }
}

export function writeSession(getStorage: GetStorage, key: SessionKey, value?: string): boolean {
   try {
      if (value === undefined || value === '') getStorage().removeItem(key);
      else getStorage().setItem(key, value);
      return true;
   } catch {
      return false;
   }
}

const isWholeNumber = (value: unknown): value is number =>
   typeof value === 'number' && Number.isInteger(value) && value >= 0;

export function parseStoredPosition(raw: string | undefined): StoredPosition | undefined {
   if (raw === undefined) return undefined;
   let value: unknown;
   try {
      value = JSON.parse(raw);
   } catch {
      return undefined;
   }
   if (typeof value !== 'object' || value === null) return undefined;
   const { gameId, index, time, changedTeamId } = value as Record<string, unknown>;
   if (typeof gameId !== 'string' || gameId === '') return undefined;
   if (!isWholeNumber(index) || !isWholeNumber(time)) return undefined;
   if (changedTeamId !== undefined && !isWholeNumber(changedTeamId)) return undefined;
   return {
      gameId,
      position: changedTeamId === undefined ? { index, time } : { index, time, changedTeamId },
   };
}

export const formatStoredPosition = ({ gameId, position }: StoredPosition): string =>
   JSON.stringify({ gameId, ...position });

export function readPositionFor(getStorage: GetStorage, gameId: string | undefined) {
   if (gameId === undefined) return undefined;
   const stored = parseStoredPosition(readSession(getStorage, SESSION_KEYS.REPLAY_POSITION));
   return stored?.gameId === gameId ? stored.position : undefined;
}

export type Throttled<T> = {
   call: (value: T) => void;
   flush: () => void;
   cancel: () => void;
};

export function throttle<T>(run: (value: T) => void, intervalMs: number): Throttled<T> {
   let timer: ReturnType<typeof setTimeout> | undefined;
   let pending: { value: T } | undefined;

   const fire = () => {
      timer = undefined;
      if (pending === undefined) return;
      const { value } = pending;
      pending = undefined;
      run(value);
      timer = setTimeout(fire, intervalMs);
   };

   return {
      call(value) {
         pending = { value };
         if (timer === undefined) fire();
      },
      flush() {
         if (timer !== undefined) clearTimeout(timer);
         fire();
         if (timer !== undefined) clearTimeout(timer);
         timer = undefined;
      },
      cancel() {
         if (timer !== undefined) clearTimeout(timer);
         timer = undefined;
         pending = undefined;
      },
   };
}

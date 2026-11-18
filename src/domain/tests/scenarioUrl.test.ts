import { describe, expect, it } from 'vitest';
import { DEFAULT_SETUP, eventsInOrder } from '@domain/scenario';
import type { ScenarioEvent, ScenarioSetup } from '@domain/scenario';
import { decodeScenario, DEFAULT_SHARED, encodeScenario } from '@domain/scenarioUrl';
import type { SharedScenario } from '@domain/scenarioUrl';

const BASE64URL = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

// Builds a code from bit groups such as '000001 11 01 0 0', padding the last character with zeros.
function fromBits(bits: string): string {
   const flat = bits.replaceAll(' ', '');
   let out = '';
   for (let at = 0; at < flat.length; at += 6)
      out += BASE64URL[parseInt(flat.slice(at, at + 6).padEnd(6, '0'), 2)];
   return out;
}

const REG_WITH_OT: ScenarioSetup = { gameType: 'regular', regulation: 3, overtime: 1 };
const PLAYOFF_2OT: ScenarioSetup = { gameType: 'playoff', regulation: 3, overtime: 2 };

const EXAMPLE: SharedScenario = {
   setup: REG_WITH_OT,
   events: [
      { id: 1, kind: 'penalty', side: 'away', time: 300, penaltyType: 'minor', player: 7 },
      { id: 2, kind: 'penalty', side: 'home', time: 420, penaltyType: 'double-minor', player: 3 },
      { id: 3, kind: 'goal', side: 'home', time: 620 },
      { id: 4, kind: 'stoppage', time: 900 },
   ],
   cursor: 1200,
   fullGame: true,
};

const renumbered = (events: ScenarioEvent[]): ScenarioEvent[] =>
   eventsInOrder(events).map((event, i) => ({ ...event, id: i + 1 }));

const roundTrip = (shared: SharedScenario): SharedScenario =>
   decodeScenario(encodeScenario(shared));

describe('encodeScenario', () => {
   it('leaves the untouched scenario out of the URL', () => {
      expect(encodeScenario(DEFAULT_SHARED)).toBe('');
   });

   it('keeps the v1 format stable, so old links still open', () => {
      expect(encodeScenario(EXAMPLE)).toBe('B14EiD7Aig_AGZAO2Ag');
   });

   it('only uses URL-safe characters', () => {
      expect(encodeScenario(EXAMPLE)).toMatch(/^[A-Za-z0-9_-]+$/);
   });
});

describe('decodeScenario round trip', () => {
   it('brings back setup, events, cursor and full game', () => {
      expect(roundTrip(EXAMPLE)).toEqual(EXAMPLE);
   });

   it('stores events in time order and numbers them from 1', () => {
      const shuffled: SharedScenario = {
         ...EXAMPLE,
         events: [EXAMPLE.events[3], EXAMPLE.events[0], EXAMPLE.events[2], EXAMPLE.events[1]].map(
            (event, i) => ({ ...event, id: 10 + i }),
         ),
      };
      expect(roundTrip(shuffled).events).toEqual(renumbered(shuffled.events));
   });

   it('keeps same-second events in the order they were added', () => {
      const events: ScenarioEvent[] = [
         { id: 5, kind: 'penalty', side: 'home', time: 600, penaltyType: 'major', player: 2 },
         { id: 2, kind: 'goal', side: 'away', time: 600 },
         { id: 9, kind: 'penalty', side: 'away', time: 600, penaltyType: 'minor', player: 20 },
      ];
      expect(roundTrip({ ...DEFAULT_SHARED, events }).events).toEqual(renumbered(events));
   });

   it('keeps exact seconds and large gaps', () => {
      const events: ScenarioEvent[] = [
         { id: 1, kind: 'stoppage', time: 0 },
         { id: 2, kind: 'stoppage', time: 63 },
         { id: 3, kind: 'goal', side: 'home', time: 5997 },
      ];
      const shared = { ...DEFAULT_SHARED, setup: PLAYOFF_2OT, events, cursor: 4321 };
      expect(roundTrip(shared)).toEqual(shared);
   });

   it('keeps every setup within the limits', () => {
      const setups: ScenarioSetup[] = [
         DEFAULT_SETUP,
         { gameType: 'playoff', regulation: 1, overtime: 0 },
         { gameType: 'regular', regulation: 0, overtime: 1 },
         { gameType: 'regular', regulation: 3, overtime: 0 },
         PLAYOFF_2OT,
      ];
      for (const setup of setups)
         expect(roundTrip({ ...DEFAULT_SHARED, setup, fullGame: true }).setup).toEqual(setup);
   });

   it('keeps the cursor alone and full game alone', () => {
      expect(roundTrip({ ...DEFAULT_SHARED, cursor: 35 })).toEqual({
         ...DEFAULT_SHARED,
         cursor: 35,
      });
      expect(roundTrip({ ...DEFAULT_SHARED, fullGame: true })).toEqual({
         ...DEFAULT_SHARED,
         fullGame: true,
      });
   });
});

describe('decodeScenario bad input', () => {
   // version 1, REG 1, OT 0, regular, at cursor, cursor 0
   const HEADER = '000001 01 00 0 0 0000000';

   it('gives the default scenario for a missing, empty or unknown code', () => {
      expect(decodeScenario(null)).toEqual(DEFAULT_SHARED);
      expect(decodeScenario('')).toEqual(DEFAULT_SHARED);
      expect(decodeScenario('!!!')).toEqual(DEFAULT_SHARED);
      expect(decodeScenario('C14EiD7Aig_AGZAO2Ag')).toEqual(DEFAULT_SHARED);
      expect(decodeScenario('B')).toEqual(DEFAULT_SHARED);
   });

   it('falls back to the default setup when the setup is over the limits', () => {
      // regular season with 2 OT periods
      const code = fromBits('000001 11 10 0 0 0000000 101 0000101');
      expect(decodeScenario(code).setup).toEqual(DEFAULT_SETUP);
      // no periods at all
      expect(decodeScenario(fromBits('000001 00 00 0 0 0000000')).setup).toEqual(DEFAULT_SETUP);
   });

   it('drops events past the end of the game', () => {
      // a stoppage at 10 s, then one at 10 + 1300 s, past the 20:00 of one REG period
      const code = fromBits(`${HEADER} 101 0001010 101 1010100 0010100`);
      expect(decodeScenario(code).events).toEqual([{ id: 1, kind: 'stoppage', time: 10 }]);
   });

   it('drops penalties to players outside 1-20 but keeps reading', () => {
      // AWY #0 minor at 5 s, HOM #21 major at 10 s, HOM goal at 15 s
      const code = fromBits(`${HEADER} 001 0 0000000 0000101 011 1 0010101 0000101 100 1 0000101`);
      expect(decodeScenario(code).events).toEqual([
         { id: 1, kind: 'goal', side: 'home', time: 15 },
      ]);
   });

   it('keeps what was read before an unknown kind or a cut-off event', () => {
      const stoppage = '101 0000101';
      expect(decodeScenario(fromBits(`${HEADER} ${stoppage} 110 0000101`)).events).toHaveLength(1);
      expect(decodeScenario(fromBits(`${HEADER} ${stoppage} 001 1 00000`)).events).toHaveLength(1);
      expect(decodeScenario(`${encodeScenario(EXAMPLE).slice(0, 13)}`).events).toHaveLength(2);
   });

   it('stops at a character outside base64url', () => {
      const code = encodeScenario(EXAMPLE);
      expect(decodeScenario(`${code.slice(0, 13)}%${code.slice(13)}`).events).toHaveLength(2);
   });

   it('pulls the cursor back inside the game', () => {
      // cursor 1300 s in a one-period game
      const code = fromBits('000001 01 00 0 0 1010100 0010100');
      expect(decodeScenario(code).cursor).toBe(1195);
   });

   it('never throws on random input', () => {
      let seed = 7;
      const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
      for (let n = 0; n < 500; n++) {
         const length = Math.floor(random() * 40);
         const code = Array.from(
            { length },
            () => BASE64URL[Math.floor(random() * BASE64URL.length)],
         ).join('');
         expect(() => decodeScenario(`B${code}`)).not.toThrow();
      }
   });
});

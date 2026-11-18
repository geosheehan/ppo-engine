import { SIDES } from '@domain/constants';
import {
   DEFAULT_SETUP,
   eventsInOrder,
   eventsWithin,
   lastEventTime,
   MAX_OVERTIME_PERIODS,
   MAX_SCENARIO_PLAYERS,
   periodCount,
   SCENARIO_GAME_TYPES,
   SCENARIO_PENALTIES,
} from '@domain/scenario';
import type {
   ScenarioEvent,
   ScenarioGoal,
   ScenarioPenalty,
   ScenarioPenaltyType,
   ScenarioSetup,
   ScenarioStoppage,
} from '@domain/scenario';
import type { GameElapsed, Side } from '@domain/types';

export const SCENARIO_PARAM = 's';

export type SharedScenario = {
   setup: ScenarioSetup;
   events: ScenarioEvent[];
   cursor: GameElapsed;
   fullGame: boolean;
};

export const DEFAULT_SHARED: SharedScenario = {
   setup: DEFAULT_SETUP,
   events: [],
   cursor: 0,
   fullGame: false,
};

// Format v1, read as bits, 6 per character:
//   version (6), REG periods (2), OT periods (2), playoff OT (1), full game (1), cursor (number),
//   then events in time order: kind (3), side (1, penalty and goal), player (7, penalty),
//   seconds since the previous event (number). Kind 0, or running out of bits, ends the list.
// A number is 6-bit chunks, lowest first, each after one "another chunk follows" bit.
// Old links must keep decoding: change the layout only under a new version.
const VERSION = 1;
const BASE64URL = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const CHAR_BITS = 6;
const VERSION_BITS = 6;
const REGULATION_BITS = 2;
const OVERTIME_BITS = 2;
const KIND_BITS = 3;
const PLAYER_BITS = 7;
const CHUNK_BITS = 6;
const CHUNK_SIZE = 2 ** CHUNK_BITS;
const MAX_CHUNKS = 4;

const KINDS = {
   END: 0,
   MINOR: 1,
   DOUBLE_MINOR: 2,
   MAJOR: 3,
   GOAL: 4,
   STOPPAGE: 5,
} as const;

const PENALTY_KINDS: Record<ScenarioPenaltyType, number> = {
   [SCENARIO_PENALTIES.MINOR]: KINDS.MINOR,
   [SCENARIO_PENALTIES.DOUBLE_MINOR]: KINDS.DOUBLE_MINOR,
   [SCENARIO_PENALTIES.MAJOR]: KINDS.MAJOR,
};

const KIND_PENALTIES = new Map(
   Object.entries(PENALTY_KINDS).map(([penaltyType, kind]) => [
      kind,
      penaltyType as ScenarioPenaltyType,
   ]),
);

const SIDE_BITS: Record<Side, number> = { away: 0, home: 1 };
const BIT_SIDES: Side[] = [SIDES.AWAY, SIDES.HOME];

type EventBody =
   | Omit<ScenarioPenalty, 'id' | 'time'>
   | Omit<ScenarioGoal, 'id' | 'time'>
   | Omit<ScenarioStoppage, 'id' | 'time'>;

function bitWriter() {
   const bits: number[] = [];
   const put = (value: number, width: number) => {
      for (let i = width - 1; i >= 0; i--) bits.push(Math.floor(value / 2 ** i) % 2);
   };
   const putNumber = (value: number) => {
      let rest = Math.max(0, Math.round(value));
      do {
         const chunk = rest % CHUNK_SIZE;
         rest = Math.floor(rest / CHUNK_SIZE);
         put(rest > 0 ? 1 : 0, 1);
         put(chunk, CHUNK_BITS);
      } while (rest > 0);
   };
   const text = (): string => {
      let out = '';
      for (let at = 0; at < bits.length; at += CHAR_BITS) {
         const group = bits.slice(at, at + CHAR_BITS);
         while (group.length < CHAR_BITS) group.push(0);
         out += BASE64URL[group.reduce((value, bit) => value * 2 + bit, 0)];
      }
      return out;
   };
   return { put, putNumber, text };
}

// Reading stops at the first character outside base64url, as if the code ended there.
function bitReader(code: string) {
   const bits: number[] = [];
   for (const char of code) {
      const value = BASE64URL.indexOf(char);
      if (value === -1) break;
      for (let i = CHAR_BITS - 1; i >= 0; i--) bits.push(Math.floor(value / 2 ** i) % 2);
   }
   let at = 0;
   const take = (width: number): number | undefined => {
      if (bits.length - at < width) return undefined;
      let value = 0;
      for (let i = 0; i < width; i++) value = value * 2 + bits[at++];
      return value;
   };
   const takeNumber = (): number | undefined => {
      let value = 0;
      for (let chunk = 0; chunk < MAX_CHUNKS; chunk++) {
         const more = take(1);
         const part = take(CHUNK_BITS);
         if (more === undefined || part === undefined) return undefined;
         value += part * CHUNK_SIZE ** chunk;
         if (more === 0) return value;
      }
      return undefined;
   };
   return { take, takeNumber };
}

const isDefault = ({ setup, events, cursor, fullGame }: SharedScenario): boolean =>
   events.length === 0
   && cursor === 0
   && !fullGame
   && setup.gameType === DEFAULT_SETUP.gameType
   && setup.regulation === DEFAULT_SETUP.regulation
   && setup.overtime === DEFAULT_SETUP.overtime;

export function encodeScenario(shared: SharedScenario): string {
   if (isDefault(shared)) return '';
   const { setup, events, cursor, fullGame } = shared;
   const writer = bitWriter();
   writer.put(VERSION, VERSION_BITS);
   writer.put(setup.regulation, REGULATION_BITS);
   writer.put(setup.overtime, OVERTIME_BITS);
   writer.put(setup.gameType === SCENARIO_GAME_TYPES.PLAYOFF ? 1 : 0, 1);
   writer.put(fullGame ? 1 : 0, 1);
   writer.putNumber(cursor);
   let previous = 0;
   for (const event of eventsInOrder(events)) {
      if (event.kind === 'stoppage') writer.put(KINDS.STOPPAGE, KIND_BITS);
      else {
         writer.put(
            event.kind === 'goal' ? KINDS.GOAL : PENALTY_KINDS[event.penaltyType],
            KIND_BITS,
         );
         writer.put(SIDE_BITS[event.side], 1);
         if (event.kind === 'penalty') writer.put(event.player, PLAYER_BITS);
      }
      writer.putNumber(event.time - previous);
      previous = event.time;
   }
   return writer.text();
}

const isValidSetup = (setup: ScenarioSetup): boolean =>
   setup.overtime <= MAX_OVERTIME_PERIODS[setup.gameType] && periodCount(setup) >= 1;

type Reader = ReturnType<typeof bitReader>;

// Returns undefined when the code ends partway through the event, or uses a kind this version doesn't know.
// Either way the rest can't be read.
function readEvent(reader: Reader, kind: number): { event: EventBody; gap: number } | undefined {
   if (kind === KINDS.STOPPAGE) {
      const gap = reader.takeNumber();
      return gap === undefined ? undefined : { event: { kind: 'stoppage' }, gap };
   }
   const penaltyType = KIND_PENALTIES.get(kind);
   if (kind !== KINDS.GOAL && penaltyType === undefined) return undefined;
   const sideBit = reader.take(1);
   const player = penaltyType !== undefined ? reader.take(PLAYER_BITS) : 0;
   const gap = reader.takeNumber();
   if (sideBit === undefined || player === undefined || gap === undefined) return undefined;
   const side = BIT_SIDES[sideBit];
   return penaltyType !== undefined
      ? { event: { kind: 'penalty', side, penaltyType, player }, gap }
      : { event: { kind: 'goal', side }, gap };
}

const isValidEvent = (event: EventBody): boolean =>
   event.kind !== 'penalty' || (event.player >= 1 && event.player <= MAX_SCENARIO_PLAYERS);

// Never throws: a broken code loses only the parts that can't be read or don't fit the setup.
export function decodeScenario(code: string | null): SharedScenario {
   if (code === null || code === '') return DEFAULT_SHARED;
   const reader = bitReader(code);
   if (reader.take(VERSION_BITS) !== VERSION) return DEFAULT_SHARED;
   const regulation = reader.take(REGULATION_BITS);
   const overtime = reader.take(OVERTIME_BITS);
   const playoff = reader.take(1);
   const fullGame = reader.take(1);
   const cursor = reader.takeNumber();
   if (
      regulation === undefined
      || overtime === undefined
      || playoff === undefined
      || fullGame === undefined
      || cursor === undefined
   )
      return DEFAULT_SHARED;
   const read: ScenarioSetup = {
      gameType: playoff === 1 ? SCENARIO_GAME_TYPES.PLAYOFF : SCENARIO_GAME_TYPES.REGULAR,
      regulation,
      overtime,
   };
   const setup = isValidSetup(read) ? read : DEFAULT_SETUP;

   const events: ScenarioEvent[] = [];
   let time = 0;
   for (;;) {
      const kind = reader.take(KIND_BITS);
      if (kind === undefined || kind === KINDS.END) break;
      const next = readEvent(reader, kind);
      if (!next) break;
      time += next.gap;
      if (isValidEvent(next.event)) events.push({ ...next.event, id: 0, time });
   }

   return {
      setup,
      events: eventsWithin(events, setup).map((event, i) => ({ ...event, id: i + 1 })),
      cursor: Math.min(cursor, lastEventTime(setup)),
      fullGame: fullGame === 1,
   };
}

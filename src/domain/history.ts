export const HISTORY_LIMIT = 50;
export const MERGE_WINDOW_MS = 1000;

export type HistoryStep<T> = {
   before: T;
   after: T;
   label: string;
   eventId?: number;
};

export type History<T> = {
   present: T;
   past: HistoryStep<T>[];
   future: HistoryStep<T>[];
   last?: { key: string; at: number; gesture?: number };
};

export type HistoryChange = {
   label: string;
   eventId?: number;
   // Changes with the same key merge into one step while one pointer press lasts (`gesture`) or when they
   // come within MERGE_WINDOW_MS of each other, so a drag, a held key or rapid taps undo together.
   key?: string;
   at: number;
   gesture?: number;
};

export const startHistory = <T>(present: T): History<T> => ({ present, past: [], future: [] });

const merges = <T>(history: History<T>, change: HistoryChange): boolean => {
   const { last } = history;
   if (change.key === undefined || last?.key !== change.key || history.past.length === 0)
      return false;
   const sameGesture = change.gesture !== undefined && change.gesture === last.gesture;
   return sameGesture || change.at - last.at <= MERGE_WINDOW_MS;
};

export function record<T>(
   history: History<T>,
   next: T,
   change: HistoryChange,
   limit = HISTORY_LIMIT,
): History<T> {
   if (next === history.present) return history;
   const last =
      change.key !== undefined
         ? { key: change.key, at: change.at, gesture: change.gesture }
         : undefined;
   if (merges(history, change)) {
      const step = history.past[history.past.length - 1];
      return {
         present: next,
         past: [...history.past.slice(0, -1), { ...step, after: next }],
         future: [],
         last,
      };
   }
   const step: HistoryStep<T> = {
      before: history.present,
      after: next,
      label: change.label,
      eventId: change.eventId,
   };
   return { present: next, past: [...history.past, step].slice(-limit), future: [], last };
}

export function undo<T>(history: History<T>): History<T> {
   const step = history.past.at(-1);
   if (!step) return history;
   return {
      present: step.before,
      past: history.past.slice(0, -1),
      future: [step, ...history.future],
   };
}

export function redo<T>(history: History<T>): History<T> {
   const step = history.future.at(0);
   if (!step) return history;
   return { present: step.after, past: [...history.past, step], future: history.future.slice(1) };
}

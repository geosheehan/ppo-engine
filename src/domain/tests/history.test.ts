import { describe, expect, it } from 'vitest';
import { MERGE_WINDOW_MS, record, redo, startHistory, undo } from '@domain/history';

const step = (label: string, at: number, extra: { key?: string; gesture?: number } = {}) => ({
   label,
   at,
   ...extra,
});

describe('history', () => {
   it('undoes and redoes one step at a time', () => {
      let history = startHistory('a');
      history = record(history, 'b', step('to b', 0));
      history = record(history, 'c', step('to c', 5000));
      history = undo(history);
      expect(history.present).toBe('b');
      expect(history.future.map(({ label }) => label)).toEqual(['to c']);
      history = undo(history);
      expect(history.present).toBe('a');
      history = redo(redo(history));
      expect(history.present).toBe('c');
   });

   it('does nothing past either end', () => {
      const history = startHistory('a');
      expect(undo(history)).toBe(history);
      expect(redo(history)).toBe(history);
   });

   it('ignores a change that keeps the same state', () => {
      const history = startHistory('a');
      expect(record(history, 'a', step('same', 0))).toBe(history);
   });

   it('drops redo after a new change', () => {
      let history = record(startHistory('a'), 'b', step('to b', 0));
      history = record(undo(history), 'c', step('to c', 5000));
      expect(history.future).toEqual([]);
      expect(undo(history).present).toBe('a');
   });

   it('keeps only the newest steps', () => {
      let history = startHistory(0);
      for (let n = 1; n <= 5; n++) history = record(history, n, step(`to ${n}`, n * 5000), 3);
      expect(history.past.map(({ before }) => before)).toEqual([2, 3, 4]);
   });

   it('merges one pointer press into one step, however long it lasts', () => {
      let history = startHistory(0);
      history = record(history, 1, step('move', 0, { key: 'time:1', gesture: 7 }));
      history = record(history, 2, step('move', 9000, { key: 'time:1', gesture: 7 }));
      expect(history.past).toHaveLength(1);
      expect(undo(history).present).toBe(0);
   });

   it('starts a new step for a new press on the same event after the window', () => {
      let history = startHistory(0);
      history = record(history, 1, step('move', 0, { key: 'time:1', gesture: 7 }));
      history = record(history, 2, step('move', 5000, { key: 'time:1', gesture: 8 }));
      expect(history.past).toHaveLength(2);
   });

   it('merges held or rapidly tapped keys within the window', () => {
      let history = startHistory(0);
      for (let n = 1; n <= 4; n++)
         history = record(history, n, step('move', n * (MERGE_WINDOW_MS - 1), { key: 'time:1' }));
      expect(history.past).toHaveLength(1);
      history = record(history, 5, step('move', 10 * MERGE_WINDOW_MS, { key: 'time:1' }));
      expect(history.past).toHaveLength(2);
   });

   it('never merges different keys, unkeyed changes, or across an undo', () => {
      let history = startHistory(0);
      history = record(history, 1, step('move', 0, { key: 'time:1' }));
      history = record(history, 2, step('type', 1, { key: 'type:1' }));
      history = record(history, 3, step('add', 2));
      history = record(history, 4, step('add', 3));
      expect(history.past).toHaveLength(4);
      history = record(undo(history), 5, step('move', 4, { key: 'time:1' }));
      history = record(undo(history), 6, step('move', 5, { key: 'time:1' }));
      expect(history.past).toHaveLength(4);
   });
});

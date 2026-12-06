import { useEffect, useEffectEvent, useState } from 'react';
import { usePointerHeld } from '@hooks/usePointerHeld';
import { record, redo, startHistory, undo } from '@domain/history';
import type { HistoryChange, HistoryStep } from '@domain/history';
import type { ScenarioState } from '@domain/scenarioPeriods';

export type ScenarioChange = Omit<HistoryChange, 'at' | 'gesture'>;

type Restore = (state: ScenarioState, step: HistoryStep<ScenarioState>) => void;

// Text fields keep the browser's own undo.
const isTyping = (target: EventTarget | null): boolean =>
   target instanceof HTMLElement
   && (target.isContentEditable
      || target.matches('textarea, input:not([type=checkbox], [type=radio])'));

export function useScenarioHistory(initial: ScenarioState, onRestore: Restore) {
   const [history, setHistory] = useState(() => startHistory(initial));
   const { gesture } = usePointerHeld();
   const undoStep = history.past.at(-1);
   const redoStep = history.future.at(0);

   const commit = (next: ScenarioState, change: ScenarioChange) =>
      setHistory((current) =>
         record(current, next, { ...change, at: Date.now(), gesture: gesture.current }),
      );

   const undoLast = () => {
      if (!undoStep) return;
      setHistory(undo(history));
      onRestore(undoStep.before, undoStep);
   };

   const redoNext = () => {
      if (!redoStep) return;
      setHistory(redo(history));
      onRestore(redoStep.after, redoStep);
   };

   const onKeyDown = useEffectEvent((e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || isTyping(e.target)) return;
      const key = e.key.toLowerCase();
      if (key === 'z' && !e.shiftKey) undoLast();
      else if ((key === 'z' && e.shiftKey) || key === 'y') redoNext();
      else return;
      e.preventDefault();
   });

   useEffect(() => {
      window.addEventListener('keydown', onKeyDown);
      return () => window.removeEventListener('keydown', onKeyDown);
   }, []);

   return {
      state: history.present,
      commit,
      undo: undoLast,
      redo: redoNext,
      undoLabel: undoStep?.label,
      redoLabel: redoStep?.label,
   };
}

import { useEffect, useEffectEvent } from 'react';
import { keyStepSeconds } from '@layout/scenarioTrack';

const usesArrows = (target: EventTarget | null): boolean =>
   target instanceof HTMLElement
   && (target.isContentEditable || target.matches('input, select, textarea'));

export function useCursorKeys(onMove: (seconds: number) => void) {
   const onKeyDown = useEffectEvent((e: KeyboardEvent) => {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || usesArrows(e.target)) return;
      e.preventDefault();
      const step = keyStepSeconds(e.shiftKey);
      onMove(e.key === 'ArrowLeft' ? -step : step);
   });

   useEffect(() => {
      window.addEventListener('keydown', onKeyDown);
      return () => window.removeEventListener('keydown', onKeyDown);
   }, []);
}

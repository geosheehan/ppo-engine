import { useEffect, useRef, useState } from 'react';
import type { RefObject } from 'react';

export type PointerHeld = {
   held: boolean;
   // Numbers each press, so changes made during one press can be grouped; undefined while no pointer is down.
   gesture: RefObject<number | undefined>;
};

// Capture phase on window, so a drag handler's stopPropagation can't hide the press.
export function usePointerHeld(): PointerHeld {
   const [held, setHeld] = useState(false);
   const gesture = useRef<number | undefined>(undefined);
   const presses = useRef(0);
   useEffect(() => {
      const press = () => {
         presses.current += 1;
         gesture.current = presses.current;
         setHeld(true);
      };
      // In the capture phase every element's blur reaches window too; only the window losing focus ends a press.
      const release = (e: Event) => {
         if (e.type === 'blur' && e.target !== window) return;
         gesture.current = undefined;
         setHeld(false);
      };
      const releases = ['pointerup', 'pointercancel', 'blur'] as const;
      window.addEventListener('pointerdown', press, true);
      for (const type of releases) window.addEventListener(type, release, true);
      return () => {
         window.removeEventListener('pointerdown', press, true);
         for (const type of releases) window.removeEventListener(type, release, true);
      };
   }, []);
   return { held, gesture };
}

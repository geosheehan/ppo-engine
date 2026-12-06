import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router';
import { usePointerHeld } from '@hooks/usePointerHeld';
import { decodeScenario, encodeScenario, SCENARIO_PARAM } from '@domain/scenarioUrl';
import type { SharedScenario } from '@domain/scenarioUrl';

export function useInitialScenario(): SharedScenario {
   const [searchParams] = useSearchParams();
   const [initial] = useState(() => decodeScenario(searchParams.get(SCENARIO_PARAM)));
   return initial;
}

// Replaces the current history entry instead of adding one, and waits while a pointer is held, so a drag writes
// once when it ends.
export function useScenarioUrl(shared: SharedScenario) {
   const [searchParams, setSearchParams] = useSearchParams();
   const { held } = usePointerHeld();
   const code = encodeScenario(shared);
   const current = searchParams.get(SCENARIO_PARAM) ?? '';

   useEffect(() => {
      if (held || current === code) return;
      setSearchParams(
         (params) => {
            const next = new URLSearchParams(params);
            if (code === '') next.delete(SCENARIO_PARAM);
            else next.set(SCENARIO_PARAM, code);
            return next;
         },
         { replace: true },
      );
   }, [held, current, code, setSearchParams]);
}

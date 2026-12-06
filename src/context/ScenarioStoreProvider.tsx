import type { ReactNode } from 'react';
import { useState } from 'react';
import { ScenarioStoreContext } from '@context/ScenarioStoreContext';
import type { ScenarioStoreValue } from '@context/ScenarioStoreContext';
import { browserSession, readSession, SESSION_KEYS, writeSession } from '@layout/sessionStore';

type ScenarioStoreProviderProps = {
   children: ReactNode;
};

function ScenarioStoreProvider({ children }: ScenarioStoreProviderProps) {
   const [store] = useState<ScenarioStoreValue>(() => {
      let code = readSession(browserSession, SESSION_KEYS.SCENARIO);
      return {
         savedCode: () => code,
         saveCode: (next) => {
            code = next;
            writeSession(browserSession, SESSION_KEYS.SCENARIO, next);
         },
      };
   });

   return <ScenarioStoreContext value={store}>{children}</ScenarioStoreContext>;
}

export default ScenarioStoreProvider;

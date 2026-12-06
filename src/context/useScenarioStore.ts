import { use } from 'react';
import { ScenarioStoreContext } from '@context/ScenarioStoreContext';
import type { ScenarioStoreValue } from '@context/ScenarioStoreContext';

export function useScenarioStore(): ScenarioStoreValue {
   const context = use(ScenarioStoreContext);
   if (!context) throw new Error('useScenarioStore must be used within a ScenarioStoreProvider');
   return context;
}

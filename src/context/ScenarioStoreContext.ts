import { createContext } from 'react';

export type ScenarioStoreValue = {
   savedCode: () => string | undefined;
   saveCode: (code: string) => void;
};

export const ScenarioStoreContext = createContext<ScenarioStoreValue | null>(null);

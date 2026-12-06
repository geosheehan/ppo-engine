import type { ReactNode } from 'react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useMatch } from 'react-router';
import { ReplayPositionContext, SelectedGameContext } from '@context/SelectedGameContext';
import { GAME_VIEW_PATTERN } from '@layout/routes';
import {
   browserSession,
   formatStoredPosition,
   readPositionFor,
   readSession,
   SESSION_KEYS,
   throttle,
   writeSession,
} from '@layout/sessionStore';
import type { StoredPosition } from '@layout/sessionStore';
import type { ReplayPosition } from '@domain/types';

type Selection = {
   gameId?: string;
   position?: ReplayPosition;
};

type SelectedGameProviderProps = {
   children: ReactNode;
};

const POSITION_SAVE_MS = 1000;

function savedSelection(): Selection {
   const gameId = readSession(browserSession, SESSION_KEYS.GAME_ID);
   return { gameId, position: readPositionFor(browserSession, gameId) };
}

// Lives above the routes, so the game and the replay spot outlast every page change. Both are also kept in
// session storage for refreshes; a game id in the URL still wins over the saved one.
function SelectedGameProvider({ children }: SelectedGameProviderProps) {
   const urlGameId = useMatch(GAME_VIEW_PATTERN)?.params.gameId;
   const [selection, setSelection] = useState<Selection>(savedSelection);
   const [savePosition] = useState(() =>
      throttle(
         (stored: StoredPosition) =>
            writeSession(
               browserSession,
               SESSION_KEYS.REPLAY_POSITION,
               formatStoredPosition(stored),
            ),
         POSITION_SAVE_MS,
      ),
   );

   if (urlGameId !== undefined && urlGameId !== selection.gameId) {
      setSelection({ gameId: urlGameId });
   }

   const selectGame = useCallback(
      (gameId: string) =>
         setSelection((current) => (current.gameId === gameId ? current : { gameId })),
      [],
   );
   // Stable, because playback effects depend on it.
   const setPosition = useCallback(
      (position: ReplayPosition) => setSelection((current) => ({ ...current, position })),
      [],
   );

   useEffect(() => {
      writeSession(browserSession, SESSION_KEYS.GAME_ID, selection.gameId);
   }, [selection.gameId]);

   useEffect(() => {
      const { gameId, position } = selection;
      if (gameId !== undefined && position !== undefined) {
         savePosition.call({ gameId, position });
         return;
      }
      savePosition.cancel();
      writeSession(browserSession, SESSION_KEYS.REPLAY_POSITION);
   }, [selection, savePosition]);

   useEffect(() => {
      const flush = () => savePosition.flush();
      window.addEventListener('pagehide', flush);
      return () => {
         window.removeEventListener('pagehide', flush);
         flush();
      };
   }, [savePosition]);

   const game = useMemo(
      () => ({ gameId: selection.gameId, selectGame }),
      [selection.gameId, selectGame],
   );
   const replay = useMemo(
      () => ({ position: selection.position, setPosition }),
      [selection.position, setPosition],
   );

   return (
      <SelectedGameContext value={game}>
         <ReplayPositionContext value={replay}>{children}</ReplayPositionContext>
      </SelectedGameContext>
   );
}

export default SelectedGameProvider;

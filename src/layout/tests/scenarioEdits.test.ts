import { describe, expect, it } from 'vitest';
import { eventEdit } from '@layout/scenarioEdits';
import type { ScenarioPenalty } from '@domain/scenario';

const teams = { away: 'AWY', home: 'HOM' };
const minor: ScenarioPenalty = {
   id: 4,
   kind: 'penalty',
   side: 'away',
   time: 300,
   penaltyType: 'minor',
   player: 3,
};

describe('eventEdit', () => {
   it('names a move', () => {
      expect(eventEdit(minor, { ...minor, time: 305 }, teams)).toEqual({
         key: 'time:4',
         label: 'Move AWY #3 minor',
      });
   });

   it('keys type, player and team changes apart from moves', () => {
      expect(eventEdit(minor, { ...minor, penaltyType: 'major' }, teams).key).toBe('type:4');
      expect(eventEdit(minor, { ...minor, player: 5 }, teams).key).toBe('player:4');
      expect(eventEdit(minor, { ...minor, side: 'home', player: 1 }, teams)).toEqual({
         key: 'side:4',
         label: 'Switch team of AWY #3 minor',
      });
   });

   it('names goals and stoppages', () => {
      const goal = { id: 2, kind: 'goal', side: 'home', time: 60 } as const;
      expect(eventEdit(goal, { ...goal, time: 65 }, teams).label).toBe('Move HOM goal');
      const stoppage = { id: 3, kind: 'stoppage', time: 60 } as const;
      expect(eventEdit(stoppage, { ...stoppage, time: 65 }, teams).label).toBe('Move stoppage');
   });
});

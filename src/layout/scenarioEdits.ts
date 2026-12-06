import { scenarioEventName } from '@domain/scenario';
import type { ScenarioEvent } from '@domain/scenario';
import type { Side } from '@domain/types';

export type EventEdit = { key: string; label: string };

const EDITED_FIELDS = {
   SIDE: { key: 'side', verb: 'Switch team of' },
   TYPE: { key: 'type', verb: 'Change type of' },
   PLAYER: { key: 'player', verb: 'Change player of' },
   TIME: { key: 'time', verb: 'Move' },
} as const;

type EditedField = (typeof EDITED_FIELDS)[keyof typeof EDITED_FIELDS];

// A team switch also renumbers the player, so it is checked first.
function editedField(before: ScenarioEvent, after: ScenarioEvent): EditedField {
   if (before.kind !== 'stoppage' && after.kind !== 'stoppage' && before.side !== after.side)
      return EDITED_FIELDS.SIDE;
   if (before.kind === 'penalty' && after.kind === 'penalty') {
      if (before.penaltyType !== after.penaltyType) return EDITED_FIELDS.TYPE;
      if (before.player !== after.player) return EDITED_FIELDS.PLAYER;
   }
   return EDITED_FIELDS.TIME;
}

export const editName = (event: ScenarioEvent, teams: Record<Side, string>): string =>
   event.kind === 'stoppage' ? 'stoppage' : scenarioEventName(event, teams);

export function eventEdit(
   before: ScenarioEvent,
   after: ScenarioEvent,
   teams: Record<Side, string>,
): EventEdit {
   const field = editedField(before, after);
   return { key: `${field.key}:${before.id}`, label: `${field.verb} ${editName(before, teams)}` };
}

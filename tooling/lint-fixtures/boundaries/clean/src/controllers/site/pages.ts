import { thingName, type Thing } from '../../models/thing.ts';
import { thingLabel } from '../../views/thing-view.tsx';

export const page = (thing: Thing): string => `${thingName(thing)} ${thingLabel(thing)}`;

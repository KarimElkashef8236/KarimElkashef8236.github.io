import * as v from 'valibot';

export interface Thing {
  readonly name: string;
}

export const thingSchema = v.object({ name: v.string() });

export const thingName = (thing: Thing): string => thing.name;

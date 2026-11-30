export interface Thing {
  readonly name: string;
}

export const thingName = (thing: Thing): string => thing.name;

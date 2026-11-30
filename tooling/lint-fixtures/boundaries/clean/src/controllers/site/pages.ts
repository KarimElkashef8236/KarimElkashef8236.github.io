import { h } from 'preact';
import { renderToString } from 'preact-render-to-string';
import { thingName, type Thing } from '../../models/thing.ts';
import { ThingView } from '../../views/thing-view.tsx';

export const page = (thing: Thing): string =>
  `${thingName(thing)} ${renderToString(h(ThingView, { thing }))}`;

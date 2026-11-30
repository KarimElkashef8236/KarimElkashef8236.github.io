import type { VNode } from 'preact';
import type { Thing } from '../models/thing.ts';

export const ThingView = ({ thing }: { readonly thing: Thing }): VNode => <p>{thing.name}</p>;

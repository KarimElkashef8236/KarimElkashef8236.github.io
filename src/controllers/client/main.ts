// The only script the site ships. It marks the page as having JavaScript and mounts the client
// controllers the markup asks for. None exist yet; the page works fully without this file.
import { mountControllers, type Controller } from './mount.ts';

const registry: Readonly<Record<string, Controller>> = {};

document.documentElement.dataset['js'] = 'on';
mountControllers(document, registry, new AbortController().signal);

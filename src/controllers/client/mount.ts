// Client controllers enhance markup a view already rendered. An element opts in with
// data-controller="name"; the controller gets the element and a signal, and every listener it adds
// passes { signal } so aborting the signal removes them all.
export type Controller = (el: HTMLElement, signal: AbortSignal) => void;

export function mountControllers(
  root: ParentNode,
  registry: Readonly<Record<string, Controller>>,
  signal: AbortSignal,
  warn: (message: string) => void = console.warn,
): number {
  if (signal.aborted) return 0;
  const warned = new Set<string>();
  let mounted = 0;
  for (const el of root.querySelectorAll<HTMLElement>('[data-controller]')) {
    const name = el.dataset['controller'] ?? '';
    // own keys only, so "constructor" or "__proto__" can never name a controller
    const controller = Object.hasOwn(registry, name) ? registry[name] : undefined;
    if (!controller) {
      if (!warned.has(name)) warn(`No client controller is registered as "${name}".`);
      warned.add(name);
      continue;
    }
    controller(el, signal);
    mounted += 1;
  }
  return mounted;
}

import { describe, expect, it, vi } from 'vitest';
import { mountControllers, type Controller } from './mount.ts';

// a stand-in for document: querySelectorAll hands back plain objects with a dataset
const fakeRoot = (...names: string[]): ParentNode => {
  const elements = names.map((controller) => ({ dataset: { controller } }));
  return { querySelectorAll: () => elements } as unknown as ParentNode;
};

const live = (): AbortSignal => new AbortController().signal;

describe('mountControllers', () => {
  it('mounts each registered controller with the signal', () => {
    const a = vi.fn<Controller>();
    const signal = live();
    const root = fakeRoot('a', 'a');
    expect(mountControllers(root, { a }, signal, vi.fn())).toBe(2);
    expect(a).toHaveBeenCalledTimes(2);
    expect(a.mock.calls[0]?.[1]).toBe(signal);
    expect(a.mock.calls[0]?.[0]).toEqual({ dataset: { controller: 'a' } });
  });

  it('warns once per unknown name and keeps going', () => {
    const a = vi.fn<Controller>();
    const warn = vi.fn();
    expect(mountControllers(fakeRoot('nope', 'nope', 'a'), { a }, live(), warn)).toBe(1);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0]?.[0]).toContain('nope');
  });

  it('never treats an object prototype key as a controller', () => {
    const warn = vi.fn();
    expect(mountControllers(fakeRoot('constructor', 'toString', '__proto__'), {}, live(), warn)).toBe(0);
    expect(warn).toHaveBeenCalledTimes(3);
  });

  it('mounts nothing once the signal is aborted', () => {
    const a = vi.fn<Controller>();
    const controller = new AbortController();
    controller.abort();
    expect(mountControllers(fakeRoot('a'), { a }, controller.signal, vi.fn())).toBe(0);
    expect(a).not.toHaveBeenCalled();
  });

  it('only looks at elements that name a controller', () => {
    const querySelectorAll = vi.fn(() => []);
    mountControllers({ querySelectorAll } as unknown as ParentNode, {}, live(), vi.fn());
    expect(querySelectorAll).toHaveBeenCalledWith('[data-controller]');
  });
});

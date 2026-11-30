import { getContext, setContext } from 'svelte';
import { writable } from 'svelte/store';

interface Copy {
  key: string;
  title: string;
  message: string;
  details?: readonly { field: string; message: string; literal?: true }[];
}

export type DialogRequest =
  | (Copy & { kind: 'question'; accept: string; cancel: string })
  | (Copy & { kind: 'confirmation'; accept: string; destructive?: boolean })
  | (Copy & { kind: 'error'; recovery?: string })
  | (Copy & { kind: 'success' | 'info' });

export type DialogResult = 'accepted' | 'dismissed';

interface Entry {
  request: DialogRequest;
  complete: (result: DialogResult) => void;
  result: Promise<DialogResult>;
}

export function createDialogs() {
  const active = writable<DialogRequest | null>(null);
  const queue: Entry[] = [];
  let current: Entry | undefined;
  let disposed = false;

  function next() {
    current = queue.shift();
    active.set(current?.request ?? null);
  }

  return {
    subscribe: active.subscribe,
    open(request: DialogRequest): Promise<DialogResult> {
      if (disposed) return Promise.resolve('dismissed');
      const existing =
        current?.request.key === request.key
          ? current
          : queue.find((entry) => entry.request.key === request.key);
      if (existing)
        return request.kind === 'error'
          ? existing.result
          : Promise.resolve('dismissed');
      const result = Promise.withResolvers<DialogResult>();
      const entry = {
        request,
        complete: result.resolve,
        result: result.promise,
      };
      const lower =
        request.kind === 'error'
          ? queue.findIndex((waiting) => waiting.request.kind !== 'error')
          : -1;
      if (lower < 0) queue.push(entry);
      else queue.splice(lower, 0, entry);
      if (!current) next();
      return result.promise;
    },
    finish(result: DialogResult) {
      if (!current) return;
      const finished = current;
      next();
      finished.complete(result);
    },
    dispose() {
      disposed = true;
      current?.complete('dismissed');
      queue.splice(0).forEach((entry) => entry.complete('dismissed'));
      current = undefined;
      active.set(null);
    },
  };
}

const context = Symbol('dialogs');
type DialogController = ReturnType<typeof createDialogs>;

export function provideDialogs(): DialogController {
  return setContext(context, createDialogs());
}

export function useDialogs(): DialogController {
  return getContext<DialogController>(context);
}

import { writable } from 'svelte/store';

export function createActivity() {
  const visible = writable(false);
  let pending = 0;
  let hide: ReturnType<typeof setTimeout> | undefined;

  return {
    subscribe: visible.subscribe,
    begin(this: void) {
      clearTimeout(hide);
      pending++;
      visible.set(true);
      let finished = false;
      return () => {
        if (finished) return;
        finished = true;
        if (--pending === 0) hide = setTimeout(() => visible.set(false), 160);
      };
    },
  };
}

export function observeRequests(begin: () => () => void): () => void {
  const original = window.fetch.bind(window);
  const tracked: typeof fetch = async (input, init) => {
    const request = input instanceof Request ? input : undefined;
    const address =
      typeof input === 'string'
        ? input
        : input instanceof URL
          ? input.href
          : input.url;
    const base = document.baseURI;
    const url = URL.canParse(address, base)
      ? new URL(address, base)
      : undefined;
    const action = new Headers(init?.headers ?? request?.headers).has(
      'x-sveltekit-action',
    );
    if (
      url?.origin !== window.location.origin ||
      url.pathname === '/api/telemetry' ||
      (!action &&
        !url.pathname.startsWith('/api/') &&
        !url.pathname.endsWith('/__data.json'))
    ) {
      return original(input, init);
    }
    const finish = begin();
    try {
      return await original(input, init);
    } finally {
      finish();
    }
  };

  let finishDocument: (() => void) | undefined;
  function releaseDocument() {
    finishDocument?.();
    finishDocument = undefined;
  }
  function observeSubmit(event: SubmitEvent) {
    const form = event.target;
    if (
      !event.defaultPrevented &&
      form instanceof HTMLFormElement &&
      form.method === 'post' &&
      new URL(form.action).origin === window.location.origin
    ) {
      releaseDocument();
      finishDocument = begin();
    }
  }

  window.fetch = tracked;
  window.addEventListener('submit', observeSubmit);
  window.addEventListener('pageshow', releaseDocument);
  return () => {
    if (window.fetch === tracked) window.fetch = original;
    window.removeEventListener('submit', observeSubmit);
    window.removeEventListener('pageshow', releaseDocument);
    releaseDocument();
  };
}

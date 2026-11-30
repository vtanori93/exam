import type { Action } from 'svelte/action';
import { tick } from 'svelte';

export const formAvailability: Action<
  HTMLFormElement,
  (valid: boolean) => void
> = (form, setValid) => {
  const events = [
    'input',
    'change',
    'focusin',
    'reset',
    'animationstart',
  ] as const;

  function sync() {
    void tick().then(() => setValid(!form.matches(':invalid')));
  }

  for (const event of events) form.addEventListener(event, sync);
  window.addEventListener('pageshow', sync);
  sync();

  return {
    destroy() {
      for (const event of events) form.removeEventListener(event, sync);
      window.removeEventListener('pageshow', sync);
    },
  };
};

export const emailPattern = String.raw`.+@.+\..+`;

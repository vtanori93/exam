export function observeButtonPress(): () => void {
  const targets = new Map<number, HTMLButtonElement>();

  function start(event: PointerEvent) {
    if (event.pointerType === 'mouse' || event.button !== 0) return;
    const button =
      event.target instanceof Element ? event.target.closest('button') : null;
    if (
      !button ||
      button.matches(':disabled, [aria-disabled="true"], [aria-busy="true"]') ||
      button.closest('.swagger-ui')
    )
      return;
    targets.set(event.pointerId, button);
    button.setAttribute('data-pressed', '');
  }

  function finish(event: PointerEvent) {
    const button = targets.get(event.pointerId);
    targets.delete(event.pointerId);
    if (button && !Array.from(targets.values()).includes(button))
      button.removeAttribute('data-pressed');
  }

  function clear() {
    for (const button of targets.values())
      button.removeAttribute('data-pressed');
    targets.clear();
  }

  const releaseEvents = [
    'pointerup',
    'pointercancel',
    'lostpointercapture',
  ] as const;
  const capture = { capture: true };
  window.addEventListener('pointerdown', start, capture);
  window.addEventListener('blur', clear);
  for (const name of releaseEvents)
    window.addEventListener(name, finish, capture);
  return () => {
    window.removeEventListener('pointerdown', start, capture);
    window.removeEventListener('blur', clear);
    for (const name of releaseEvents)
      window.removeEventListener(name, finish, capture);
    clear();
  };
}

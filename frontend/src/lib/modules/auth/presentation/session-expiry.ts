export function scheduleSessionExpiry(remainingMs: number, expire: () => void) {
  const deadline = Date.now() + remainingMs;
  const timer = setTimeout(finish, remainingMs);

  function stop(): void {
    clearTimeout(timer);
    window.removeEventListener('pageshow', check);
    document.removeEventListener('visibilitychange', check);
  }

  function check(): void {
    if (Date.now() >= deadline) finish();
  }

  function finish(): void {
    stop();
    expire();
  }

  window.addEventListener('pageshow', check);
  document.addEventListener('visibilitychange', check);
  return stop;
}

import type {
  browserEvents,
  TaskOperation,
  browserFamilies,
} from '../browser-events';

let remaining = 32;
let enabled = false;
let overflowReported = false;

type EventKind = (typeof browserEvents)[number];
type TaskKind = 'task_completed' | 'task_failed';

function browserFamily(agent: string): (typeof browserFamilies)[number] {
  if (/CriOS|Edg|Chrom(?:e|ium)/.test(agent)) return 'chromium';
  if (/Firefox|FxiOS/.test(agent)) return 'firefox';
  if (/AppleWebKit/.test(agent)) return 'webkit';
  return 'other';
}

export function reportBrowser(
  kind: Exclude<EventKind, TaskKind>,
  value?: number,
): void {
  send(kind, value);
}

export function reportTask(
  operation: TaskOperation,
  completed: boolean,
  started: number,
): void {
  send(
    completed ? 'task_completed' : 'task_failed',
    performance.now() - started,
    operation,
  );
}

function send(
  kind: EventKind,
  value?: number,
  operation?: TaskOperation,
): void {
  if (!enabled || remaining <= 0) return;
  remaining--;
  const sample = navigator.webdriver ? 'laboratory' : 'user';
  const viewport =
    innerWidth < 640 ? 'compact' : innerWidth < 1024 ? 'medium' : 'wide';
  const input = matchMedia('(pointer: coarse)').matches
    ? 'coarse'
    : matchMedia('(pointer: fine)').matches
      ? 'fine'
      : 'other';
  void fetch('/api/telemetry', {
    method: 'POST',
    keepalive: true,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      kind,
      sample,
      viewport,
      input,
      browser: browserFamily(navigator.userAgent),
      value,
      operation,
    }),
  }).catch(() => undefined);
}

export function reportLayoutOverflow() {
  if (!enabled || overflowReported || innerWidth >= 1024) return;
  const root = document.documentElement;
  if (root.scrollWidth > root.clientWidth + 1) {
    overflowReported = true;
    reportBrowser('horizontal_overflow');
  }
}

export function observeBrowser() {
  if (enabled) return () => {};
  enabled = true;
  reportBrowser('navigation_document');
  reportLayoutOverflow();
  window.addEventListener('resize', reportLayoutOverflow);
  const restore = (event: PageTransitionEvent) => {
    if (event.persisted) reportBrowser('navigation_restored');
  };
  window.addEventListener('pageshow', restore);
  const error = () => reportBrowser('js_error');
  const rejection = () => reportBrowser('unhandled_rejection');
  window.addEventListener('error', error);
  window.addEventListener('unhandledrejection', rejection);
  if (navigator.webdriver || Math.random() < 0.2) {
    void import('web-vitals')
      .then(({ onLCP, onCLS, onINP }) => {
        onLCP(({ value }) => reportBrowser('LCP', value));
        onCLS(({ value }) => reportBrowser('CLS', value));
        onINP(({ value }) => reportBrowser('INP', value));
      })
      .catch(() => undefined);
  }
  return () => {
    enabled = false;
    window.removeEventListener('resize', reportLayoutOverflow);
    window.removeEventListener('pageshow', restore);
    window.removeEventListener('error', error);
    window.removeEventListener('unhandledrejection', rejection);
  };
}

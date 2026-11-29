import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { observeButtonPress } from '../../src/lib/shared/presentation/button-press';

class Surface {
  pressed = false;
  constructor(
    readonly isButton: boolean,
    readonly blocked = false,
    readonly swagger = false,
  ) {}

  closest(selector: string) {
    return (selector === 'button' && this.isButton) ||
      (selector === '.swagger-ui' && this.swagger)
      ? this
      : null;
  }

  matches() {
    return this.blocked;
  }

  setAttribute(name: string) {
    if (name === 'data-pressed') this.pressed = true;
  }

  removeAttribute(name: string) {
    if (name === 'data-pressed') this.pressed = false;
  }
}

let browser: EventTarget;

beforeEach(() => {
  browser = new EventTarget();
  vi.stubGlobal('window', browser);
  vi.stubGlobal('Element', Surface);
});

afterEach(() => vi.unstubAllGlobals());

function pointer(
  type: string,
  target: Surface | null,
  pointerId: number,
  pointerType = 'touch',
  button = 0,
) {
  const event = Object.assign(new Event(type), {
    pointerId,
    pointerType,
    button,
  });
  Object.defineProperty(event, 'target', { value: target });
  browser.dispatchEvent(event);
}

it('conserva el estado presionado hasta liberar el último puntero del botón', () => {
  const button = new Surface(true);
  const stop = observeButtonPress();
  pointer('pointerdown', button, 1);
  pointer('pointerdown', button, 2, 'pen');
  expect(button.pressed).toBe(true);
  pointer('pointerup', null, 9);
  pointer('pointercancel', null, 1);
  expect(button.pressed).toBe(true);
  pointer('lostpointercapture', null, 2);
  expect(button.pressed).toBe(false);
  stop();
});

it('ignora ratón, clic secundario, elementos ajenos, controles bloqueados y Swagger', () => {
  const button = new Surface(true);
  const disabled = new Surface(true, true);
  const swagger = new Surface(true, false, true);
  const other = new Surface(false);
  const stop = observeButtonPress();
  pointer('pointerdown', button, 1, 'mouse');
  pointer('pointerdown', button, 2, 'touch', 1);
  pointer('pointerdown', null, 3);
  pointer('pointerdown', other, 4);
  pointer('pointerdown', disabled, 5);
  pointer('pointerdown', swagger, 6);
  expect([button, disabled, swagger, other].some((item) => item.pressed)).toBe(
    false,
  );
  stop();
});

it('limpia los estados al perder el foco o desmontar el observador', () => {
  const button = new Surface(true);
  const stop = observeButtonPress();
  pointer('pointerdown', button, 1);
  browser.dispatchEvent(new Event('blur'));
  expect(button.pressed).toBe(false);
  pointer('pointerdown', button, 2);
  expect(button.pressed).toBe(true);
  stop();
  expect(button.pressed).toBe(false);
  pointer('pointerdown', button, 3);
  expect(button.pressed).toBe(false);
});

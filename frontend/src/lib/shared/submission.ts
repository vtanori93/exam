import type { SubmitFunction } from '$app/forms';
import { isRecord, RequestProblem } from './problem';
import { useDialogs } from './dialog/controller';
import type { TaskOperation } from './browser-events';
import { reportTask } from './presentation/browser-telemetry';
import { errorDialog } from './dialog/errors';

interface Options {
  operation: TaskOperation;
  setPending: (pending: boolean) => void;
  retryUntil?: () => number | undefined;
  reset?: boolean;
  clearPassword?: boolean;
  confirm?: { title: string; message: string; accept: string };
}

export function submission(
  options: Options,
): SubmitFunction<Record<string, unknown>, Record<string, unknown>> {
  const dialogs = useDialogs();
  let sending = false;
  return async ({ cancel, formElement, formData }) => {
    if (sending || (options.retryUntil?.() ?? 0) > Date.now()) return cancel();
    sending = true;
    options.setPending(true);
    if (!formElement.checkValidity()) {
      cancel();
      const fields =
        formElement.querySelectorAll<HTMLInputElement>('input:invalid');
      for (const field of fields) {
        field.setAttribute('aria-invalid', 'true');
        field.addEventListener(
          'input',
          () => field.removeAttribute('aria-invalid'),
          { once: true },
        );
      }
      await dialogs.open(
        errorDialog(
          options.operation,
          new RequestProblem(422, { message: '', errors: [] }),
        ),
      );
      formElement.querySelector<HTMLElement>(':invalid')?.focus();
      sending = false;
      options.setPending(false);
      return;
    }
    if (
      options.confirm &&
      (await dialogs.open({
        ...options.confirm,
        kind: 'confirmation',
        key: options.operation,
      })) !== 'accepted'
    ) {
      cancel();
      sending = false;
      options.setPending(false);
      return;
    }
    if (options.confirm) formData.set('confirmed', 'true');
    const started = performance.now();
    return async ({ update, result }) => {
      try {
        reportTask(
          options.operation,
          result.type === 'success' || result.type === 'redirect',
          started,
        );
        if (result.type === 'error') {
          await dialogs.open(
            errorDialog(
              options.operation,
              new RequestProblem(result.status ?? result.error.status ?? 503, {
                message: '',
                errors: [],
              }),
            ),
          );
          return;
        }
        await update({ reset: options.reset ?? false });
        if (result.type === 'failure') {
          const details = result.data;
          const requestId =
            isRecord(details) && typeof details.requestId === 'string'
              ? details.requestId
              : undefined;
          const retryUntil =
            isRecord(details) && typeof details.retryUntil === 'number'
              ? details.retryUntil
              : undefined;
          await dialogs.open(
            errorDialog(
              options.operation,
              new RequestProblem(result.status, {
                message: '',
                errors: [],
                ...(retryUntil === undefined ? {} : { retryUntil }),
                ...(requestId === undefined ? {} : { requestId }),
              }),
            ),
          );
          formElement
            .querySelector<HTMLElement>('[aria-invalid="true"], :invalid')
            ?.focus();
        }
      } finally {
        if (options.clearPassword) {
          const password = formElement.elements.namedItem('password');
          if (password instanceof HTMLInputElement) password.value = '';
        }
        sending = false;
        options.setPending(false);
      }
    };
  };
}

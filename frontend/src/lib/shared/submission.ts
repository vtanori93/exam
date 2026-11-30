import type { SubmitFunction } from '$app/forms';
import { tick } from 'svelte';
import { fieldError, isRecord, RequestProblem } from './problem';
import { useDialogs, type DialogRequest } from './dialog/controller';
import type { TaskOperation } from './browser-events';
import { reportTask } from './presentation/browser-telemetry';
import { errorDialog, feedbackDialog } from './dialog/errors';

interface Options {
  operation: TaskOperation;
  setPending: (pending: boolean) => void;
  retryUntil?: () => number | undefined;
  reset?: boolean;
  clearPassword?: boolean;
  confirm?: (
    fields: FormData,
  ) => Omit<Extract<DialogRequest, { kind: 'confirmation' }>, 'kind' | 'key'>;
  onSaved?: () => void;
}

export function submission(
  options: Options,
): SubmitFunction<Record<string, unknown>, Record<string, unknown>> {
  const dialogs = useDialogs();
  let sending = false;
  let retryUntil = 0;
  return async ({ cancel, formElement, formData, submitter }) => {
    if (sending) return cancel();
    const deadline = Math.max(retryUntil, options.retryUntil?.() ?? 0);
    if (deadline > Date.now()) {
      void dialogs.open(
        errorDialog(
          options.operation,
          new RequestProblem(429, {
            message: '',
            errors: [],
            retryUntil: deadline,
          }),
        ),
      );
      return cancel();
    }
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
          new RequestProblem(422, {
            message: '',
            errors: Array.from(fields, (field) => ({
              field: field.name,
              message: field.validationMessage,
            })),
          }),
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
        ...options.confirm(formData),
        kind: 'confirmation',
        key: options.operation,
      })) !== 'accepted'
    ) {
      cancel();
      sending = false;
      options.setPending(false);
      await tick();
      submitter?.focus();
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
              new RequestProblem(result.status ?? result.error.status, {
                message: '',
                errors: [],
              }),
            ),
          );
          return;
        }
        if (result.type === 'success' && options.onSaved) options.onSaved();
        else await update({ reset: options.reset ?? false });
        if (result.type === 'success') {
          if (typeof result.data?.message === 'string')
            await dialogs.open(feedbackDialog('success', result.data.message));
        }
        if (result.type === 'failure') {
          const details = result.data;
          const requestId =
            isRecord(details) && typeof details.requestId === 'string'
              ? details.requestId
              : undefined;
          const retryAfter =
            isRecord(details) && typeof details.retryUntil === 'number'
              ? details.retryUntil
              : undefined;
          retryUntil = retryAfter ?? 0;
          await dialogs.open(
            errorDialog(
              options.operation,
              new RequestProblem(result.status, {
                message: '',
                errors:
                  isRecord(details) && Array.isArray(details.errors)
                    ? details.errors.filter(fieldError)
                    : [],
                ...(retryAfter === undefined ? {} : { retryUntil: retryAfter }),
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
          if (password instanceof HTMLInputElement) {
            password.value = '';
            password.dispatchEvent(new Event('input', { bubbles: true }));
          }
        }
        sending = false;
        options.setPending(false);
        await tick();
        if (
          submitter?.isConnected &&
          document.activeElement === document.body
        ) {
          const target = submitter.matches(':disabled')
            ? formElement.querySelector<HTMLElement>(
                ':is(input, select):enabled',
              )
            : submitter;
          target?.focus();
        }
      }
    };
  };
}

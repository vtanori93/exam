export const browserEvents = [
  'js_error',
  'unhandled_rejection',
  'LCP',
  'CLS',
  'INP',
  'dialog_question',
  'dialog_confirmation',
  'dialog_error',
  'dialog_success',
  'dialog_info',
  'dialog_accepted',
  'dialog_cancelled',
  'task_completed',
  'task_failed',
  'navigation_client',
  'navigation_document',
  'navigation_restored',
  'horizontal_overflow',
] as const;
export const browserSamples = ['user', 'laboratory'] as const;
export const viewportClasses = ['compact', 'medium', 'wide'] as const;
export const inputClasses = ['coarse', 'fine', 'other'] as const;
export const browserFamilies = [
  'chromium',
  'firefox',
  'webkit',
  'other',
] as const;
export const taskOperations = [
  'login',
  'create-customer',
  'change-status',
  'customer-list',
] as const;
export type TaskOperation = (typeof taskOperations)[number];
export const browserEventLimit = 512;
export const browserValueLimit = 600000;
export const browserSchema = {
  type: 'object',
  required: ['kind', 'sample'],
  additionalProperties: false,
  properties: {
    kind: { type: 'string', enum: browserEvents },
    sample: { type: 'string', enum: browserSamples },
    viewport: { type: 'string', enum: viewportClasses },
    input: { type: 'string', enum: inputClasses },
    browser: { type: 'string', enum: browserFamilies },
    operation: { type: 'string', enum: taskOperations },
    value: { type: 'number', minimum: 0, maximum: browserValueLimit },
  },
};

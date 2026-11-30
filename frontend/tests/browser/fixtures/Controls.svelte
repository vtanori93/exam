<script lang="ts">
  import DialogHost from '#lib/shared/dialog/DialogHost.svelte';
  import {
    provideDialogs,
    type DialogRequest,
  } from '#lib/shared/dialog/controller.ts';
  import SelectField from '#lib/shared/presentation/SelectField.svelte';
  import { provideLocale } from '#lib/shared/i18n/context.ts';
  import { untrack } from 'svelte';
  import { resolve } from '$app/paths';
  import '../../../src/routes/app.css';

  let {
    options,
    select,
    disabled = false,
    value = '',
    initialDialog,
    staticDialog = false,
  }: {
    options: { value: string; text: string }[];
    select: (value: string) => void;
    disabled?: boolean;
    value?: string;
    initialDialog?: DialogRequest;
    staticDialog?: boolean;
  } = $props();

  provideLocale('es-MX');
  const dialogs = provideDialogs();
  const dialog = untrack(() => initialDialog);
  if (dialog && !untrack(() => staticDialog)) void dialogs.open(dialog);
  let enabled = $state(true);
  const selectValue = (next: string) => {
    value = next;
    select(next);
  };

  function question() {
    void dialogs.open({
      kind: 'question',
      key: 'discard',
      title: '¿Descartar cambios?',
      message: 'Se perderá lo capturado.',
      accept: 'Descartar',
      cancel: 'Conservar',
    });
    void dialogs.open({
      kind: 'confirmation',
      key: 'delete',
      title: '¿Eliminar registro?',
      message: 'El registro quedará eliminado.',
      accept: 'Eliminar',
      destructive: true,
    });
  }
</script>

<button
  type="button"
  onclick={() => {
    enabled = !enabled;
  }}
>
  Alternar selector
</button>
<button type="button" onclick={question}>Pregunta de prueba</button>
<SelectField
  label="Categoría"
  placeholder="Elige categoría"
  {options}
  {value}
  disabled={disabled || !enabled}
  onSelect={selectValue}
>
  {#snippet leading(item)}
    <span aria-hidden="true" data-option={item}></span>
  {/snippet}
</SelectField>
{#if staticDialog && initialDialog}
  <DialogHost
    fallback={{ request: initialDialog, href: resolve('/(protected)') }}
  />
{:else}
  <DialogHost />
{/if}

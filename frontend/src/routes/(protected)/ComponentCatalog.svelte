<script lang="ts">
  import { useTranslation } from '#lib/shared/i18n/context.ts';
  import Button from '#lib/shared/presentation/Button.svelte';
  import SelectField from '#lib/shared/presentation/SelectField.svelte';
  import RadioGroup from '#lib/shared/presentation/RadioGroup.svelte';
  import LoadingState from '#lib/shared/presentation/LoadingState.svelte';
  import { useDialogs } from '#lib/shared/dialog/controller.ts';
  import { feedbackDialog } from '#lib/shared/dialog/errors.ts';
  import TextField from '#lib/shared/TextField.svelte';
  import StatusBadge from '#lib/modules/customers/presentation/StatusBadge.svelte';
  import { statuses } from '#lib/modules/customers/domain/customer.ts';
  import { formatStatus } from '#lib/modules/customers/presentation/format.ts';
  import {
    emailPattern,
    formAvailability,
  } from '#lib/shared/presentation/form-validation.ts';
  import { onMount } from 'svelte';

  let { expanded }: { expanded: boolean } = $props();

  const t = useTranslation();
  const dialogs = useDialogs();

  const options = $derived(
    statuses.map((status) => ({
      value: status,
      text: $t(formatStatus(status)),
    })),
  );
  let selected = $state('PENDING');
  let email = $state('');
  let valid = $state(false);
  let pending = $state(false);
  let timer: number | undefined;
  onMount(() => () => window.clearTimeout(timer));

  function choose(value: string) {
    selected = value;
  }

  function reset(event: Event) {
    event.preventDefault();
    email = '';
    selected = 'PENDING';
  }

  function preview(event: SubmitEvent) {
    event.preventDefault();
    if (!valid || pending) return;
    pending = true;
    timer = window.setTimeout(() => {
      pending = false;
      void dialogs.open(
        feedbackDialog('success', 'La prueba terminó correctamente.'),
      );
    }, 600);
  }
</script>

<details class="panel" id="component-catalog" open={expanded}>
  <summary>{$t('Catálogo de componentes')}</summary>
  <div class="catalog-content stack">
    <p class="intro">
      {$t('Prueba los controles del portal sin guardar datos.')}
    </p>
    <section class="stack">
      <h2>{$t('Formulario de prueba')}</h2>
      <form
        class="stack"
        novalidate
        onsubmit={preview}
        onreset={reset}
        use:formAvailability={(ready) => {
          valid = ready;
        }}
      >
        <div class="field">
          <TextField
            name="contactEmail"
            icon="mail"
            label={$t('Correo electrónico')}
            placeholder={$t('Ej. ana@example.com')}
            type="email"
            bind:value={email}
            maxlength={254}
            pattern={emailPattern}
          />
        </div>
        <SelectField
          label={$t('Estado')}
          value={selected}
          {options}
          onSelect={choose}
        />
        <RadioGroup
          name="exampleStatus"
          label={$t('Estado con botones de opción')}
          value={selected}
          {options}
          onSelect={choose}
        />
        <div class="example-actions">
          <Button type="submit" {pending} disabled={!valid}>
            {pending ? $t('Procesando…') : $t('Probar envío')}
          </Button>
          <Button type="reset" variant="secondary" disabled={pending}>
            {$t('Restablecer')}
          </Button>
        </div>
        {#if pending}<LoadingState message={$t('Procesando…')} />{/if}
      </form>
    </section>
    <section class="stack">
      <h2>{$t('Estados y avisos')}</h2>
      <div>
        {#each statuses as status (status)}<StatusBadge {status} />
        {/each}
      </div>
      <div class="example-actions">
        <Button
          variant="secondary"
          onclick={() =>
            void dialogs.open(
              feedbackDialog('success', 'El cliente fue registrado.'),
            )}
        >
          {$t('Mostrar mensaje de éxito')}
        </Button>
        <Button
          variant="secondary"
          onclick={() =>
            void dialogs.open(
              feedbackDialog('error', 'El correo ya está registrado.', [
                { field: 'email', message: 'Ingresa un correo válido.' },
              ]),
            )}
        >
          {$t('Mostrar mensaje de error')}
        </Button>
      </div>
    </section>
  </div>
</details>

<style>
  summary {
    min-block-size: var(--control);
    align-content: center;
    cursor: pointer;
    font-size: 1.125rem;
    font-weight: 700;
  }
  .catalog-content {
    margin-block-start: var(--space-4);
  }
  .intro {
    margin: 0;
    color: var(--muted);
  }
  .example-actions {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }
</style>

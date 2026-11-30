<script lang="ts">
  import PageHeading from '#lib/shared/presentation/PageHeading.svelte';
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

  const t = useTranslation();
  const dialogs = useDialogs();
  const title = $derived($t('Catálogo de componentes'));

  const options = $derived(
    statuses.map((status) => ({
      value: status,
      text: $t(formatStatus(status)),
    })),
  );
  let selected = $state('PENDING');
</script>

<svelte:head><title>{`${title}`}</title></svelte:head>
<main class="workspace stack">
  <PageHeading title={$t('Catálogo de componentes')} />
  <section class="panel stack">
    <h2>{$t('Acciones y formularios')}</h2>
    <div>
      <Button type="button">{$t('Acción principal')}</Button>
      <Button type="button" variant="secondary">
        {$t('Acción secundaria')}
      </Button>
      <Button type="button" pending>{$t('Procesando…')}</Button>
    </div>
    <div class="field">
      <TextField
        name="contactEmail"
        icon="mail"
        label={$t('Correo electrónico')}
        placeholder={$t('Ej. ana@example.com')}
        type="email"
        value="correo"
        maxlength={254}
        problem={$t('Ingresa un correo válido.')}
      />
    </div>
    <SelectField
      label={$t('Estado')}
      value={selected}
      {options}
      onSelect={(value: string) => {
        selected = value;
      }}
    />
    <RadioGroup
      name="exampleStatus"
      label={$t('Estado de ejemplo')}
      value="ACTIVE"
      {options}
    />
  </section>
  <section class="panel stack">
    <h2>{$t('Estados')}</h2>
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
    <LoadingState message={$t('Cargando clientes…')} />
  </section>
</main>

<style>
  .example-actions {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }
</style>

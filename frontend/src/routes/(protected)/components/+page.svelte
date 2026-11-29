<script lang="ts">
  import PageHeading from '#lib/shared/presentation/PageHeading.svelte';
  import { useTranslation } from '#lib/shared/i18n/context.ts';
  import Button from '#lib/shared/presentation/Button.svelte';
  import SelectField from '#lib/shared/presentation/SelectField.svelte';
  import RadioGroup from '#lib/shared/presentation/RadioGroup.svelte';
  import LoadingState from '#lib/shared/presentation/LoadingState.svelte';
  import FormMessage from '#lib/shared/FormMessage.svelte';
  import TextField from '#lib/shared/TextField.svelte';
  import StatusBadge from '#lib/modules/customers/presentation/StatusBadge.svelte';
  import { statuses } from '#lib/modules/customers/domain/customer.ts';
  import { formatStatus } from '#lib/modules/customers/presentation/format.ts';

  const t = useTranslation();

  const options = $derived(
    statuses.map((status) => ({
      value: status,
      text: $t(formatStatus(status)),
    })),
  );
  let selected = $state('PENDING');
</script>

<svelte:head><title>{$t('Catálogo de componentes')}</title></svelte:head>
<main class="shell workspace stack">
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
      placeholder={$t('Selecciona un estado')}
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
    <FormMessage message={$t('El cliente fue registrado.')} success />
    <FormMessage message={$t('El correo ya está registrado.')} />
    <LoadingState message={$t('Cargando clientes…')} />
  </section>
</main>

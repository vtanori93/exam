<script lang="ts">
  import CustomerTable from '#lib/modules/customers/presentation/CustomerTable.svelte';
  import type { Customer } from '#lib/modules/customers/domain/customer.ts';
  import TextField from '#lib/shared/TextField.svelte';
  import { provideLocale } from '#lib/shared/i18n/context.ts';
  import AuthBackdrop from '#lib/shared/presentation/AuthBackdrop.svelte';
  import PageHeading from '#lib/shared/presentation/PageHeading.svelte';
  import RadioGroup from '#lib/shared/presentation/RadioGroup.svelte';

  let { customers, problem }: { customers: Customer[]; problem?: string } =
    $props();
  provideLocale('es-MX');
</script>

<PageHeading title="Clientes" description="Consulta los resultados.">
  {#snippet actions()}<a href="#directory">Ver directorio</a>{/snippet}
</PageHeading>

<section id="directory">
  <CustomerTable {customers} onStatusSaved={() => {}} />
  <TextField
    name="email"
    label="Correo"
    placeholder="Tu correo"
    icon="mail"
    type="email"
    maxlength={254}
    {problem}
  />
  <TextField
    name="password"
    label="Contraseña"
    placeholder="Tu contraseña"
    icon="lock"
    type="password"
    maxlength={128}
  />
  <RadioGroup
    name="status"
    label="Estado"
    value="BLOCKED"
    onSelect={() => {}}
    options={[
      { value: 'ACTIVE', text: 'Activo' },
      { value: 'BLOCKED', text: 'Bloqueado' },
    ]}
  />
</section>

<AuthBackdrop />

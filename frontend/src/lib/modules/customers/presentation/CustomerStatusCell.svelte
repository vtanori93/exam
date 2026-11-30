<script lang="ts">
  import { enhance } from '$app/forms';
  import { resolve } from '$app/paths';
  import { onMount } from 'svelte';
  import { statuses, type Customer, type Status } from '../domain/customer';
  import { useTranslation } from '#lib/shared/i18n/context.ts';
  import Button from '#lib/shared/presentation/Button.svelte';
  import { submission } from '#lib/shared/submission.ts';
  import { formatStatus } from './format';
  import { confirmStatusChange } from './status-confirmation';

  let { customer, onSaved }: { customer: Customer; onSaved: () => void } =
    $props();
  const t = useTranslation();
  let draft = $state<Status>();
  let enhanced = $state(false);
  let pending = $state(false);
  onMount(() => {
    enhanced = true;
  });
  const submit = submission({
    operation: 'change-status',
    confirm: confirmStatusChange,
    setPending: (value) => {
      pending = value;
    },
    onSaved: () => {
      draft = undefined;
      onSaved();
    },
  });
</script>

<form
  class="status-form"
  method="POST"
  action={resolve('/(protected)/customers/[customer_id]/edit', {
    customer_id: customer.id,
  })}
  use:enhance={submit}
>
  <select
    class="native-select"
    name="status"
    aria-label={`${$t('Nuevo estado de')} ${customer.name}`}
    disabled={pending}
    onchange={(event) => {
      draft = statuses[event.currentTarget.selectedIndex];
    }}
  >
    {#each statuses as status (status)}
      {@const attributes = {
        value: status,
        selected: status === (draft ?? customer.status),
      }}
      <option {...attributes}>{$t(formatStatus(status))}</option>
    {/each}
  </select>
  <noscript>
    <label>
      <input type="checkbox" name="confirmed" value="true" required />
      {$t('Confirmo el nuevo estado')}
    </label>
  </noscript>
  <Button
    type="submit"
    variant="secondary"
    {pending}
    disabled={enhanced && (draft === undefined || draft === customer.status)}
    aria-label={`${$t('Aplicar estado de')} ${customer.name}`}
  >
    {$t('Aplicar')}
  </Button>
</form>

<style>
  .status-form {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2);
  }
  select {
    inline-size: auto;
    flex: 1 1 8rem;
    min-inline-size: min(8rem, 100%);
  }
</style>

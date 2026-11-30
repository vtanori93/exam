<script lang="ts">
  import PageHeading from '#lib/shared/presentation/PageHeading.svelte';
  import { useTranslation } from '#lib/shared/i18n/context.ts';
  import RadioGroup from '#lib/shared/presentation/RadioGroup.svelte';
  import Button from '#lib/shared/presentation/Button.svelte';
  import { resolve } from '$app/paths';
  import { enhance } from '$app/forms';
  import type { PageProps } from './$types';
  import {
    statuses,
    type Status,
  } from '#lib/modules/customers/domain/customer.ts';
  import { formatStatus } from '#lib/modules/customers/presentation/format.ts';
  import FormMessage from '#lib/shared/FormMessage.svelte';
  import { guardChanges } from '#lib/shared/dialog/navigation.ts';
  import { submission } from '#lib/shared/submission.ts';
  import { onMount } from 'svelte';

  const t = useTranslation();
  const title = $derived($t('Editar estado'));

  let { data, form, params }: PageProps = $props();
  let pending = $state(false);
  let draftStatus = $state<Status>();
  let enhanced = $state(false);
  const changed = $derived(
    draftStatus !== undefined && draftStatus !== data.customer.status,
  );
  onMount(() => {
    enhanced = true;
  });
  guardChanges(
    () => !pending && changed,
    () => {
      draftStatus = undefined;
    },
  );
  const submit = submission({
    operation: 'change-status',
    retryUntil: () => form?.retryUntil,
    setPending: (value) => {
      pending = value;
    },
    confirm: {
      title: '¿Guardar el nuevo estado?',
      message:
        'El nuevo estado se aplicará a este cliente y aparecerá en el directorio.',
      accept: 'Confirmar cambio',
    },
  });
</script>

<svelte:head>
  <title>{`${title} | ${data.customer.name}`}</title>
</svelte:head>
<main class="workspace stack">
  <PageHeading {title} description={data.customer.name}>
    {#snippet actions()}
      <a
        href={resolve('/(protected)/customers/[customer_id]', {
          customer_id: params.customer_id,
        })}
      >
        {$t('Volver al detalle')}
      </a>
    {/snippet}
  </PageHeading>
  <div class="panel">
    <form class="stack" method="POST" novalidate use:enhance={submit}>
      <FormMessage
        message={form?.message}
        success={form?.success}
        details={form?.errors}
        href={resolve('/(protected)/customers/[customer_id]/edit', params)}
      />
      <RadioGroup
        name="status"
        label={$t('Nuevo estado')}
        value={draftStatus ?? data.customer.status}
        onSelect={(value: Status) => {
          draftStatus = value;
        }}
        options={statuses.map((status) => ({
          value: status,
          text: $t(formatStatus(status)),
        }))}
      />
      <noscript>
        <label>
          <input type="checkbox" name="confirmed" value="true" required />
          {$t('Confirmo el nuevo estado')}
        </label>
      </noscript>
      <Button {pending} disabled={enhanced && !changed}>
        {pending ? $t('Guardando…') : $t('Guardar estado')}
      </Button>
    </form>
  </div>
</main>

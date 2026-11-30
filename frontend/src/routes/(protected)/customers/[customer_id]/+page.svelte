<script lang="ts">
  import PageHeading from '#lib/shared/presentation/PageHeading.svelte';
  import { useLocale, useTranslation } from '#lib/shared/i18n/context.ts';
  import RadioGroup from '#lib/shared/presentation/RadioGroup.svelte';
  import Button from '#lib/shared/presentation/Button.svelte';
  import { resolve } from '$app/paths';
  import { enhance } from '$app/forms';
  import type { PageProps } from './$types';
  import { statuses } from '#lib/modules/customers/domain/customer.ts';
  import {
    formatDate,
    formatStatus,
  } from '#lib/modules/customers/presentation/format.ts';
  import StatusBadge from '#lib/modules/customers/presentation/StatusBadge.svelte';
  import FormMessage from '#lib/shared/FormMessage.svelte';
  import { guardChanges } from '#lib/shared/dialog/navigation.ts';
  import { submission } from '#lib/shared/submission.ts';

  const t = useTranslation();
  const title = $derived($t('Panel de clientes'));
  const locale = useLocale();

  let { data, form }: PageProps = $props();
  let pending = $state(false);
  let draftStatus = $state<string | undefined>();
  guardChanges(
    () =>
      !pending &&
      draftStatus !== undefined &&
      draftStatus !== data.customer.status,
    () => {
      draftStatus = undefined;
    },
  );
  function trackStatus(event: Event) {
    if (
      event.target instanceof HTMLInputElement &&
      event.target.name === 'status'
    ) {
      draftStatus = event.target.value;
    }
  }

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
  <title>{`${data.customer.name} | ${title}`}</title>
</svelte:head>
<main class="shell workspace stack">
  <PageHeading title={data.customer.name}>
    {#snippet actions()}
      <a href={resolve('/(protected)')}>{$t('Volver al directorio')}</a>
    {/snippet}
  </PageHeading>
  <article class="panel stack detail">
    <dl>
      <dt>{$t('Correo electrónico')}</dt>
      <dd>{data.customer.email}</dd>
      <dt>{$t('Fecha de registro')}</dt>
      <dd>
        <time datetime={data.customer.created_at}>
          {formatDate(data.customer.created_at, $locale)}
        </time>
      </dd>
      <dt>{$t('Estado actual')}</dt>
      <dd><StatusBadge status={data.customer.status} /></dd>
    </dl>
    <form
      class="stack"
      method="POST"
      novalidate
      use:enhance={submit}
      onchange={trackStatus}
    >
      <FormMessage message={form?.message} success={form?.success} />
      <RadioGroup
        name="status"
        label={$t('Nuevo estado')}
        value={draftStatus ?? data.customer.status}
        options={statuses.map((status) => ({
          value: status,
          text: $t(formatStatus(status)),
        }))}
      />
      <noscript>
        <label>
          <input type="checkbox" name="confirmed" value="true" />
          {$t('Confirmo el nuevo estado')}
        </label>
      </noscript>
      <Button {pending}>
        {pending ? $t('Guardando…') : $t('Guardar estado')}
      </Button>
    </form>
  </article>
</main>

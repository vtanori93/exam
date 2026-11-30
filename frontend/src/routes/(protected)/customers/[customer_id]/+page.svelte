<script lang="ts">
  import PageHeading from '#lib/shared/presentation/PageHeading.svelte';
  import { useLocale, useTranslation } from '#lib/shared/i18n/context.ts';
  import { resolve } from '$app/paths';
  import type { PageProps } from './$types';
  import { formatDate } from '#lib/modules/customers/presentation/format.ts';
  import StatusBadge from '#lib/modules/customers/presentation/StatusBadge.svelte';

  const t = useTranslation();
  const title = $derived($t('Panel de clientes'));
  const locale = useLocale();

  let { data, params }: PageProps = $props();
</script>

<svelte:head>
  <title>{`${data.customer.name} | ${title}`}</title>
</svelte:head>
<main class="workspace stack">
  <PageHeading title={data.customer.name}>
    {#snippet actions()}
      <a href={resolve('/(protected)')}>{$t('Volver al directorio')}</a>
      <a
        class="control-button"
        href={resolve('/(protected)/customers/[customer_id]/edit', {
          customer_id: params.customer_id,
        })}
      >
        {$t('Editar estado')}
      </a>
    {/snippet}
  </PageHeading>
  <article class="panel stack">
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
  </article>
</main>

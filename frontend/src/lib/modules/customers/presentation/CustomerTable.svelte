<script lang="ts">
  import { useLocale, useTranslation } from '#lib/shared/i18n/context.ts';
  import { resolve } from '$app/paths';
  import type { Customer } from '../domain/customer';
  import { formatDate } from './format';
  import StatusBadge from './StatusBadge.svelte';
  import CustomerStatusCell from './CustomerStatusCell.svelte';

  const t = useTranslation();
  const locale = useLocale();
  let {
    customers,
    onStatusSaved,
  }: { customers: Customer[]; onStatusSaved: () => void } = $props();
</script>

<!-- svelte-ignore a11y_no_noninteractive_tabindex (La región permite desplazar la tabla con el teclado.) -->
<div
  class="table-wrap"
  role="region"
  aria-label={$t('Listado de clientes')}
  tabindex="0"
>
  <!-- svelte-ignore a11y_no_redundant_roles (Conserva la semántica de tabla en Safari al usar la cuadrícula móvil.) -->
  <table class="customer-table" role="table">
    <caption class="sr-only">{$t('Listado de clientes')}</caption>
    <thead>
      <tr>
        <th scope="col" role="columnheader">{$t('Nombre')}</th><th
          scope="col"
          role="columnheader"
        >
          {$t('Correo')}
        </th><th scope="col" role="columnheader">
          {$t('Estado')}
        </th>
        <th scope="col" role="columnheader">{$t('Registro')}</th><th
          scope="col"
          role="columnheader"
        >
          {$t('Detalle')}
        </th>
        <th scope="col" role="columnheader">{$t('Cambiar estado')}</th>
      </tr>
    </thead>
    <!-- svelte-ignore a11y_no_redundant_roles (Safari requiere el rol explícito en la cuadrícula móvil.) -->
    <tbody role="rowgroup">
      {#each customers as customer (customer.id)}
        <!-- svelte-ignore a11y_no_redundant_roles (Safari requiere el rol explícito en la cuadrícula móvil.) -->
        <tr role="row">
          <th scope="row" role="rowheader">{customer.name}</th>
          <td role="cell">
            <span class="card-label" aria-hidden="true">{$t('Correo')}</span>
            <span>{customer.email}</span>
          </td>
          <td role="cell">
            <span class="card-label" aria-hidden="true">{$t('Estado')}</span>
            <StatusBadge status={customer.status} />
          </td>
          <td role="cell">
            <span class="card-label" aria-hidden="true">{$t('Registro')}</span>
            <time datetime={customer.created_at}>
              {formatDate(customer.created_at, $locale)}
            </time>
          </td>
          <td role="cell">
            <a
              href={resolve('/(protected)/customers/[customer_id]', {
                customer_id: customer.id,
              })}
              aria-label={`${$t('Ver detalle de')} ${customer.name}`}
            >
              {$t('Ver detalle')}
            </a>
          </td>
          <td role="cell">
            <span class="card-label" aria-hidden="true">
              {$t('Cambiar estado')}
            </span>
            <CustomerStatusCell {customer} onSaved={onStatusSaved} />
          </td>
        </tr>
      {/each}
    </tbody>
  </table>
</div>

<style>
  .card-label {
    display: none;
  }
  @media (max-width: 40rem) {
    .table-wrap {
      overflow: visible;
    }
    .customer-table,
    tbody,
    tbody tr {
      display: grid;
      min-inline-size: 0;
    }
    thead {
      position: absolute;
      inline-size: 1px;
      block-size: 1px;
      overflow: hidden;
      clip-path: inset(50%);
    }
    tbody {
      gap: var(--space-3);
    }
    tbody tr {
      padding: var(--space-3);
      gap: var(--space-2);
      border: 1px solid var(--line);
      border-radius: var(--radius-control);
      background: var(--surface);
    }
    tbody th,
    tbody td {
      padding: 0;
      border: 0;
    }
    tbody th {
      font-size: 1rem;
    }
    .card-label {
      display: block;
      color: var(--ink-soft);
      font-weight: 700;
    }
    tbody a {
      display: inline-flex;
      align-items: center;
      inline-size: fit-content;
      min-block-size: var(--control);
    }
  }
</style>

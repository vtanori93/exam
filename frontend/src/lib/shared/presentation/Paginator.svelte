<script lang="ts" generics="Size extends number">
  import { useLocale, useTranslation } from '#lib/shared/i18n/context.ts';
  import { pageWindow } from './page-window';
  import MaterialIcon, { type MaterialIconName } from './MaterialIcon.svelte';
  import SelectField from './SelectField.svelte';

  let {
    page,
    size,
    total,
    count,
    sizes,
    loading = false,
    variant = 'default',
    onPage,
    onSize,
  }: {
    page: number;
    size: Size;
    total: number;
    count: number;
    sizes: readonly Size[];
    loading?: boolean;
    variant?: 'default' | 'compact';
    onPage: (page: number) => void;
    onSize: (size: Size) => void;
  } = $props();

  const t = useTranslation();
  const locale = useLocale();
  const numbers = $derived(new Intl.NumberFormat($locale));
  const pages = $derived(Math.ceil(total / size));
  const visible = $derived(pageWindow(page, pages));
  const options = $derived(
    sizes.map((value) => ({
      value: String(value),
      text: numbers.format(value),
    })),
  );
  const startDisabled = $derived(loading || pages === 0 || page <= 1);
  const endDisabled = $derived(loading || page >= pages);
  const from = $derived(count ? (page - 1) * size + 1 : 0);
  const to = $derived(count ? from + count - 1 : 0);
  const range = $derived(
    from === to
      ? numbers.format(from)
      : `${numbers.format(from)}–${numbers.format(to)}`,
  );
  const rangeLabel = $derived(
    $t(
      total === 1
        ? 'Mostrando {range} de {total} cliente'
        : 'Mostrando {range} de {total} clientes',
    )
      .replace('{range}', range)
      .replace('{total}', numbers.format(total)),
  );
  const status = $derived(
    $t('Página {page} de {pages}')
      .replace('{page}', numbers.format(page))
      .replace('{pages}', numbers.format(pages)),
  );

  function jump(target: number) {
    if (!loading && target !== page && target >= 1 && target <= pages)
      onPage(target);
  }

  function changeSize(value: string) {
    const next = sizes.find((candidate) => String(candidate) === value);
    if (!loading && next !== undefined && next !== size) onSize(next);
  }
</script>

{#snippet step(
  label: string,
  target: number,
  disabled: boolean,
  icon: MaterialIconName,
)}
  <button
    type="button"
    class="step"
    class:boundary={icon === 'first_page' || icon === 'last_page'}
    aria-label={label}
    title={label}
    {disabled}
    onclick={() => jump(target)}
  >
    <MaterialIcon name={icon} />
  </button>
{/snippet}

<nav
  class="pager"
  class:compact={variant === 'compact'}
  aria-label={$t('Paginación')}
  aria-busy={loading || undefined}
>
  <div class="bar">
    <p class="range" aria-live="polite">{rangeLabel}</p>
    <div class="page-size">
      <SelectField
        label={$t('Clientes por página')}
        value={String(size)}
        {options}
        variant="compact"
        disabled={loading}
        onSelect={changeSize}
      />
    </div>
    <div class="navigation">
      {@render step($t('Primera página'), 1, startDisabled, 'first_page')}
      {@render step(
        $t('Anterior'),
        Math.min(page - 1, pages),
        startDisabled,
        'chevron_left',
      )}
      {#each visible as item (item)}
        {#if typeof item === 'number'}
          <button
            type="button"
            class="page-number"
            aria-current={item === page ? 'page' : undefined}
            aria-label={`${$t('Página')} ${numbers.format(item)}`}
            disabled={loading}
            onclick={() => jump(item)}
          >
            {numbers.format(item)}
          </button>
        {:else}
          <span class="gap" aria-hidden="true">…</span>
        {/if}
      {/each}
      {#if pages > 0}<span class="status" class:outside={page > pages}>
          {status}
        </span>{/if}
      {@render step($t('Siguiente'), page + 1, endDisabled, 'chevron_right')}
      {@render step(
        $t('Última página'),
        pages,
        loading || pages === 0 || page === pages,
        'last_page',
      )}
    </div>
  </div>
</nav>

<style>
  .pager {
    container: pager / inline-size;
    border-block-start: 1px solid var(--line);
    padding-block-start: var(--space-3);
    color: var(--pager-text, var(--muted));
    font-size: var(--text-small);
    --button-size: var(--pager-button-size, 2.5rem);
    --button-gap: var(--pager-button-gap, var(--space-1));
  }
  .compact {
    --button-size: var(--pager-button-size, 2.125rem);
  }
  .bar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-3);
  }
  .range {
    flex: 1 1 auto;
    margin: 0;
    color: var(--pager-emphasis, var(--ink));
    font-variant-numeric: tabular-nums;
    font-weight: 700;
  }
  .navigation {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: var(--button-gap);
    margin-inline-start: auto;
  }
  .navigation button {
    display: inline-grid;
    place-items: center;
    min-inline-size: var(--button-size);
    min-block-size: var(--button-size);
    padding-inline: var(--space-2);
    border: 1px solid var(--pager-border, var(--control-line));
    border-radius: var(--pager-radius, var(--radius-control));
    background: var(--pager-surface, var(--surface));
    color: var(--pager-ink, var(--ink));
    font-weight: 700;
    font-variant-numeric: tabular-nums;
    cursor: pointer;
    --press-background: var(--pager-hover, var(--accent-soft));
  }
  .navigation
    button:hover:not(:disabled, [aria-current], :active, [data-pressed]) {
    background: var(--pager-hover, var(--accent-soft));
    color: var(--accent-hover);
    border-color: var(--accent);
  }
  .navigation button[aria-current='page'] {
    background: var(--pager-current, var(--accent-gradient));
    color: var(--pager-current-ink, #fff);
    border-color: transparent;
    cursor: default;
  }
  .navigation button:disabled {
    opacity: 0.56;
    cursor: not-allowed;
  }
  .navigation .step {
    padding-inline: 0;
  }
  .gap {
    padding-inline: var(--space-1);
  }
  .status {
    display: none;
    white-space: nowrap;
  }
  .outside {
    display: block;
  }
  @container pager (max-width: 35rem) {
    .bar {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      align-items: start;
    }
    .page-size :global(.select-field) {
      display: grid;
    }
    .page-size :global(:is(.select-trigger, .native-select)) {
      inline-size: 100%;
      min-block-size: var(--control);
    }
    .page-size :global([role='listbox']) {
      position: static;
      max-block-size: none;
    }
    .navigation {
      --button-size: var(--control);
      display: grid;
      grid-template-columns: auto minmax(0, 1fr) auto;
      gap: var(--space-2);
      margin-inline-start: 0;
    }
    .navigation .page-number,
    .navigation .boundary,
    .gap {
      display: none;
    }
    .status {
      display: block;
      text-align: center;
      white-space: normal;
    }
  }
</style>

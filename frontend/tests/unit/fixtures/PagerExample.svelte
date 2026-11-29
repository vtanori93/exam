<script lang="ts">
  import { provideLocale } from '#lib/shared/i18n/context.ts';
  import type { Locale } from '#lib/shared/i18n/locale.ts';
  import Paginator from '#lib/shared/presentation/Paginator.svelte';
  import { untrack } from 'svelte';

  let {
    page,
    total,
    count,
    loading = false,
    locale = 'es-MX',
  }: {
    page: number;
    total: number;
    count: number;
    loading?: boolean;
    locale?: Locale;
  } = $props();

  provideLocale(untrack(() => locale));
</script>

<Paginator
  {page}
  size={25}
  {total}
  {count}
  sizes={[25, 50, 75, 100]}
  {loading}
  onPage={() => undefined}
  onSize={() => undefined}
/>

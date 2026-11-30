<script lang="ts">
  import SelectField from '../presentation/SelectField.svelte';
  import Button from '../presentation/Button.svelte';
  import { saveLocale, useLocale } from './context.ts';
  import type { Locale } from './locale.ts';
  import { asset } from '$app/paths';

  import { useTranslation } from './context.ts';

  let {
    compact = false,
    showOptions = false,
  }: { compact?: boolean; showOptions?: boolean } = $props();
  const t = useTranslation();
  const locale = useLocale();
  const target = $derived<Locale>($locale === 'es-MX' ? 'en-MX' : 'es-MX');
  const options = [
    {
      value: 'es-MX',
      text: 'Español (MX)',
      shortText: 'ES',
      lang: 'es-MX',
      flag: asset('flags/mx.png'),
    },
    {
      value: 'en-MX',
      text: 'English (MX)',
      shortText: 'EN',
      lang: 'en-MX',
      flag: asset('flags/us.png'),
    },
  ];

  function change(value: string) {
    if (value !== 'es-MX' && value !== 'en-MX') return;
    saveLocale(value);
    locale.set(value);
  }
</script>

{#if compact || showOptions}
  <SelectField
    label={$t('Idioma')}
    value={$locale}
    {options}
    variant={compact ? 'compact' : 'default'}
    tone={compact ? 'dark' : 'light'}
    hideLabel={compact}
    onSelect={change}
  >
    {#snippet leading(value)}
      {@const flag = options.find((option) => option.value === value)?.flag}
      {#if flag}<img class="flag" src={flag} alt="" />{/if}
    {/snippet}
  </SelectField>
{:else}
  <Button
    variant="secondary"
    type="button"
    lang={target}
    onclick={() => change(target)}
  >
    {target === 'en-MX' ? 'English (MX)' : 'Español (MX)'}
  </Button>
{/if}

<style>
  .flag {
    inline-size: 1.25rem;
    block-size: 0.875rem;
    flex: none;
    object-fit: contain;
  }
</style>

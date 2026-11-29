<script lang="ts">
  import { useTranslation } from '#lib/shared/i18n/context.ts';

  const t = useTranslation();
  let {
    message,
    success = false,
  }: { message?: string | undefined; success?: boolean | undefined } = $props();
</script>

{#if message}
  <p class:success class="notice" role={success ? 'status' : 'alert'}>
    {$t(message)}
  </p>
{/if}

<script lang="ts">
  import { onMount } from 'svelte';
  import type { ResolvedPathname } from '$app/types';
  import { useDialogs, type DialogRequest } from './dialog/controller';
  import { feedbackDialog } from './dialog/errors';
  import DialogHost from './dialog/DialogHost.svelte';

  const dialogs = useDialogs();
  let {
    message,
    success = false,
    info = false,
    details,
    title,
    href,
  }: {
    message?: string | undefined;
    success?: boolean | undefined;
    info?: boolean;
    details?: DialogRequest['details'];
    title?: string;
    href: ResolvedPathname;
  } = $props();
  const fallback = $derived.by(() => {
    if (!message) return undefined;
    return {
      href,
      request: feedbackDialog(
        info ? 'info' : success ? 'success' : 'error',
        message,
        details,
        title,
      ),
    };
  });

  onMount(() => {
    if (fallback) void dialogs.open(fallback.request);
  });
</script>

{#if fallback}
  <noscript>
    <DialogHost {fallback} />
  </noscript>
{/if}

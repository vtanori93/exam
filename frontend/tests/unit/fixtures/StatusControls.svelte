<script lang="ts">
  import ActivityIndicator from '#lib/shared/presentation/ActivityIndicator.svelte';
  import Button from '#lib/shared/presentation/Button.svelte';
  import FormMessage from '#lib/shared/FormMessage.svelte';
  import LoadingState from '#lib/shared/presentation/LoadingState.svelte';
  import { provideLocale } from '#lib/shared/i18n/context.ts';

  provideLocale('en-MX');

  let {
    pending,
    success,
    message,
  }: {
    pending: boolean;
    success?: boolean;
    message?: string;
  } = $props();
</script>

<Button {pending} type="submit">Guardar</Button>
<ActivityIndicator active={pending} />
<FormMessage {success} {message} />
{#if pending}
  <LoadingState message="Cargando" />
{/if}

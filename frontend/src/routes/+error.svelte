<script lang="ts">
  import { useTranslation } from '#lib/shared/i18n/context.ts';
  import { goto } from '$app/navigation';
  import { resolve } from '$app/paths';
  import { useDialogs } from '#lib/shared/dialog/controller.ts';
  import { errorDialog } from '#lib/shared/dialog/errors.ts';
  import { RequestProblem } from '#lib/shared/problem.ts';
  import { page } from '$app/state';
  import DialogHost from '#lib/shared/dialog/DialogHost.svelte';

  const t = useTranslation();
  const title = $derived($t('Panel de clientes'));

  const dialogs = useDialogs();
  const home = resolve('/(protected)');
  const notification = $derived(
    errorDialog(
      page.route.id === '/(protected)/customers/[customer_id]'
        ? 'customer-detail'
        : 'page',
      new RequestProblem(page.status, {
        message: '',
        errors: [],
        ...(page.error?.requestId ? { requestId: page.error.requestId } : {}),
      }),
    ),
  );

  $effect(() => {
    const path = page.url.href;
    void dialogs.open(notification).then((result) => {
      if (result === 'accepted' && page.url.href === path)
        void goto(home, { replaceState: true });
    });
  });
</script>

<svelte:head><title>{`${title}`}</title></svelte:head>
<main class="workspace">
  <section class="panel stack" aria-label={$t('Panel de clientes')}>
    <div class="brand-mark" aria-hidden="true"></div>
    <h1>{$t('Panel de clientes')}</h1>
    <noscript>
      <DialogHost fallback={{ request: notification, href: home }} />
    </noscript>
    <a href={home}>{$t('Volver al portal')}</a>
  </section>
</main>

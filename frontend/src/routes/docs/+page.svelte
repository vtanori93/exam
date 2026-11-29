<script lang="ts">
  import LanguageSwitch from '#lib/shared/i18n/LanguageSwitch.svelte';
  import { useTranslation } from '#lib/shared/i18n/context.ts';
  import { useDialogs } from '#lib/shared/dialog/controller.ts';
  import { errorDialog } from '#lib/shared/dialog/errors.ts';
  import { resolve } from '$app/paths';
  import { onMount } from 'svelte';

  const t = useTranslation();
  let container: HTMLDivElement;
  const dialogs = useDialogs();
  let failed = $state(false);

  onMount(() => {
    let mounted = true;
    Promise.all([
      import('swagger-ui-dist/swagger-ui-bundle.js'),
      import('swagger-ui-dist/swagger-ui.css'),
    ])
      .then(([{ default: SwaggerUI }]) => {
        if (mounted)
          SwaggerUI({
            domNode: container,
            url: '/api/openapi.json',
            persistAuthorization: false,
            validatorUrl: null,
            requestInterceptor: (request) => ({
              ...request,
              credentials: 'omit',
            }),
          });
      })
      .catch(() => {
        if (mounted) {
          failed = true;
          void dialogs.open(errorDialog('swagger', undefined));
        }
      });
    return () => {
      mounted = false;
    };
  });
</script>

<svelte:head><title>{$t('Documentación de la API')}</title></svelte:head>
<main class="shell workspace stack docs-page">
  <div><LanguageSwitch /></div>
  <a href={resolve('/(protected)')}>{$t('Volver al panel')}</a>
  <h1>{$t('Documentación de la API')}</h1>
  <p>
    {$t(
      'Autoriza con tu usuario y contraseña para probar las operaciones del panel.',
    )}
  </p>
  {#if failed}<p role="alert">{$t('No se pudo cargar Swagger.')}</p>{/if}
  <div class="docs-host" bind:this={container}></div>
</main>

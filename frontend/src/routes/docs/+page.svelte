<script lang="ts">
  import LanguageSwitch from '#lib/shared/i18n/LanguageSwitch.svelte';
  import { useTranslation } from '#lib/shared/i18n/context.ts';
  import { useDialogs } from '#lib/shared/dialog/controller.ts';
  import { errorDialog } from '#lib/shared/dialog/errors.ts';
  import { resolve } from '$app/paths';
  import { onMount } from 'svelte';

  const t = useTranslation();
  const title = $derived($t('Documentación de la API'));
  let container: HTMLDivElement;
  const dialogs = useDialogs();

  onMount(() => {
    let mounted = true;
    import('./swagger-ui-client')
      .then(({ default: SwaggerUI }) => {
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
        if (mounted)
          void dialogs.open({
            ...errorDialog('swagger', undefined),
            message: 'No se pudo cargar Swagger.',
          });
      });
    return () => {
      mounted = false;
    };
  });
</script>

<svelte:head><title>{`${title}`}</title></svelte:head>
<main class="workspace stack docs-page">
  <div><LanguageSwitch /></div>
  <a href={resolve('/(protected)')}>{$t('Volver al panel')}</a>
  <h1>{$t('Documentación de la API')}</h1>
  <p>
    {$t(
      'Autoriza con tu usuario y contraseña para probar las operaciones del panel.',
    )}
  </p>
  <div class="docs-host" bind:this={container}></div>
</main>

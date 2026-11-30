<script lang="ts">
  import AuthBackdrop from '#lib/shared/presentation/AuthBackdrop.svelte';
  import LanguageSwitch from '#lib/shared/i18n/LanguageSwitch.svelte';
  import { useTranslation } from '#lib/shared/i18n/context.ts';
  import Button from '#lib/shared/presentation/Button.svelte';
  import { resolve } from '$app/paths';
  import { enhance } from '$app/forms';
  import TextField from '#lib/shared/TextField.svelte';
  import FormMessage from '#lib/shared/FormMessage.svelte';
  import { submission } from '#lib/shared/submission.ts';
  import { formAvailability } from '#lib/shared/presentation/form-validation.ts';
  import type { PageProps } from './$types';

  const t = useTranslation();
  const title = $derived($t('Iniciar sesión | Nexo Clientes'));
  let { form, data }: PageProps = $props();
  let pending = $state(false);
  let valid = $state(true);
  const submit = submission({
    operation: 'login',
    setPending: (value) => {
      pending = value;
    },
    clearPassword: true,
    retryUntil: () => form?.retryUntil,
  });
</script>

<svelte:head><title>{`${title}`}</title></svelte:head>
<div class="login-page">
  <header class="login-header">
    <div class="header-lockup">
      <span class="brand-mark header-mark" aria-hidden="true"></span>
      <div class="brand-copy">
        <strong>Nexo Clientes</strong>
        <small>{$t('Tus clientes, en orden.')}</small>
      </div>
    </div>
    <LanguageSwitch compact />
  </header>
  <main class="workspace login-content">
    <AuthBackdrop />
    <div class="login-card">
      <div class="card-heading">
        <span class="brand-mark card-mark" aria-hidden="true"></span>
        <h1>{$t('Iniciar sesión')}</h1>
      </div>
      <form
        class="stack"
        method="POST"
        novalidate
        use:enhance={submit}
        use:formAvailability={(ready) => {
          valid = ready;
        }}
      >
        {#if data.sessionExpired && !form?.message}
          <FormMessage
            info
            title="Sesión vencida"
            message="Tu sesión terminó. Ingresa de nuevo para continuar."
            href={resolve('/login')}
          />
        {/if}
        <FormMessage message={form?.message} href={resolve('/login')} />
        <div class="field">
          <TextField
            name="username"
            icon="person"
            label={$t('Usuario')}
            placeholder={$t('Tu nombre de usuario')}
            value={form?.username}
            maxlength={64}
            pattern={String.raw`.*\S.*`}
            autocomplete="username"
            focusOnMount
          />
        </div>
        <div class="field">
          <TextField
            name="password"
            icon="lock"
            label={$t('Contraseña')}
            placeholder={$t('Tu contraseña')}
            type="password"
            maxlength={128}
            autocomplete="current-password"
          />
        </div>
        <Button {pending} disabled={!valid} class="sign-in">
          {pending ? $t('Ingresando…') : $t('Ingresar')}
        </Button>
        <div class="separator" aria-hidden="true">{$t('o')}</div>
        <a class="control-button secondary docs-action" href={resolve('/docs')}>
          {$t('Documentación de la API')}
        </a>
      </form>
    </div>
  </main>
  <footer class="login-footer">
    <p>
      {$t('© 2026 Nexo Clientes. Todos los derechos reservados.')}
    </p>
  </footer>
</div>

<style>
  .login-page {
    display: grid;
    grid-template-rows: auto 1fr auto;
    min-block-size: 100dvh;
  }
  .login-header {
    position: relative;
    z-index: 2;
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: center;
    gap: var(--space-2) var(--space-4);
    padding: var(--space-5);
    border-block-end: 1px solid rgb(255 255 255 / 75%);
    background: var(--nav);
    backdrop-filter: saturate(1.4) blur(12px);
  }
  .header-lockup {
    display: flex;
    gap: var(--space-3);
    align-items: center;
  }
  .header-mark {
    inline-size: 46px;
    block-size: 46px;
    border-radius: 24%;
  }
  .brand-copy {
    display: grid;
    line-height: 1.25;
  }
  .brand-copy strong {
    font-size: 1.02rem;
  }
  .brand-copy small {
    color: var(--on-app-muted);
    font-size: 0.8rem;
  }
  .login-content {
    position: relative;
    display: grid;
    place-items: center;
    min-inline-size: 0;
    background: radial-gradient(
      55% 45% at 50% 42%,
      rgb(96 165 250 / 22%),
      transparent 70%
    );
  }
  .login-card {
    position: relative;
    display: grid;
    gap: var(--space-5);
    inline-size: min(100%, 440px);
    padding: var(--space-5);
    border: 1px solid rgb(255 255 255 / 70%);
    border-radius: 18px;
    color: var(--ink);
    background: var(--surface);
    --focus-on-app: var(--focus);
  }
  .card-heading {
    display: grid;
    justify-items: center;
    gap: 6px;
    text-align: center;
  }
  .card-heading h1 {
    font-size: 1.55rem;
    letter-spacing: -0.02em;
  }
  .card-mark {
    inline-size: 76px;
    block-size: 76px;
    margin-block-end: var(--space-2);
    border-radius: 24%;
    background-color: var(--accent-soft);
  }
  .login-card :global(.sign-in) {
    margin-block-start: 2px;
  }
  .separator {
    display: flex;
    align-items: center;
    gap: var(--space-3);
    color: var(--muted);
    font-size: 0.8rem;
  }
  .separator::before,
  .separator::after {
    content: '';
    flex: 1;
    border-block-start: 1px solid var(--line);
  }
  .docs-action {
    text-align: center;
    text-decoration: none;
  }
  .login-footer {
    display: flex;
    justify-content: center;
    flex-wrap: wrap;
    gap: var(--space-1) var(--space-4);
    padding: var(--space-5) max(var(--space-5), env(safe-area-inset-right))
      calc(var(--space-5) + env(safe-area-inset-bottom))
      max(var(--space-5), env(safe-area-inset-left));
    border-block-start: 1px solid var(--glass-line);
    background: var(--nav);
    color: var(--on-app-muted);
    font-size: 0.8rem;
    text-align: center;
  }
  @media (max-width: 639px) {
    .brand-copy small {
      display: none;
    }
  }
</style>

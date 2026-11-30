<script lang="ts">
  import { resolve } from '$app/paths';
  import LanguageSwitch from '#lib/shared/i18n/LanguageSwitch.svelte';
  import { useTranslation } from '#lib/shared/i18n/context.ts';
  import Button from '#lib/shared/presentation/Button.svelte';
  import PageHeading from '#lib/shared/presentation/PageHeading.svelte';
  import type { PageProps } from './$types';

  let { data }: PageProps = $props();
  const t = useTranslation();
  const title = $derived($t('Perfil'));
</script>

<svelte:head><title>{`${title} | Nexo Clientes`}</title></svelte:head>
<main class="workspace stack">
  <PageHeading {title} />
  <section class="panel stack" aria-labelledby="profile-account">
    <h2 id="profile-account">{$t('Cuenta')}</h2>
    <div class="account">
      <span class="avatar" aria-hidden="true">
        {data.identity.username.slice(0, 1).toUpperCase()}
      </span>
      <strong>{data.identity.username}</strong>
    </div>
    <div class="language"><LanguageSwitch showOptions /></div>
    <form method="POST" action={resolve('/logout')}>
      <Button variant="secondary">{$t('Cerrar sesión')}</Button>
    </form>
  </section>
</main>

<style>
  .account {
    display: flex;
    align-items: center;
    gap: var(--space-3);
    overflow-wrap: anywhere;
  }
  .avatar {
    display: grid;
    place-items: center;
    inline-size: var(--control);
    block-size: var(--control);
    flex: none;
    border-radius: 50%;
    background: var(--accent-gradient);
    color: var(--nav-text);
    font-weight: 700;
  }
  .language {
    max-inline-size: 20rem;
  }
</style>

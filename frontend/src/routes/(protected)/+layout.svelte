<script lang="ts">
  import NavigationDrawer from '#lib/shared/presentation/NavigationDrawer.svelte';
  import LanguageSwitch from '#lib/shared/i18n/LanguageSwitch.svelte';
  import { useTranslation } from '#lib/shared/i18n/context.ts';
  import Button from '#lib/shared/presentation/Button.svelte';
  import MaterialIcon from '#lib/shared/presentation/MaterialIcon.svelte';
  import { scheduleSessionExpiry } from '#lib/modules/auth/presentation/session-expiry.ts';
  import { goto } from '$app/navigation';
  import { page } from '$app/state';
  import { resolve } from '$app/paths';
  import { onMount } from 'svelte';
  import type { LayoutProps } from './$types';

  const t = useTranslation();
  const navigationId = $props.id();
  let { data, children }: LayoutProps = $props();
  let enhanced = $state(false);
  let collapsed = $state(false);
  const toggleLabel = $derived(
    $t(collapsed ? 'Expandir menú lateral' : 'Contraer menú lateral'),
  );
  onMount(() => {
    enhanced = true;
  });
  $effect(() => {
    const remaining = data.sessionRemainingMs;
    if (remaining === undefined) return;
    return scheduleSessionExpiry(remaining, () => {
      void goto(resolve('/login?session=expired'), {
        replaceState: true,
        invalidateAll: true,
      });
    });
  });
</script>

{#snippet brand()}
  <a class="brand" href={resolve('/(protected)')} aria-label="Nexo Clientes">
    <span class="brand-mark" aria-hidden="true"></span>
    <span class="brand-name">Nexo Clientes</span>
  </a>
{/snippet}

{#snippet logout()}
  <form method="POST" action="/logout">
    <Button variant="secondary">{$t('Cerrar sesión')}</Button>
  </form>
{/snippet}

{#snippet links()}
  <nav class="menu-links" aria-label={$t('Navegación principal')}>
    <a
      class="nav-link"
      href={resolve('/(protected)')}
      aria-current={page.route.id === '/(protected)' ? 'page' : undefined}
    >
      {$t('Directorio')}
    </a>
    <a
      class="nav-link"
      href={resolve('/(protected)/components')}
      aria-current={page.route.id === '/(protected)/components'
        ? 'page'
        : undefined}
    >
      {$t('Catálogo de componentes')}
    </a>
  </nav>
{/snippet}

<div class="portal" class:collapsed>
  <header class="mobile-bar">
    <NavigationDrawer {brand} {links} />
    {@render brand()}
    <noscript>{@render links()}</noscript>
    <div class="mobile-actions">
      <LanguageSwitch />
      {@render logout()}
    </div>
  </header>
  <aside class="sidebar">
    <div class="sidebar-heading">
      {@render brand()}
      <button
        type="button"
        class="menu-button"
        aria-label={toggleLabel}
        title={toggleLabel}
        aria-expanded={!collapsed}
        aria-controls={navigationId}
        disabled={!enhanced}
        onclick={() => {
          collapsed = !collapsed;
        }}
      >
        <MaterialIcon name={collapsed ? 'chevron_right' : 'chevron_left'} />
      </button>
    </div>
    <div id={navigationId} class="sidebar-body" hidden={collapsed}>
      {@render links()}
      <div class="sidebar-footer">
        <div class="account">
          <span class="avatar" aria-hidden="true">
            {data.identity.username.slice(0, 1).toUpperCase()}
          </span>
          <strong>{data.identity.username}</strong>
        </div>
        <LanguageSwitch />
        {@render logout()}
      </div>
    </div>
  </aside>

  <div class="portal-content">{@render children()}</div>
</div>

<style>
  .mobile-bar,
  .sidebar {
    background: var(--sidebar-bg);
    color: var(--nav-text);
  }
  .mobile-bar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2) var(--space-3);
    padding: var(--space-2) var(--space-4);
    border-block-end: 1px solid var(--glass-line);
  }
  .mobile-actions,
  .account {
    display: flex;
    align-items: center;
    gap: var(--space-2);
  }
  .mobile-actions {
    flex-wrap: wrap;
    margin-inline-start: auto;
  }
  .brand,
  .menu-links a {
    color: inherit;
  }
  .sidebar {
    display: none;
  }
  .menu-links,
  .sidebar-footer {
    display: grid;
    gap: var(--space-2);
  }
  .portal-content {
    --focus-on-app: var(--focus);
    min-inline-size: 0;
  }
  @media (min-width: 58rem) {
    .mobile-bar {
      display: none;
    }
    .sidebar {
      position: sticky;
      inset-block-start: 0;
      display: flex;
      flex-direction: column;
      gap: var(--space-5);
      block-size: 100dvh;
      overflow: auto;
      padding: var(--space-5) var(--space-4);
    }
    .sidebar-heading {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--space-2);
    }
    .sidebar-heading button:disabled {
      visibility: hidden;
    }
    .sidebar-body:not([hidden]) {
      display: flex;
      flex: 1;
      flex-direction: column;
      gap: var(--space-5);
    }
    .portal.collapsed {
      grid-template-columns: 4.5rem minmax(0, 1fr);
    }
    .collapsed .sidebar {
      padding-inline: var(--space-3);
    }
    .collapsed .sidebar-heading {
      flex-direction: column;
    }
    .collapsed .sidebar .brand-name {
      display: none;
    }
    .sidebar-footer {
      margin-block-start: auto;
      padding-block-start: var(--space-3);
      border-block-start: 1px solid var(--glass-line);
    }
    .sidebar-footer form :global(button) {
      inline-size: 100%;
    }
    .account {
      padding: var(--space-2);
      border-radius: var(--radius-control);
      background: var(--nav-hover);
      overflow-wrap: anywhere;
    }
    .avatar {
      display: grid;
      place-items: center;
      inline-size: 2rem;
      block-size: 2rem;
      flex: none;
      border-radius: 50%;
      background: var(--accent-gradient);
      font-weight: 700;
    }
  }
</style>

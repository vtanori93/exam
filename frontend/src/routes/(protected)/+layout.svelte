<script lang="ts">
  import NavigationDrawer from '#lib/shared/presentation/NavigationDrawer.svelte';
  import { useTranslation } from '#lib/shared/i18n/context.ts';
  import MaterialIcon, {
    type MaterialIconName,
  } from '#lib/shared/presentation/MaterialIcon.svelte';
  import { scheduleSessionExpiry } from '#lib/modules/auth/presentation/session-expiry.ts';
  import { goto } from '$app/navigation';
  import { page } from '$app/state';
  import { resolve } from '$app/paths';
  import { onMount } from 'svelte';
  import type { LayoutProps } from './$types';

  const t = useTranslation();
  const sidebarNavigationId = $props.id();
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

{#snippet navLink(
  route: '/(protected)' | '/(protected)/profile',
  label: string,
  icon: MaterialIconName,
)}
  <a
    class="nav-link"
    href={resolve(route)}
    aria-label={$t(label)}
    title={$t(label)}
    aria-current={page.route.id === route ? 'page' : undefined}
  >
    <MaterialIcon name={icon} />
    <span class="nav-label">{$t(label)}</span>
  </a>
{/snippet}

{#snippet links()}
  <nav class="menu-links" aria-label={$t('Navegación principal')}>
    {@render navLink('/(protected)', 'Directorio', 'group')}
    {@render navLink('/(protected)/profile', 'Perfil', 'person')}
  </nav>
{/snippet}

<div class="portal" class:collapsed>
  <header class="mobile-bar">
    {@render brand()}
    <NavigationDrawer {brand} {links} />
    <noscript>{@render links()}</noscript>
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
        aria-controls={sidebarNavigationId}
        disabled={!enhanced}
        onclick={() => {
          collapsed = !collapsed;
        }}
      >
        <MaterialIcon name={collapsed ? 'chevron_right' : 'chevron_left'} />
      </button>
    </div>
    <div id={sidebarNavigationId}>
      {@render links()}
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
    position: sticky;
    inset-block-start: 0;
    z-index: calc(var(--layer-menu) + 1);
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-2) var(--space-3);
    padding: var(--space-5);
    border-block-end: 1px solid var(--glass-line);
  }
  @media (max-width: 57.99rem) {
    :global(html:has(.mobile-bar)) {
      scroll-padding-block-start: calc(var(--control) + 2 * var(--space-5));
    }
  }
  .brand,
  .menu-links a {
    color: inherit;
  }
  .sidebar {
    display: none;
  }
  .menu-links {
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
      padding: var(--space-5);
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
    .portal.collapsed {
      grid-template-columns:
        calc(var(--control) + 2 * var(--space-5))
        minmax(0, 1fr);
    }
    .collapsed .sidebar-heading {
      flex-direction: column;
    }
    .collapsed .sidebar .brand-name,
    .collapsed .sidebar .nav-label {
      display: none;
    }
    .collapsed .sidebar .nav-link {
      justify-content: center;
      padding-inline: 0;
    }
  }
</style>

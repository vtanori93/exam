<script lang="ts">
  import MaterialIcon from './MaterialIcon.svelte';
  import { afterNavigate } from '$app/navigation';
  import type { Snippet } from 'svelte';
  import { useTranslation } from '#lib/shared/i18n/context.ts';

  const t = useTranslation();
  let { brand, links }: { brand: Snippet; links: Snippet } = $props();
  const id = $props.id();
  let drawer: HTMLDialogElement;
  let menuOpen = $state(false);

  function openMenu() {
    drawer.showModal();
    menuOpen = true;
  }

  function closeMenu() {
    if (drawer?.open) drawer.close();
    menuOpen = false;
  }

  afterNavigate(closeMenu);
</script>

<svelte:window
  onresize={() => {
    if (menuOpen && window.matchMedia('(min-width: 58rem)').matches)
      closeMenu();
  }}
/>

<button
  type="button"
  class="menu-button"
  aria-label={$t('Abrir navegación')}
  aria-expanded={menuOpen}
  aria-controls={id}
  onclick={openMenu}
>
  <MaterialIcon name="menu" />
</button>
<dialog
  {id}
  class="drawer"
  aria-label={$t('Navegación principal')}
  bind:this={drawer}
  onclose={() => {
    menuOpen = false;
  }}
>
  <div class="drawer-heading">
    {@render brand()}
    <button
      class="menu-button"
      type="button"
      aria-label={$t('Cerrar navegación')}
      onclick={closeMenu}
    >
      <MaterialIcon name="close" />
    </button>
  </div>
  {@render links()}
</dialog>

<style>
  .menu-button {
    display: grid;
    place-items: center;
    inline-size: var(--control);
    block-size: var(--control);
    border: 1px solid var(--glass-line);
    border-radius: var(--radius-control);
    background: var(--nav-hover);
    color: inherit;
    cursor: pointer;
    --press-background: var(--nav-hover);
    --symbol-size: 1.25rem;
  }
  .drawer {
    background: var(--sidebar-bg);
    color: var(--nav-text);
    inset: 0 auto 0 0;
    margin: 0;
    inline-size: min(calc(100% - 1.5rem), var(--portal-nav-width));
    block-size: 100%;
    max-block-size: 100%;
    border: 0;
    padding: var(--space-4);
    overflow: auto;
  }
  .drawer::backdrop {
    background: var(--scrim);
    backdrop-filter: blur(6px);
  }
  .drawer-heading {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    justify-content: space-between;
    margin-block-end: var(--space-4);
  }
</style>

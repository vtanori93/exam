<script lang="ts">
  import { asset } from '$app/paths';
  import { useTranslation } from '#lib/shared/i18n/context.ts';

  const t = useTranslation();
  let { active }: { active: boolean } = $props();
</script>

{#if active}
  <div
    class="activity"
    role="progressbar"
    aria-label={$t('Actividad del portal')}
  >
    <div class="activity-content">
      <img class="activity-mark" src={asset('app-icon.png')} alt="" />
      <p>{$t('Procesando…')}</p>
    </div>
  </div>
{/if}

<style>
  .activity {
    position: fixed;
    inset: 0;
    z-index: var(--layer-activity);
    display: grid;
    place-items: center;
    padding: var(--space-4);
    background: var(--surface);
    color: var(--ink);
    text-align: center;
  }
  .activity-content {
    display: grid;
    justify-items: center;
    font-size: 1.125rem;
    font-weight: 700;
  }
  .activity-mark {
    display: block;
    inline-size: clamp(5rem, 20vmin, 8rem);
    max-inline-size: 100%;
    block-size: auto;
    animation: activity-color 1.8s ease-in-out infinite alternate;
  }
  @keyframes activity-color {
    from {
      filter: saturate(1.3);
    }
    to {
      filter: hue-rotate(55deg) saturate(1.6) brightness(1.2);
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .activity-mark {
      animation: none;
    }
  }
</style>

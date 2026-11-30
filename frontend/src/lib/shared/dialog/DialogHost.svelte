<script lang="ts">
  import { useTranslation } from '#lib/shared/i18n/context.ts';
  import type { ResolvedPathname } from '$app/types';
  import { tick } from 'svelte';
  import { useDialogs, type DialogRequest } from './controller';
  import { reportBrowser } from '../presentation/browser-telemetry';
  import Button from '../presentation/Button.svelte';

  const t = useTranslation();

  const dialogs = useDialogs();
  const id = $props.id();
  let {
    fallback,
  }: { fallback?: { request: DialogRequest; href: ResolvedPathname } } =
    $props();
  const request = $derived(fallback?.request ?? $dialogs);
  const icons = {
    question: '?',
    confirmation: '✓',
    error: '!',
    success: '✓',
    info: 'i',
  };
  const labels = new Map([
    ['name', 'Nombre'],
    ['email', 'Correo electrónico'],
    ['username', 'Usuario'],
    ['password', 'Contraseña'],
    ['status', 'Estado'],
  ]);
  const attributes = $derived({
    'data-kind': request?.kind,
    role: request?.kind === 'error' ? 'alertdialog' : 'dialog',
    'aria-modal': 'true',
    'aria-labelledby': id + '-title',
    'aria-describedby': id + '-message',
  } as const);
  let modal = $state<HTMLDialogElement>();
  let initial: HTMLButtonElement | undefined = $state();
  let opener: HTMLElement | undefined;

  function finish(result: 'accepted' | 'dismissed') {
    reportBrowser(
      result === 'accepted' ? 'dialog_accepted' : 'dialog_cancelled',
    );
    dialogs.finish(result);
  }

  $effect(() => {
    if (!modal) return;
    if ($dialogs) {
      reportBrowser(`dialog_${$dialogs.kind}`);
      if (!modal.open) {
        opener =
          document.activeElement instanceof HTMLElement
            ? document.activeElement
            : undefined;
        modal.showModal();
      }
      void tick().then(() => initial?.focus());
    } else if (modal.open) {
      modal.close();
      if (opener?.isConnected) opener.focus();
      opener = undefined;
    }
  });
</script>

{#snippet contents()}
  {#if request}
    {@const accept =
      request.kind === 'error'
        ? request.recovery
        : 'accept' in request
          ? request.accept
          : undefined}
    <header>
      <span aria-hidden="true">{icons[request.kind]}</span>
      <h2 id={id + '-title'}>{$t(request.title)}</h2>
    </header>
    <div id={id + '-message'} class="dialog-copy">
      <p>{$t(request.message)}</p>
      {#if request.details?.length}
        <ul>
          {#each request.details as detail (detail)}
            {@const label = labels.get(detail.field)}
            <li>
              {#if label}<strong>{$t(label)}</strong>{/if}
              <span>
                {detail.literal ? detail.message : $t(detail.message)}
              </span>
            </li>
          {/each}
        </ul>
      {/if}
    </div>
    <footer>
      {#if fallback}
        <a class="control-button" href={fallback.href}>
          {$t(accept ?? 'Cerrar')}
        </a>
      {:else}
        <button
          class="control-button secondary"
          bind:this={initial}
          onclick={() => finish('dismissed')}
        >
          {request.kind === 'question'
            ? $t(request.cancel)
            : request.kind === 'confirmation'
              ? $t('Cancelar')
              : $t('Cerrar')}
        </button>
        {#if accept}
          <Button
            class={request.kind === 'confirmation' && request.destructive
              ? 'destructive'
              : ''}
            onclick={() => finish('accepted')}
          >
            {$t(accept)}
          </Button>
        {/if}
      {/if}
    </footer>
  {/if}
{/snippet}

{#if fallback}
  <div class="fallback-backdrop" aria-hidden="true"></div>
  <dialog open class="native-fallback" {...attributes}>
    {@render contents()}
  </dialog>
{:else}
  <dialog
    bind:this={modal}
    {...attributes}
    oncancel={(event) => {
      event.preventDefault();
      finish('dismissed');
    }}
  >
    {@render contents()}
  </dialog>
{/if}

<style>
  dialog {
    --dialog-accent: var(--accent-hover);
    --dialog-soft: var(--accent-soft);
    inline-size: min(32rem, calc(100% - 2 * var(--space-5)));
    max-block-size: calc(100% - 2 * var(--space-5));
    max-block-size: calc(
      100dvh - 2 * var(--space-5) - env(safe-area-inset-bottom)
    );
    border: 1px solid var(--line);
    border-radius: var(--radius-panel);
    padding: var(--space-5);
    color: var(--ink);
    background: var(--surface);
    overflow: auto;
    overscroll-behavior: contain;
  }
  dialog[open] {
    display: grid;
    gap: var(--space-4);
  }
  dialog[data-kind='error'] {
    --dialog-accent: var(--error);
    --dialog-soft: var(--error-soft);
  }
  dialog[data-kind='success'] {
    --dialog-accent: var(--success);
    --dialog-soft: var(--success-soft);
  }
  dialog::backdrop {
    background: var(--scrim);
    backdrop-filter: blur(6px);
  }
  header {
    display: flex;
    align-items: center;
    gap: var(--space-3);
  }
  header span {
    display: grid;
    place-items: center;
    inline-size: var(--control);
    block-size: var(--control);
    flex: none;
    border-radius: 50%;
    background: var(--dialog-soft);
    color: var(--dialog-accent);
    font-weight: 700;
    font-size: 1.35rem;
  }
  header h2 {
    color: var(--dialog-accent);
    font-size: 1.4rem;
    line-height: 1.2;
  }
  .dialog-copy {
    display: grid;
    gap: var(--space-3);
    overflow-wrap: anywhere;
  }
  ul {
    display: grid;
    gap: var(--space-2);
    margin: 0;
    padding: var(--space-3) var(--space-5);
    border-radius: var(--radius-control);
    background: var(--dialog-soft);
  }
  li strong {
    display: block;
    color: var(--dialog-accent);
  }
  .fallback-backdrop {
    position: fixed;
    inset: 0;
    z-index: calc(var(--layer-activity) + 1);
    background: var(--scrim);
  }
  .native-fallback {
    position: fixed;
    inset: 0;
    z-index: calc(var(--layer-activity) + 2);
    block-size: fit-content;
    margin: auto;
  }
  footer {
    display: flex;
    flex-wrap: wrap;
    justify-content: flex-end;
    gap: var(--space-2);
  }
  footer :global(.destructive) {
    --press-background: color-mix(in srgb, var(--error), black 15%);
    background: var(--error);
  }
  footer :global(.destructive:hover:not(:disabled, :active, [data-pressed])) {
    background: color-mix(in srgb, var(--error), black 15%);
  }
  @media (max-width: 30rem) {
    footer {
      display: grid;
    }
  }
</style>

<script lang="ts">
  import { useTranslation } from '#lib/shared/i18n/context.ts';
  import { tick } from 'svelte';
  import { useDialogs } from './controller';
  import { reportBrowser } from '../presentation/browser-telemetry';
  import Button from '../presentation/Button.svelte';

  const t = useTranslation();

  const dialogs = useDialogs();
  const id = $props.id();
  let modal: HTMLDialogElement;
  let initial: HTMLButtonElement | undefined = $state();
  let opener: HTMLElement | undefined;

  function finish(result: 'accepted' | 'dismissed') {
    reportBrowser(
      result === 'accepted' ? 'dialog_accepted' : 'dialog_cancelled',
    );
    dialogs.finish(result);
  }

  $effect(() => {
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

<dialog
  bind:this={modal}
  role={$dialogs?.kind === 'error' ? 'alertdialog' : 'dialog'}
  aria-modal="true"
  aria-labelledby={id + '-title'}
  aria-describedby={id + '-message'}
  oncancel={(event) => {
    event.preventDefault();
    finish('dismissed');
  }}
>
  {#if $dialogs}
    {@const request = $dialogs}
    <header>
      <span class:error={request.kind === 'error'} aria-hidden="true">
        {request.kind === 'confirmation'
          ? '✓'
          : request.kind === 'question'
            ? '?'
            : '!'}
      </span>
      <h2 id={id + '-title'}>{$t(request.title)}</h2>
    </header>
    <p id={id + '-message'}>{$t(request.message)}</p>
    <footer>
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
      {#if request.kind !== 'error' || request.recovery}
        <Button
          class={request.kind === 'confirmation' && request.destructive
            ? 'destructive'
            : ''}
          onclick={() => finish('accepted')}
        >
          {$t(
            request.kind === 'error'
              ? (request.recovery ?? '')
              : request.accept,
          )}
        </Button>
      {/if}
    </footer>
  {/if}
</dialog>

<style>
  dialog {
    inline-size: min(32rem, calc(100% - 2rem));
    max-block-size: calc(100% - 2rem);
    max-block-size: calc(100dvh - 2rem - env(safe-area-inset-bottom));
    border: 1px solid var(--line);
    border-radius: var(--radius-panel);
    padding: clamp(1rem, 4vw, 1.75rem);
    color: var(--ink);
    background: var(--surface);
    box-shadow: var(--shadow-menu);
    overflow: auto;
    overscroll-behavior: contain;
  }
  dialog[open] {
    display: grid;
    gap: var(--space-4);
  }
  dialog[role='alertdialog'] {
    border-block-start: 4px solid var(--error);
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
    background: var(--accent-soft);
    color: var(--accent);
    font-weight: 700;
  }
  header span.error {
    color: var(--error);
    background: var(--error-soft);
  }
  p {
    overflow-wrap: anywhere;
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

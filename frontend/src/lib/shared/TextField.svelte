<script lang="ts">
  import { useTranslation } from '#lib/shared/i18n/context.ts';
  import MaterialIcon from './presentation/MaterialIcon.svelte';
  import type { HTMLInputAttributes } from 'svelte/elements';
  import { onMount } from 'svelte';

  const t = useTranslation();

  let {
    name,
    label,
    placeholder,
    icon,
    required = true,
    focusOnMount = false,
    oninput,
    value = $bindable(''),
    type = 'text',
    maxlength,
    pattern,
    autocomplete,
    problem,
  }: {
    name: string;
    label: string;
    placeholder: string;
    icon: 'person' | 'lock' | 'mail' | 'search';
    required?: boolean;
    focusOnMount?: boolean;
    oninput?: HTMLInputAttributes['oninput'];
    value?: string | undefined;
    type?: string;
    maxlength: number;
    pattern?: string;
    autocomplete?: 'username' | 'current-password';
    problem?: string | undefined;
  } = $props();
  let input: HTMLInputElement;
  let interactive = $state(false);
  let revealed = $state(false);
  onMount(() => {
    interactive = true;
    if (
      focusOnMount &&
      window.matchMedia('(min-width: 640px) and (pointer: fine)').matches
    )
      input.focus({ preventScroll: true });
  });
</script>

<label for={name}>
  {label}{#if required}<span class="required" aria-hidden="true"></span>{/if}
</label>
<div class="control" class:password={type === 'password' && interactive}>
  <input
    bind:this={input}
    id={name}
    {name}
    {placeholder}
    type={type === 'password' && revealed ? 'text' : type}
    bind:value
    {maxlength}
    {pattern}
    {autocomplete}
    {required}
    {oninput}
    aria-invalid={problem ? 'true' : undefined}
    aria-describedby={problem ? name + '-problem' : undefined}
  />
  <span class="leading"><MaterialIcon name={icon} /></span>
  {#if type === 'password'}
    <button
      type="button"
      hidden={!interactive}
      aria-controls={name}
      aria-label={revealed
        ? $t('Ocultar contraseña')
        : $t('Mostrar contraseña')}
      onclick={() => {
        revealed = !revealed;
      }}
    >
      <MaterialIcon name={revealed ? 'visibility_off' : 'visibility'} />
    </button>
  {/if}
</div>
{#if problem}<small class="sr-only" id={name + '-problem'}>
    {$t(problem)}
  </small>{/if}

<style>
  label {
    color: var(--ink-soft);
    line-height: 1.25;
  }
  .required::before {
    content: ' *';
    color: var(--error);
  }
  .control {
    position: relative;
  }
  .control input {
    padding-inline-start: 44px;
    font-size: 1rem;
  }
  .control input:autofill {
    animation: form-autofill 1ms;
  }
  @keyframes form-autofill {
    from {
      opacity: 1;
    }
    to {
      opacity: 1;
    }
  }
  .leading {
    position: absolute;
    inset-block-start: 50%;
    inset-inline-start: 14px;
    inline-size: 1.125rem;
    block-size: 1.125rem;
    transform: translateY(-50%);
    border-radius: calc(var(--radius-control) - var(--space-1));
    display: grid;
    place-content: center;
    pointer-events: none;
    color: var(--muted);
  }
  .control:focus-within .leading {
    color: var(--accent-hover);
  }
  input[aria-invalid='true'] + .leading {
    color: var(--error);
  }
  .password {
    --password-toggle-width: 2.75rem;
  }
  .password input {
    padding-inline-end: calc(var(--password-toggle-width) + var(--space-3));
  }
  .password button {
    position: absolute;
    display: grid;
    place-items: center;
    inline-size: var(--password-toggle-width);
    inset-block: 5px;
    inset-inline-end: var(--space-1);
    background: transparent;
    border: 0;
    border-radius: var(--radius-control);
    padding: 0;
    color: var(--accent-hover);
    cursor: pointer;
  }
  .password button:hover:not(:active, [data-pressed]) {
    background: var(--accent-soft);
  }
  .password button:focus-visible {
    outline-offset: -3px;
  }
</style>

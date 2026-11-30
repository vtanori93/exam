<script lang="ts">
  import MaterialIcon from './MaterialIcon.svelte';
  import { onMount, type Snippet } from 'svelte';
  let {
    label,
    placeholder,
    value,
    options,
    onSelect,
    disabled = false,
    variant = 'default',
    tone = 'light',
    hideLabel = false,
    leading,
  }: {
    label: string;
    placeholder?: string;
    value: string;
    options: {
      value: string;
      text: string;
      shortText?: string;
      lang?: string;
    }[];
    onSelect: (value: string) => void;
    disabled?: boolean;
    variant?: 'default' | 'compact';
    tone?: 'light' | 'dark';
    hideLabel?: boolean;
    leading?: Snippet<[string]>;
  } = $props();
  const id = $props.id();
  const fallback = $derived(placeholder ?? label);
  let enhanced = $state(false);
  let open = $state(false);
  let cursor = $state(0);
  let above = $state(false);
  let available = $state(224);
  let trigger: HTMLButtonElement;
  let list = $state<HTMLUListElement>();
  let container: HTMLDivElement;
  const selected = $derived(options.find((item) => item.value === value));
  const hasSelection = $derived(Boolean(value && selected));

  onMount(() => {
    enhanced = true;
    function outside(event: PointerEvent) {
      if (event.target instanceof Node && !container.contains(event.target))
        open = false;
    }
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  });

  $effect(() => {
    if (disabled) {
      open = false;
      return;
    }
    if (!open || !list) return;
    const option = list.children.item(cursor);
    if (!(option instanceof HTMLElement)) return;
    const offset = option.offsetTop;
    const bottom = offset + option.offsetHeight;
    if (offset < list.scrollTop) list.scrollTop = offset;
    else if (bottom > list.scrollTop + list.clientHeight)
      list.scrollTop = bottom - list.clientHeight;
  });

  function show() {
    const bounds = trigger.getBoundingClientRect();
    const viewport = window.visualViewport;
    const top = viewport?.offsetTop ?? 0;
    const bottom = top + (viewport?.height ?? window.innerHeight);
    const below = bottom - bounds.bottom;
    const before = bounds.top - top;
    above = below < 200 && before > below;
    available = Math.max(44, Math.min(224, (above ? before : below) - 8));
    cursor = Math.max(
      0,
      options.findIndex((item) => item.value === value),
    );
    open = true;
  }

  function select(index: number) {
    const option = options[index];
    if (disabled || !option) return;
    onSelect(option.value);
    open = false;
    trigger.focus();
  }

  function handleKey(event: KeyboardEvent) {
    if (event.key === 'Tab') {
      open = false;
      return;
    }
    if (
      !['ArrowDown', 'ArrowUp', 'Home', 'End', 'Enter', ' ', 'Escape'].includes(
        event.key,
      )
    )
      return;
    if (event.key === 'Escape' && !open) return;
    event.preventDefault();
    if (event.key === 'Escape') open = false;
    else if (!open) show();
    else if (event.key === 'Enter' || event.key === ' ') select(cursor);
    else if (event.key === 'Home' || event.key === 'End')
      cursor = event.key === 'Home' ? 0 : options.length - 1;
    else
      cursor =
        (cursor + (event.key === 'ArrowDown' ? 1 : -1) + options.length) %
        options.length;
  }
</script>

<div
  class="field select-field"
  class:compact={variant === 'compact'}
  class:dark={tone === 'dark'}
  bind:this={container}
>
  <label
    class:sr-only={hideLabel}
    for={id + (enhanced ? '-trigger' : '-native')}
    id={id + '-label'}
  >
    {label}
  </label>
  <button
    id={id + '-trigger'}
    type="button"
    {disabled}
    hidden={!enhanced}
    class="select-trigger"
    bind:this={trigger}
    role="combobox"
    aria-labelledby={id + '-label'}
    aria-describedby={id + '-value'}
    aria-expanded={open}
    aria-controls={id + '-list'}
    aria-activedescendant={open ? id + '-option-' + cursor : undefined}
    onclick={() => {
      trigger.focus({ preventScroll: true });
      if (open) open = false;
      else show();
    }}
    onkeydown={handleKey}
  >
    {#if selected}{@render leading?.(selected.value)}{/if}
    <span
      id={id + '-value'}
      class="selected-value"
      class:placeholder={!hasSelection}
      lang={selected?.lang}
    >
      {hasSelection ? selected?.text : fallback}
    </span>
    <span class="short-value" aria-hidden="true">{selected?.shortText}</span>
    <span class="chevron"><MaterialIcon name="keyboard_arrow_down" /></span>
  </button>
  <ul
    id={id + '-list'}
    bind:this={list}
    role="listbox"
    aria-labelledby={id + '-label'}
    hidden={!open}
    class:above
    style:--option-space={available + 'px'}
  >
    {#each options as item, index (item.value)}
      <li
        id={id + '-option-' + index}
        role="option"
        aria-selected={value === item.value}
        class:pointed={cursor === index}
        onpointermove={() => {
          cursor = index;
        }}
        onclick={() => select(index)}
        onkeydown={handleKey}
      >
        {@render leading?.(item.value)}
        <span lang={item.lang}>{item.text}</span>
        {#if value === item.value}<span
            class="selection-mark"
            aria-hidden="true"
          >
            ✓
          </span>{/if}
      </li>
    {/each}
  </ul>
  <select
    id={id + '-native'}
    class="native-select"
    {disabled}
    hidden={enhanced}
    onchange={(event) => onSelect(event.currentTarget.value)}
  >
    {#if !selected && !options.some((item) => item.value === '')}
      <option value="" selected disabled>{fallback}</option>
    {/if}
    {#each options as item (item.value)}
      {@const attributes = {
        value: item.value,
        selected: item.value === value,
      }}
      <option {...attributes}>
        {item.value ? item.text : fallback}
      </option>{/each}
  </select>
</div>

<style>
  .select-field {
    position: relative;
  }
  .compact {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
  }
  .compact :is(.select-trigger, .native-select) {
    inline-size: auto;
    min-inline-size: 5rem;
    min-block-size: 2.5rem;
  }
  .compact ul {
    inset-inline-start: auto;
    min-inline-size: 7rem;
  }
  .dark :is(.select-trigger, .native-select) {
    color: var(--nav-text);
    background: rgb(8 20 56 / 70%);
    border-color: var(--glass-line);
  }
  .dark :is(.select-trigger, .native-select):hover {
    border-color: var(--focus-on-app);
  }
  .dark ul {
    min-inline-size: 100%;
    color: var(--ink);
  }
  .dark :is(.select-trigger, .native-select) {
    inline-size: min(252px, 48vw);
    min-block-size: var(--control);
    font-size: var(--text-small);
  }
  .dark .selected-value {
    flex: 1;
  }
  .dark .chevron {
    margin-inline-start: auto;
  }
  .dark li {
    justify-content: start;
    gap: var(--space-2);
  }
  .dark .selection-mark {
    margin-inline-start: auto;
  }
  .short-value {
    display: none;
  }
  @media (max-width: 520px) {
    .dark .select-trigger {
      inline-size: 6rem;
      min-inline-size: 0;
      padding-inline: var(--space-2);
    }
    .dark .selected-value {
      position: absolute;
      inline-size: 1px;
      block-size: 1px;
      overflow: hidden;
      clip-path: inset(50%);
    }
    .dark .short-value {
      display: block;
    }
    .dark ul {
      min-inline-size: 12rem;
    }
  }
  .dark option {
    color: var(--ink);
  }
  .select-trigger {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: var(--space-2);
    cursor: pointer;
    text-align: left;
  }
  .select-trigger[hidden],
  .native-select[hidden] {
    display: none;
  }
  .placeholder {
    color: var(--muted);
  }
  .chevron {
    display: flex;
    flex: none;
    transition: transform var(--motion-fast);
  }
  .select-trigger[aria-expanded='true'] .chevron {
    transform: rotate(180deg);
  }
  ul {
    position: absolute;
    z-index: var(--layer-menu);
    inset: calc(100% + var(--space-1)) 0 auto;
    list-style: none;
    padding: var(--space-1);
    margin: 0;
    background: var(--surface);
    border: 1px solid var(--line);
    border-radius: var(--radius-panel);
    max-block-size: var(--option-space, min(40dvh, 14rem));
    overflow: auto;
  }
  ul.above {
    inset: auto 0 calc(100% + var(--space-1));
  }
  li {
    display: flex;
    align-items: center;
    justify-content: space-between;
    min-height: var(--control);
    padding-inline: var(--space-3);
    font-weight: 400;
    cursor: pointer;
    border-radius: var(--radius-control);
  }
  li[aria-selected='true'] {
    color: var(--accent);
    background: var(--accent-soft);
  }
  li[aria-selected='true'].pointed {
    background: var(--accent-selected);
    color: var(--accent-hover);
  }
  .pointed {
    background: var(--canvas);
  }
</style>

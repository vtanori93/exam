<script lang="ts">
  import type { HTMLButtonAttributes } from 'svelte/elements';
  let {
    children,
    variant = 'primary',
    pending = false,
    disabled,
    class: className = '',
    ...attributes
  }: HTMLButtonAttributes & {
    variant?: 'primary' | 'secondary';
    pending?: boolean;
  } = $props();
</script>

<button
  {...attributes}
  class={['control-button', variant, className]}
  disabled={disabled || pending}
  aria-busy={pending || undefined}
>
  {@render children?.()}
</button>

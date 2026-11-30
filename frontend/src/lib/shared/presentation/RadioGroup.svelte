<script lang="ts" generics="Value extends string">
  let {
    name,
    label,
    value,
    options,
    onSelect,
  }: {
    name: string;
    label: string;
    value: Value;
    options: { value: Value; text: string }[];
    onSelect: (value: Value) => void;
  } = $props();
</script>

<fieldset>
  <legend>{label}</legend>
  {#each options as item (item.value)}
    <label>
      <input
        type="radio"
        {name}
        value={item.value}
        checked={value === item.value}
        onchange={() => onSelect(item.value)}
      />
      <span>{item.text}</span>
    </label>
  {/each}
</fieldset>

<style>
  fieldset {
    margin: 0;
    border: 0;
    padding: 0;
    min-width: 0;
    display: grid;
    gap: var(--space-2);
  }
  legend {
    margin-bottom: var(--space-2);
  }
  label {
    display: flex;
    align-items: center;
    gap: var(--space-3);
    font-weight: 400;
    padding-inline: var(--space-3);
    min-height: var(--control);
    border: 1px solid var(--control-line);
    border-radius: var(--radius-control);
    cursor: pointer;
  }
  input {
    appearance: none;
    margin: 0;
    inline-size: 1.125rem;
    block-size: 1.125rem;
    border: 2px solid var(--control-line);
    border-radius: 50%;
  }
  label:has(input:checked) {
    color: var(--accent);
    border-color: var(--accent);
    background: var(--accent-soft);
  }
  label:hover {
    border-color: var(--accent);
  }
  label:has(input:focus-visible) {
    outline: 2px solid var(--focus);
    outline-offset: -2px;
  }
  input:focus-visible {
    outline: none;
  }
  input:checked {
    border-color: var(--accent);
    background: radial-gradient(var(--accent) 45%, transparent 48%);
  }
</style>

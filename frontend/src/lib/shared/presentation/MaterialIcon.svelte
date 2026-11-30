<script module lang="ts">
  const glyphs = {
    chevron_left: '\ue5cb',
    chevron_right: '\ue5cc',
    close: '\ue5cd',
    first_page: '\ue5dc',
    grid_view: '\ue9b0',
    group: '\uea21',
    keyboard_arrow_down: '\ue313',
    last_page: '\ue5dd',
    lock: '\ue899',
    mail: '\ue159',
    menu: '\ue5d2',
    person: '\uf0d3',
    search: '\uef7a',
    visibility: '\ue8f4',
    visibility_off: '\ue8f5',
  } as const;

  export type MaterialIconName = keyof typeof glyphs;
</script>

<script lang="ts">
  let { name }: { name: MaterialIconName } = $props();
</script>

<span aria-hidden="true" class={['material-icon', name]}>{glyphs[name]}</span>

<style>
  @font-face {
    font-family: 'Material Symbols Outlined';
    src: url('./fonts/MaterialSymbolsOutlined.woff2') format('woff2');
    font-style: normal;
    font-weight: 400;
    font-display: block;
  }
  .material-icon {
    display: inline-block;
    inline-size: 1em;
    block-size: 1em;
    flex: none;
    overflow: hidden;
    font-family: 'Material Symbols Outlined';
    font-weight: 400;
    font-style: normal;
    font-size: var(--symbol-size, 1.125rem);
    line-height: 1;
    letter-spacing: normal;
  }
</style>

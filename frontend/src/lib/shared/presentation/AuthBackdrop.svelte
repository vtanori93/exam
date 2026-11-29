<script lang="ts">
  const gradient = $props.id();
  const offsets = [0, 18, 36, 54, 72, 90];
</script>

<svg
  viewBox="0 0 1440 900"
  preserveAspectRatio="xMidYMid slice"
  aria-hidden="true"
  focusable="false"
>
  <defs>
    <linearGradient id={gradient}>
      <stop offset="0" stop-color="currentColor" stop-opacity="0" />
      <stop offset=".45" stop-color="currentColor" stop-opacity=".35" />
      <stop offset="1" stop-color="currentColor" stop-opacity="0" />
    </linearGradient>
  </defs>
  {#each offsets as offset (offset)}
    <path
      d={`M-80 ${640 + offset} C260 ${470 + offset},560 ${860 + offset},930 ${600 + offset} S1380 ${380 + offset},1560 ${520 + offset}`}
      fill="none"
      stroke={`url(#${gradient})`}
      stroke-width="1.5"
    />
  {/each}
</svg>

<style>
  svg {
    position: absolute;
    inset: 0;
    inline-size: 100%;
    block-size: 100%;
    color: var(--focus-on-app);
    pointer-events: none;
  }
</style>

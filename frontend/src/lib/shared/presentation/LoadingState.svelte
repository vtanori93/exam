<script lang="ts">
  let { message }: { message: string } = $props();
</script>

<div role="status" aria-label={message} class="stack">
  <span class="skeleton" aria-hidden="true"></span>
</div>

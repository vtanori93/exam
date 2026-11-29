<script lang="ts">
  let { message }: { message: string } = $props();
</script>

<div role="status" class="stack">
  <p>{message}</p>
  <span class="skeleton" aria-hidden="true"></span>
</div>

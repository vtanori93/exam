<script lang="ts">
  import { useTranslation } from '#lib/shared/i18n/context.ts';
  import type { Status } from '../domain/customer';
  import { formatStatus } from './format';

  const t = useTranslation();
  let { status }: { status: Status } = $props();
</script>

<span
  class="badge"
  class:active={status === 'ACTIVE'}
  class:blocked={status === 'BLOCKED'}
>
  {$t(formatStatus(status))}
</span>

<style>
  .badge {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    padding: 0.25rem 0.6rem;
    border-radius: 1rem;
    background: var(--warning-soft);
    color: var(--warning);
    font-size: 0.8rem;
    font-weight: 700;
  }
  .badge::before {
    content: '';
    background: currentColor;
    width: 0.4rem;
    height: 0.4rem;
    border-radius: 50%;
  }
  .active {
    background: var(--success-soft);
    color: var(--success);
  }
  .blocked {
    background: var(--error-soft);
    color: var(--error);
  }
</style>

<script lang="ts">
  import PageHeading from '#lib/shared/presentation/PageHeading.svelte';
  import { useTranslation } from '#lib/shared/i18n/context.ts';
  import Button from '#lib/shared/presentation/Button.svelte';
  import SelectField from '#lib/shared/presentation/SelectField.svelte';
  import LoadingState from '#lib/shared/presentation/LoadingState.svelte';
  import Paginator from '#lib/shared/presentation/Paginator.svelte';
  import { onMount, untrack } from 'svelte';
  import { watchCustomerChanges } from '#lib/modules/customers/infrastructure/events.ts';
  import { resolve } from '$app/paths';
  import { enhance } from '$app/forms';
  import { goto } from '$app/navigation';
  import type { PageProps } from './$types';
  import CustomerTable from '#lib/modules/customers/presentation/CustomerTable.svelte';
  import { listCustomers } from '#lib/modules/customers/application/queries.ts';
  import { customerApi } from '#lib/modules/customers/infrastructure/http.ts';
  import { useDialogs } from '#lib/shared/dialog/controller.ts';
  import { errorDialog } from '#lib/shared/dialog/errors.ts';
  import {
    isStatus,
    pageSizes,
  } from '#lib/modules/customers/domain/customer.ts';
  import type {
    CustomerPage,
    PageSize,
  } from '#lib/modules/customers/domain/customer.ts';
  import FormMessage from '#lib/shared/FormMessage.svelte';
  import TextField from '#lib/shared/TextField.svelte';
  import { submission } from '#lib/shared/submission.ts';
  import { reportTask } from '#lib/shared/presentation/browser-telemetry.ts';
  import { RequestProblem, retryMessage } from '#lib/shared/problem.ts';

  const t = useTranslation();
  const title = $derived($t('Clientes | Panel de clientes'));

  let { data, form }: PageProps = $props();
  let query = $state('');
  let filter = $state('');
  const emptyMessage = $derived(
    filter || query.trim()
      ? $t('No se encontraron coincidencias.')
      : $t('Aún no hay clientes registrados.'),
  );
  let pageNumber = $state(1);
  let pageSize: PageSize = $state(25);
  let listPending = $state(false);
  let pagerResult = $state<{
    page: number;
    size: PageSize;
    value: CustomerPage;
    status: number;
  } | null>(null);
  const pager = $derived(
    pagerResult ?? { ...data.customers, page: 1, size: 25 as const },
  );
  const dialogs = useDialogs();
  let pending = $state(false);
  let listing = $state<Promise<{ value: CustomerPage; status: number }> | null>(
    null,
  );
  const submit = submission({
    operation: 'create-customer',
    retryUntil: () => form?.retryUntil,
    setPending: (value) => {
      pending = value;
    },
    reset: true,
  });
  const filters = $derived([
    { value: '', text: $t('Todos') },
    { value: 'ACTIVE', text: $t('Activos') },
    { value: 'PENDING', text: $t('Pendientes') },
    { value: 'BLOCKED', text: $t('Bloqueados') },
  ]);

  let listRetryUntil = 0;
  let requestVersion = 0;
  let inFlight: AbortController | undefined;
  let searchTimer: number | undefined;

  async function showListError(failure: unknown) {
    if (failure instanceof RequestProblem && failure.status === 401) {
      await goto(resolve('/login?session=expired'), { replaceState: true });
      return;
    }
    if (failure instanceof RequestProblem && failure.problem.retryUntil) {
      listRetryUntil = Math.max(listRetryUntil, failure.problem.retryUntil);
    }
    const decision = await dialogs.open(
      errorDialog('customer-list', failure, true),
    );
    if (decision === 'accepted') loadList();
  }

  function loadList(background = false) {
    if (listRetryUntil > Date.now()) {
      if (!background)
        void showListError(
          new RequestProblem(429, {
            message: retryMessage(listRetryUntil),
            errors: [],
            retryUntil: listRetryUntil,
          }),
        );
      return;
    }
    if (background && inFlight) return;
    inFlight?.abort();
    const controller = new AbortController();
    inFlight = controller;
    const version = ++requestVersion;
    const started = window.performance.now();
    const page = pageNumber;
    const size = pageSize;
    if (!background) listPending = true;
    const result = listCustomers(
      customerApi(fetch, undefined, controller.signal),
      {
        status: isStatus(filter) ? filter : undefined,
        search: query.trim(),
        page,
        pageSize: size,
      },
    )
      .then(
        (value) => {
          if (!background && version === requestVersion)
            reportTask('customer-list', true, started);
          return { value, status: 0 };
        },
        (failure: unknown) => {
          if (
            version === requestVersion &&
            failure instanceof RequestProblem &&
            failure.problem.retryUntil
          ) {
            listRetryUntil = Math.max(
              listRetryUntil,
              failure.problem.retryUntil,
            );
          }
          if (!background && version === requestVersion)
            reportTask('customer-list', false, started);
          if (
            version === requestVersion &&
            (!background ||
              (failure instanceof RequestProblem && failure.status === 401))
          )
            void showListError(failure);
          return {
            value: { items: [], total: 0 },
            status: failure instanceof RequestProblem ? failure.status : 503,
          };
        },
      )
      .then((response) => {
        if (version === requestVersion && (!background || !response.status))
          pagerResult = { ...response, page, size };
        return response;
      })
      .finally(() => {
        if (inFlight === controller) {
          inFlight = undefined;
          listPending = false;
        }
      });
    if (!background) listing = result;
    else
      void result.then((value) => {
        if (version === requestVersion && !value.status)
          listing = Promise.resolve(value);
      });
  }

  function search() {
    window.clearTimeout(searchTimer);
    searchTimer = window.setTimeout(() => {
      pageNumber = 1;
      loadList();
    }, 250);
  }

  onMount(() => {
    if (data.customers.status)
      void showListError(
        new RequestProblem(data.customers.status, {
          message: '',
          errors: [],
          ...(data.customers.retryUntil === undefined
            ? {}
            : { retryUntil: data.customers.retryUntil }),
        }),
      );
    const stop = watchCustomerChanges(() => loadList(true));
    return () => {
      window.clearTimeout(searchTimer);
      requestVersion++;
      inFlight?.abort();
      stop();
    };
  });
  $effect(() => {
    void data.customers;
    if (
      untrack(
        () =>
          query || filter || pageNumber !== 1 || pageSize !== 25 || listPending,
      )
    )
      return;
    listing = null;
    pagerResult = null;
  });
</script>

<svelte:head><title>{`${title}`}</title></svelte:head>
<main class="shell workspace stack">
  <PageHeading
    title={$t('Clientes')}
    description={$t('Consulta, registra y actualiza a tus clientes.')}
  />
  <a class="control-button secondary mobile-create" href="#new-customer">
    {$t('Nuevo cliente')}
  </a>
  <div class="dashboard">
    <section class="panel stack" aria-labelledby="directory">
      <h2 id="directory">{$t('Directorio')}</h2>
      <div class="toolbar">
        <div class="field">
          <TextField
            name="customerSearch"
            icon="search"
            label={$t('Buscar')}
            type="search"
            bind:value={query}
            maxlength={254}
            oninput={search}
            required={false}
            placeholder={$t('Nombre o correo')}
          />
        </div>
        <SelectField
          label={$t('Estado')}
          placeholder={$t('Todos los estados')}
          value={filter}
          options={filters}
          onSelect={(value: string) => {
            filter = value;
            pageNumber = 1;
            loadList();
          }}
        />
      </div>
      {#await listing ?? data.customers}
        <LoadingState message={$t('Cargando clientes…')} />
      {:then result}
        {#if result.status}
          <Button variant="secondary" onclick={() => loadList()}>
            {$t('Reintentar consulta')}
          </Button>
        {:else if result.value.items.length}
          <CustomerTable customers={result.value.items} />
        {:else if result.value.total}
          <p class="empty-state" role="status">
            {$t('Esta página ya no está disponible.')}
          </p>
        {:else}
          <p class="empty-state" role="status">
            {emptyMessage}
          </p>
        {/if}
      {/await}
      {#if !pager.status}
        <Paginator
          page={pager.page}
          size={pager.size}
          total={pager.value.total}
          count={pager.value.items.length}
          sizes={pageSizes}
          loading={listPending}
          onPage={(next: number) => {
            pageNumber = next;
            loadList();
          }}
          onSize={(size: PageSize) => {
            pageSize = size;
            pageNumber = 1;
            loadList();
          }}
        />
      {/if}
    </section>
    <section id="new-customer" class="panel stack" aria-labelledby="new">
      <h2 id="new">{$t('Nuevo cliente')}</h2>
      <form class="stack" method="POST" novalidate use:enhance={submit}>
        <FormMessage message={form?.message} success={form?.success} />
        <div class="field">
          <TextField
            name="name"
            icon="person"
            label={$t('Nombre')}
            placeholder={$t('Ej. Ana Pérez')}
            value={form?.name}
            maxlength={120}
            problem={form?.errors?.find((item) => item.field === 'name')
              ?.message}
          />
        </div>
        <div class="field">
          <TextField
            name="email"
            icon="mail"
            label={$t('Correo electrónico')}
            placeholder={$t('Ej. ana@example.com')}
            type="email"
            value={form?.email}
            maxlength={254}
            problem={form?.errors?.find((item) => item.field === 'email')
              ?.message}
          />
        </div>
        <Button {pending}>
          {pending ? $t('Registrando…') : $t('Registrar cliente')}
        </Button>
      </form>
    </section>
  </div>
</main>

<style>
  .mobile-create {
    display: none;
  }
  @media (max-width: 40rem) {
    .mobile-create {
      display: inline-flex;
    }
    #new-customer {
      scroll-margin-block-start: var(--space-4);
    }
  }
</style>

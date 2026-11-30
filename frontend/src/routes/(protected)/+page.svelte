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
  import TextField from '#lib/shared/TextField.svelte';
  import { reportTask } from '#lib/shared/presentation/browser-telemetry.ts';
  import { RequestProblem, retryMessage } from '#lib/shared/problem.ts';
  import FormMessage from '#lib/shared/FormMessage.svelte';

  const t = useTranslation();
  const title = $derived($t('Clientes | Panel de clientes'));

  let { data }: PageProps = $props();
  let query = $state('');
  let filter = $state('');
  let pageNumber = $state(1);
  let pageSize: PageSize = $state(25);
  let listPending = $state(false);
  let pagerResult = $state<{
    page: number;
    size: PageSize;
    value: CustomerPage;
    status: number;
    filtered: boolean;
  } | null>(null);
  const pager = $derived(
    pagerResult ?? {
      ...data.customers,
      page: 1,
      size: 25 as const,
      filtered: false,
    },
  );
  const hasRows = $derived(!pager.status && pager.value.items.length > 0);
  const dialogs = useDialogs();
  let listing = $state<Promise<{ value: CustomerPage; status: number }> | null>(
    null,
  );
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

  function loadList(background = false, supersede = false) {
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
    if (background && inFlight && !supersede) return;
    inFlight?.abort();
    const controller = new AbortController();
    inFlight = controller;
    const version = ++requestVersion;
    const started = window.performance.now();
    const page = pageNumber;
    const size = pageSize;
    const search = query.trim();
    const status = isStatus(filter) ? filter : undefined;
    if (!background) listPending = true;
    const result = listCustomers(
      customerApi(fetch, undefined, controller.signal),
      {
        status,
        search,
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
          pagerResult = {
            ...response,
            page,
            size,
            filtered: Boolean(status || search),
          };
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

  function firstPage() {
    pageNumber = 1;
    loadList();
  }

  function clearFilters() {
    window.clearTimeout(searchTimer);
    query = '';
    filter = '';
    firstPage();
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
<main class="workspace stack">
  <PageHeading
    title={$t('Clientes')}
    description={$t('Consulta, registra y actualiza a tus clientes.')}
  >
    {#snippet actions()}
      <a class="control-button" href={resolve('/(protected)/customers/new')}>
        {$t('Nuevo cliente')}
      </a>
    {/snippet}
  </PageHeading>
  {#if data.created}
    <FormMessage
      message="Cliente registrado."
      success
      href={resolve('/(protected)')}
    />
  {/if}
  <section class="panel stack" aria-labelledby="directory">
    <h2 id="directory">{$t('Directorio')}</h2>
    {#if hasRows}<div class="toolbar">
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
      </div>{/if}
    {#await listing ?? data.customers}
      <LoadingState message={$t('Cargando clientes…')} />
    {:then result}
      {#if result.status}
        <Button variant="secondary" onclick={() => loadList()}>
          {$t('Reintentar consulta')}
        </Button>
      {:else if result.value.items.length}
        <CustomerTable
          customers={result.value.items}
          onStatusSaved={() => loadList(true, true)}
        />
      {:else}
        <p class="muted" role="status">
          {$t(
            result.value.total
              ? 'Esta página ya no está disponible.'
              : pager.filtered
                ? 'No se encontraron coincidencias.'
                : 'No hay clientes para mostrar.',
          )}
        </p>
        {#if result.value.total || pager.filtered}
          <Button
            variant="secondary"
            type="button"
            onclick={result.value.total ? firstPage : clearFilters}
          >
            {$t(
              result.value.total ? 'Ir a la primera página' : 'Limpiar filtros',
            )}
          </Button>
        {/if}
      {/if}
    {/await}
    {#if hasRows}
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
</main>

<script lang="ts">
  import Layout from '../../../src/routes/+layout.svelte';
  import ErrorPage from '../../../src/routes/+error.svelte';
  import LoginPage from '../../../src/routes/login/+page.svelte';
  import DocsPage from '../../../src/routes/docs/+page.svelte';
  import ProtectedLayout from '../../../src/routes/(protected)/+layout.svelte';
  import CustomersPage from '../../../src/routes/(protected)/+page.svelte';
  import DetailPage from '../../../src/routes/(protected)/customers/[customer_id]/+page.svelte';
  import EditPage from '../../../src/routes/(protected)/customers/[customer_id]/edit/+page.svelte';
  import CreatePage from '../../../src/routes/(protected)/customers/new/+page.svelte';
  import ProfilePage from '../../../src/routes/(protected)/profile/+page.svelte';
  import type { Locale } from '../../../src/lib/shared/i18n/locale';
  import type { View } from './route-view';
  import { readable, type Readable } from 'svelte/store';

  const identity = { id: 'synthetic-id', username: 'test@example.com' };
  let {
    view: initial,
    locale = 'es-MX',
    updates = readable<View | null>(null),
  }: {
    view: View;
    locale?: Locale;
    updates?: Readable<View | null>;
  } = $props();
  const view = $derived($updates ?? initial);
  const sessionRemainingMs = $derived(
    'props' in view && 'sessionRemainingMs' in view.props.data
      ? view.props.data.sessionRemainingMs
      : undefined,
  );
</script>

<Layout data={{ locale }} params={{}}>
  {#if view.name === 'login'}
    <LoginPage {...view.props} />
  {:else if view.name === 'docs'}
    <DocsPage />
  {:else if view.name === 'error'}
    <ErrorPage />
  {:else}
    <ProtectedLayout
      data={{ identity, locale, sessionRemainingMs }}
      params={{}}
    >
      {#if view.name === 'customers'}
        <CustomersPage {...view.props} />
      {:else if view.name === 'detail'}
        <DetailPage {...view.props} />
      {:else if view.name === 'edit'}
        <EditPage {...view.props} />
      {:else if view.name === 'create'}
        <CreatePage {...view.props} />
      {:else if view.name === 'profile'}
        <ProfilePage {...view.props} />
      {/if}
    </ProtectedLayout>
  {/if}
</Layout>

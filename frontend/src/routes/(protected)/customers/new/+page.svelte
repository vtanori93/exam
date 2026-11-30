<script lang="ts">
  import PageHeading from '#lib/shared/presentation/PageHeading.svelte';
  import { useTranslation } from '#lib/shared/i18n/context.ts';
  import Button from '#lib/shared/presentation/Button.svelte';
  import FormMessage from '#lib/shared/FormMessage.svelte';
  import TextField from '#lib/shared/TextField.svelte';
  import { submission } from '#lib/shared/submission.ts';
  import {
    emailPattern,
    formAvailability,
  } from '#lib/shared/presentation/form-validation.ts';
  import { enhance } from '$app/forms';
  import { resolve } from '$app/paths';
  import type { PageProps } from './$types';

  let { form }: PageProps = $props();
  const t = useTranslation();
  const title = $derived($t('Nuevo cliente'));
  const appTitle = $derived($t('Panel de clientes'));
  let pending = $state(false);
  let valid = $state(true);
  const submit = submission({
    operation: 'create-customer',
    retryUntil: () => form?.retryUntil,
    setPending: (value) => {
      pending = value;
    },
    reset: true,
  });
</script>

<svelte:head><title>{`${title} | ${appTitle}`}</title></svelte:head>
<main class="workspace stack">
  <PageHeading {title}>
    {#snippet actions()}
      <a href={resolve('/(protected)')}>{$t('Volver al directorio')}</a>
    {/snippet}
  </PageHeading>
  <div class="panel">
    <form
      class="stack"
      method="POST"
      novalidate
      use:enhance={submit}
      use:formAvailability={(ready) => {
        valid = ready;
      }}
    >
      <FormMessage
        message={form?.message}
        success={form?.success}
        details={form?.errors}
        href={resolve('/(protected)/customers/new')}
      />
      <div class="field">
        <TextField
          name="name"
          icon="person"
          label={$t('Nombre')}
          placeholder={$t('Ej. Ana Pérez')}
          value={form?.name}
          maxlength={120}
          pattern={String.raw`.*\S.*`}
          problem={form?.errors?.find((item) => item.field === 'name')?.message}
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
          pattern={emailPattern}
          problem={form?.errors?.find((item) => item.field === 'email')
            ?.message}
        />
      </div>
      <Button {pending} disabled={!valid}>
        {pending ? $t('Registrando…') : $t('Registrar cliente')}
      </Button>
    </form>
  </div>
</main>

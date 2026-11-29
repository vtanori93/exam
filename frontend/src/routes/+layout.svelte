<script lang="ts">
  import DialogHost from '#lib/shared/dialog/DialogHost.svelte';
  import ActivityIndicator from '#lib/shared/presentation/ActivityIndicator.svelte';
  import { observeButtonPress } from '#lib/shared/presentation/button-press.ts';
  import {
    createActivity,
    observeRequests,
  } from '#lib/shared/presentation/activity.ts';
  import { provideDialogs } from '#lib/shared/dialog/controller.ts';
  import { onMount, tick, untrack } from 'svelte';
  import { provideLocale } from '#lib/shared/i18n/context.ts';
  import type { LayoutProps } from './$types';
  import { afterNavigate } from '$app/navigation';
  import {
    observeBrowser,
    reportBrowser,
    reportLayoutOverflow,
  } from '#lib/shared/presentation/browser-telemetry.ts';
  import candaraRegular from '#lib/shared/presentation/fonts/Candara.ttf?url';
  import './app.css';
  let { children, data }: LayoutProps = $props();
  const locale = provideLocale(untrack(() => data.locale));
  afterNavigate(({ type }) => {
    if (type !== 'enter') {
      reportBrowser('navigation_client');
      reportLayoutOverflow();
    }
  });
  const dialogs = provideDialogs();
  const activity = createActivity();
  const showActivity = $derived($activity && !$dialogs);
  let pageContent: HTMLDivElement;
  let activityFocus: HTMLElement | undefined;

  $effect.pre(() => {
    const focused = document.activeElement;
    if (showActivity) {
      if (focused instanceof HTMLElement && pageContent?.contains(focused))
        activityFocus = focused;
    } else if (!$dialogs && activityFocus) {
      const previous = activityFocus;
      activityFocus = undefined;
      void tick().then(() => {
        if (
          !showActivity &&
          !$dialogs &&
          document.activeElement === document.body &&
          previous.isConnected
        )
          previous.focus({ preventScroll: true });
      });
    }
  });

  onMount(() => {
    const stopLocale = locale.subscribe((value) => {
      document.documentElement.lang = value;
    });
    const stopButtonPress = observeButtonPress();
    const stopActivity = observeRequests(activity.begin);
    const stop = observeBrowser();
    return () => {
      stopLocale();
      stopButtonPress();
      stop();
      stopActivity();
      dialogs.dispose();
    };
  });
</script>

<svelte:head>
  <link
    rel="preload"
    href={candaraRegular}
    as="font"
    type="font/ttf"
    crossorigin="anonymous"
  />
</svelte:head>
<div class="page-content" bind:this={pageContent} inert={showActivity}>
  {@render children()}
</div>
<ActivityIndicator active={showActivity} />
<DialogHost />

<style>
  .page-content {
    display: contents;
  }
</style>

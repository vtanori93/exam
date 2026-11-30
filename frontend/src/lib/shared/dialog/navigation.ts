import { beforeNavigate, goto } from '$app/navigation';
import { match, resolve } from '$app/paths';
import { useDialogs } from './controller';

export function guardChanges(
  isDirty: () => boolean,
  discard: () => void,
): void {
  const dialogs = useDialogs();
  let asking = false;
  beforeNavigate((navigation) => {
    if (!isDirty()) return;
    const destination = navigation.to?.url;
    if (
      navigation.to?.route.id === '/login' &&
      destination?.searchParams.get('session') === 'expired'
    )
      return;
    if (!destination || navigation.willUnload) {
      navigation.cancel();
      return;
    }
    navigation.cancel();
    if (asking) return;
    asking = true;
    void dialogs
      .open({
        kind: 'question',
        key: 'discard-changes',
        title: '¿Salir con cambios pendientes?',
        message: 'Los cambios que todavía no has guardado se perderán.',
        accept: 'Descartar y salir',
        cancel: 'Seguir editando',
      })
      .then(async (result) => {
        asking = false;
        if (result !== 'accepted') return;
        discard();
        const route = await match(destination);
        if (route?.id === '/(protected)/customers/[customer_id]') {
          await goto(resolve(route.id, route.params));
        } else if (
          route?.id === '/(protected)' ||
          route?.id === '/(protected)/components' ||
          route?.id === '/(protected)/profile' ||
          route?.id === '/docs' ||
          route?.id === '/login'
        ) {
          await goto(resolve(route.id));
        } else {
          window.location.assign(destination);
        }
      })
      .catch(() => {
        asking = false;
      });
  });
}

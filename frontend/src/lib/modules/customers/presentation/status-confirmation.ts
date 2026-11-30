export function confirmStatusChange() {
  return {
    title: '¿Guardar el nuevo estado?',
    message:
      'El nuevo estado se aplicará a este cliente y aparecerá en el directorio.',
    accept: 'Confirmar cambio',
  };
}

import type { CustomerWriter, Status } from '../domain/customer';

export function createCustomer(
  port: CustomerWriter,
  name: string,
  email: string,
) {
  return port.create({ name: name.trim(), email: email.trim() });
}

export function updateStatus(port: CustomerWriter, id: string, status: Status) {
  return port.updateStatus(id, status);
}

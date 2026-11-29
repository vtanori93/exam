import type { CustomerFilter, CustomerReader } from '../domain/customer';

export function listCustomers(port: CustomerReader, filters: CustomerFilter) {
  return port.list(filters);
}

export function getCustomer(port: CustomerReader, id: string) {
  return port.get(id);
}

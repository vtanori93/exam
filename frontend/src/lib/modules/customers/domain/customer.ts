export const statuses = ['ACTIVE', 'PENDING', 'BLOCKED'] as const;
export type Status = (typeof statuses)[number];

export interface Customer {
  id: string;
  name: string;
  email: string;
  status: Status;
  created_at: string;
}

export const pageSizes = [25, 50, 75, 100] as const;
export type PageSize = (typeof pageSizes)[number];

export interface CustomerFilter {
  status: Status | undefined;
  search: string;
  page: number;
  pageSize: PageSize;
}

export interface CustomerPage {
  items: Customer[];
  total: number;
}

export interface CustomerReader {
  list(filters: CustomerFilter): Promise<CustomerPage>;
  get(id: string): Promise<Customer>;
}

export interface CustomerWriter {
  create(customer: Pick<Customer, 'name' | 'email'>): Promise<Customer>;
  updateStatus(id: string, status: Status): Promise<Customer>;
}

export function isStatus(value: string): value is Status {
  return statuses.some((status) => status === value);
}

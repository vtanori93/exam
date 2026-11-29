import { describe, expect, it, vi } from 'vitest';
import {
  createCustomer,
  updateStatus,
} from '../../src/lib/modules/customers/application/commands';
import type { Customer } from '../../src/lib/modules/customers/domain/customer';
import {
  formatDate,
  formatStatus,
} from '../../src/lib/modules/customers/presentation/format';

const customer: Customer = {
  id: 'synthetic-id',
  name: 'María Pérez',
  email: 'maria@example.com',
  status: 'PENDING',
  created_at: '2026-01-02T01:00:00Z',
};

describe('customer presentation', () => {
  it('formats dates in the Mexico City time zone', () => {
    expect(formatDate(customer.created_at, 'es-MX')).toMatch(/^1 ene/);
    expect(formatDate(customer.created_at, 'en-MX')).toMatch(/^Jan 1/);
    expect(formatStatus('BLOCKED')).toBe('Bloqueado');
  });
  it('supports substituting the write port', async () => {
    const port = {
      create: vi.fn(() => Promise.resolve(customer)),
      updateStatus: vi.fn(() => Promise.resolve(customer)),
    };
    await createCustomer(port, ' María ', ' maria@example.com ');
    await updateStatus(port, customer.id, 'BLOCKED');
    expect(port.create).toHaveBeenCalledWith({
      name: 'María',
      email: 'maria@example.com',
    });
    expect(port.updateStatus).toHaveBeenCalledWith(customer.id, 'BLOCKED');
  });
});

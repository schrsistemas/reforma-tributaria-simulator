import assert from 'node:assert/strict';
import test from 'node:test';
import { calculateTax } from './index.ts';
import type { FiscalOperation } from '@rts/domain';

function operation(issuedAt: string): FiscalOperation {
  return {
    id: 'operation-date-validation',
    issuedAt,
    grossAmount: '100.00',
    currency: 'BRL',
    items: [
      {
        id: 'item-1',
        description: 'Test item',
        quantity: '1',
        unitPrice: '100.00',
        taxProfile: { regime: 'REGULAR' },
      },
    ],
  };
}

test('accepts a valid leap-day ISO calendar date', () => {
  const result = calculateTax(operation('2024-02-29'), []);
  assert.equal(result.operationId, 'operation-date-validation');
  assert.equal(result.taxableBase, '100.00');
});

test('rejects an impossible day that Date.parse would normalize', () => {
  assert.throws(
    () => calculateTax(operation('2026-02-31'), []),
    /Invalid operation\.issuedAt: 2026-02-31/,
  );
});

test('rejects an impossible month/day combination', () => {
  assert.throws(
    () => calculateTax(operation('2026-04-31'), []),
    /Invalid operation\.issuedAt: 2026-04-31/,
  );
});

test('rejects non-ISO date formats', () => {
  assert.throws(
    () => calculateTax(operation('31/12/2026'), []),
    /Invalid operation\.issuedAt: 31\/12\/2026/,
  );
});

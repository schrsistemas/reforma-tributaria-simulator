import assert from 'node:assert/strict';
import test from 'node:test';
import { composeFiscalOperationAmounts } from './amount-composition.ts';
import type { FiscalOperation } from './types.ts';

function operation(): FiscalOperation {
  return {
    id: 'composition-test',
    issuedAt: '2026-12-02',
    grossAmount: '115.00',
    currency: 'BRL',
    items: [
      { id: 'item-1', description: 'Item A', quantity: '2', unitPrice: '50.00', taxProfile: { regime: 'REGULAR' } },
    ],
    amountComponents: [
      { id: 'freight-1', kind: 'FREIGHT', amount: '10.00', source: 'ERP' },
      { id: 'discount-1', kind: 'DISCOUNT', amount: '5.00', source: 'FISCAL_DOCUMENT' },
      { id: 'insurance-1', kind: 'INSURANCE', amount: '10.00', source: 'MANUAL' },
    ],
  };
}

test('reconciles using explicit per-component commercial treatments', () => {
  const result = composeFiscalOperationAmounts(operation(), {
    componentTreatment: {
      'freight-1': 'ADD',
      'discount-1': 'SUBTRACT',
      'insurance-1': 'ADD',
    },
  });

  assert.deepEqual(result, {
    itemSubtotal: '100.00',
    includedComponentAdjustment: '15.00',
    excludedComponentsTotal: '0.00',
    composedCommercialTotal: '115.00',
    declaredGrossAmount: '115.00',
    difference: '0.00',
    reconciled: true,
  });
});

test('does not infer discount or freight treatment from component kind', () => {
  assert.throws(
    () => composeFiscalOperationAmounts(operation(), {
      componentTreatment: { 'freight-1': 'ADD', 'discount-1': 'ADD' },
    }),
    /Missing or invalid commercial treatment for component: insurance-1/,
  );
});

test('reports a mismatch instead of silently changing the declared gross amount', () => {
  const input = { ...operation(), grossAmount: '120.00' };
  const result = composeFiscalOperationAmounts(input, {
    componentTreatment: {
      'freight-1': 'ADD',
      'discount-1': 'SUBTRACT',
      'insurance-1': 'ADD',
    },
  });

  assert.equal(result.difference, '-5.00');
  assert.equal(result.reconciled, false);
  assert.equal(result.declaredGrossAmount, '120.00');
});

test('keeps excluded components visible without applying them to the composed total', () => {
  const result = composeFiscalOperationAmounts(operation(), {
    componentTreatment: {
      'freight-1': 'ADD',
      'discount-1': 'SUBTRACT',
      'insurance-1': 'EXCLUDE',
    },
  });

  assert.equal(result.composedCommercialTotal, '105.00');
  assert.equal(result.excludedComponentsTotal, '10.00');
});

test('preserves fractional precision without intermediate rounding', () => {
  const input: FiscalOperation = {
    ...operation(),
    grossAmount: '0.3333',
    items: [
      { id: 'fraction-1', description: 'Fraction', quantity: '0.3333', unitPrice: '1', taxProfile: { regime: 'REGULAR' } },
    ],
    amountComponents: [],
  };
  const result = composeFiscalOperationAmounts(input, { componentTreatment: {} });

  assert.equal(result.itemSubtotal, '0.3333');
  assert.equal(result.composedCommercialTotal, '0.3333');
  assert.equal(result.reconciled, true);
});

test('rejects policy entries for unknown component identifiers', () => {
  const input = { ...operation(), amountComponents: [] };

  assert.throws(
    () => composeFiscalOperationAmounts(input, {
      componentTreatment: { 'missing-component': 'ADD' },
    }),
    /Commercial treatment references unknown component: missing-component/,
  );
});

test('rejects negative component amounts', () => {
  const input: FiscalOperation = {
    ...operation(),
    amountComponents: [
      { id: 'bad-component', kind: 'OTHER', amount: '-1.00', source: 'ERP' },
    ],
  };

  assert.throws(
    () => composeFiscalOperationAmounts(input, {
      componentTreatment: { 'bad-component': 'ADD' },
    }),
    /Negative operation amount component: bad-component/,
  );
});

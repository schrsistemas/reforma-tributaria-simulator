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
    items: [{
      itemId: 'item-1',
      itemSubtotal: '100.00',
      allocatedComponentAdjustment: '0.00',
      excludedComponentAmount: '0.00',
      composedCommercialAmount: '100.00',
    }],
    unallocatedComponentIds: ['freight-1', 'discount-1', 'insurance-1'],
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


test('reconciles allocated components separately for each item', () => {
  const input: FiscalOperation = {
    ...operation(),
    grossAmount: '115.00',
    items: [
      { id: 'item-1', description: 'Item A', quantity: '1', unitPrice: '60.00', taxProfile: { regime: 'REGULAR' } },
      { id: 'item-2', description: 'Item B', quantity: '1', unitPrice: '40.00', taxProfile: { regime: 'REGULAR' } },
    ],
    amountComponents: [
      {
        id: 'freight-1',
        kind: 'FREIGHT',
        amount: '10.00',
        source: 'ERP',
        allocations: [
          { itemId: 'item-1', amount: '6.00' },
          { itemId: 'item-2', amount: '4.00' },
        ],
      },
      {
        id: 'discount-1',
        kind: 'DISCOUNT',
        amount: '5.00',
        source: 'ERP',
        allocations: [{ itemId: 'item-2', amount: '5.00' }],
      },
    ],
  };

  const result = composeFiscalOperationAmounts(input, {
    componentTreatment: { 'freight-1': 'ADD', 'discount-1': 'SUBTRACT' },
  });

  assert.deepEqual(result.items, [
    {
      itemId: 'item-1',
      itemSubtotal: '60.00',
      allocatedComponentAdjustment: '6.00',
      excludedComponentAmount: '0.00',
      composedCommercialAmount: '66.00',
    },
    {
      itemId: 'item-2',
      itemSubtotal: '40.00',
      allocatedComponentAdjustment: '-1.00',
      excludedComponentAmount: '0.00',
      composedCommercialAmount: '39.00',
    },
  ]);
  assert.equal(result.composedCommercialTotal, '105.00');
  assert.equal(result.difference, '-10.00');
  assert.deepEqual(result.unallocatedComponentIds, []);
});

test('rejects component allocations that do not sum to the component amount', () => {
  const input: FiscalOperation = {
    ...operation(),
    amountComponents: [{
      id: 'freight-1',
      kind: 'FREIGHT',
      amount: '10.00',
      source: 'ERP',
      allocations: [{ itemId: 'item-1', amount: '9.99' }],
    }],
  };

  assert.throws(
    () => composeFiscalOperationAmounts(input, {
      componentTreatment: { 'freight-1': 'ADD' },
    }),
    /Component allocations do not equal component amount: freight-1/,
  );
});

test('rejects allocations that reference unknown items', () => {
  const input: FiscalOperation = {
    ...operation(),
    amountComponents: [{
      id: 'freight-1',
      kind: 'FREIGHT',
      amount: '10.00',
      source: 'ERP',
      allocations: [{ itemId: 'missing-item', amount: '10.00' }],
    }],
  };

  assert.throws(
    () => composeFiscalOperationAmounts(input, {
      componentTreatment: { 'freight-1': 'ADD' },
    }),
    /Unknown item in component allocation: freight-1 -> missing-item/,
  );
});

test('reports unallocated operation-level components without distributing them', () => {
  const result = composeFiscalOperationAmounts(operation(), {
    componentTreatment: {
      'freight-1': 'ADD',
      'discount-1': 'SUBTRACT',
      'insurance-1': 'EXCLUDE',
    },
  });

  assert.deepEqual(result.unallocatedComponentIds, ['freight-1', 'discount-1', 'insurance-1']);
  assert.equal(result.items[0]?.allocatedComponentAdjustment, '0.00');
  assert.equal(result.items[0]?.excludedComponentAmount, '0.00');
});


test('reports allocated excluded component amounts at item level', () => {
  const input: FiscalOperation = {
    ...operation(),
    amountComponents: [{
      id: 'insurance-1',
      kind: 'INSURANCE',
      amount: '10.00',
      source: 'ERP',
      allocations: [{ itemId: 'item-1', amount: '10.00' }],
    }],
  };
  const result = composeFiscalOperationAmounts(input, {
    componentTreatment: { 'insurance-1': 'EXCLUDE' },
  });

  assert.equal(result.items[0]?.excludedComponentAmount, '10.00');
  assert.equal(result.items[0]?.allocatedComponentAdjustment, '0.00');
  assert.equal(result.items[0]?.composedCommercialAmount, '100.00');
});

test('rejects duplicate item allocations within one component', () => {
  const input: FiscalOperation = {
    ...operation(),
    amountComponents: [{
      id: 'freight-1',
      kind: 'FREIGHT',
      amount: '10.00',
      source: 'ERP',
      allocations: [
        { itemId: 'item-1', amount: '5.00' },
        { itemId: 'item-1', amount: '5.00' },
      ],
    }],
  };

  assert.throws(
    () => composeFiscalOperationAmounts(input, {
      componentTreatment: { 'freight-1': 'ADD' },
    }),
    /Duplicate item allocation: freight-1 -> item-1/,
  );
});

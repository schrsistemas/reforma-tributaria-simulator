import assert from 'node:assert/strict';
import test from 'node:test';
import { calculateTax, calculateTaxWithRuleSet } from './index.ts';
import type { RuleSet } from '@rts/domain';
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


function publishedRuleSet(): RuleSet {
  return {
    id: 'test-ruleset',
    version: 'test-1',
    effectiveFrom: '2026-01-01',
    sourceSet: ['test-fixture'],
    status: 'PUBLISHED',
    rules: [
      {
        id: 'test-ibs-rule',
        tax: 'IBS',
        validFrom: '2026-01-01',
        ratePercent: '1.50',
        source: 'test-fixture',
        version: 'test-1',
      },
    ],
  };
}

test('calculates only with the effective rules from an explicitly resolved published RuleSet', () => {
  const result = calculateTaxWithRuleSet(
    operation('2026-12-02'),
    [publishedRuleSet()],
    { referenceDate: '2026-12-02', ruleSetId: 'test-ruleset', ruleSetVersion: 'test-1' },
  );

  assert.equal(result.ruleSet.id, 'test-ruleset');
  assert.equal(result.ruleSet.version, 'test-1');
  assert.equal(result.taxes.IBS.amount, '1.50');
  assert.equal(result.taxes.CBS.amount, '0.00');
  assert.equal(result.totalTax, '1.50');
  assert.equal(result.ruleTrace[0]?.ruleId, 'test-ibs-rule');
  assert.equal(result.warnings.length, 1);
  assert.match(result.warnings[0] ?? '', /No effective CBS rule/);
});

test('does not calculate when operation date differs from RuleSet reference date', () => {
  assert.throws(
    () => calculateTaxWithRuleSet(
      operation('2026-12-02'),
      [publishedRuleSet()],
      { referenceDate: '2026-12-03' },
    ),
    /does not match RuleSet reference date/,
  );
});

test('does not fall back to a draft RuleSet', () => {
  assert.throws(
    () => calculateTaxWithRuleSet(
      operation('2026-12-02'),
      [publishedRuleSet().status === 'PUBLISHED'
        ? { ...publishedRuleSet(), status: 'DRAFT' }
        : publishedRuleSet()],
      { referenceDate: '2026-12-02' },
    ),
    /No published RuleSet/,
  );
});

test('preserves fractional precision when aggregating tax amounts with custom scales', () => {
  const rules = [
    {
      id: 'test-ibs-precision',
      tax: 'IBS' as const,
      validFrom: '2026-01-01',
      ratePercent: '0.123',
      source: 'test-fixture',
      version: 'test-1',
      rounding: { scale: 3, mode: 'HALF_UP' as const },
    },
    {
      id: 'test-cbs-precision',
      tax: 'CBS' as const,
      validFrom: '2026-01-01',
      ratePercent: '0.123',
      source: 'test-fixture',
      version: 'test-1',
      rounding: { scale: 3, mode: 'HALF_UP' as const },
    },
  ];

  const result = calculateTax(operation('2026-12-02'), rules);

  assert.equal(result.taxes.IBS.amount, '0.123');
  assert.equal(result.taxes.CBS.amount, '0.123');
  assert.equal(result.totalTax, '0.25');
});

test('reports the aggregate total rounding policy independently of per-tax scales', () => {
  const rules = [
    {
      id: 'test-ibs-rounding',
      tax: 'IBS' as const,
      validFrom: '2026-01-01',
      ratePercent: '0.123',
      source: 'test-fixture',
      version: 'test-1',
      rounding: { scale: 3, mode: 'HALF_UP' as const },
    },
    {
      id: 'test-cbs-rounding',
      tax: 'CBS' as const,
      validFrom: '2026-01-01',
      ratePercent: '0.1234',
      source: 'test-fixture',
      version: 'test-1',
      rounding: { scale: 4, mode: 'HALF_EVEN' as const },
    },
  ];

  const result = calculateTax(operation('2026-12-02'), rules);

  assert.equal(result.taxes.IBS.amount, '0.123');
  assert.equal(result.taxes.CBS.amount, '0.1234');
  assert.equal(result.totalTax, '0.25');
  assert.deepEqual(result.roundingPolicy, { scale: 2, mode: 'HALF_UP' });
});

test('rejects a negative rounding scale in direct tax rules', () => {
  const rules = [{
    id: 'test-invalid-scale',
    tax: 'IBS' as const,
    validFrom: '2026-01-01',
    ratePercent: '1.00',
    source: 'test-fixture',
    version: 'test-1',
    rounding: { scale: -1, mode: 'HALF_UP' as const },
  }];

  assert.throws(
    () => calculateTax(operation('2026-12-02'), rules),
    /Invalid rounding scale in rule test-invalid-scale/,
  );
});

test('rejects an unsupported rounding mode in direct tax rules', () => {
  const rules = [{
    id: 'test-invalid-mode',
    tax: 'IBS' as const,
    validFrom: '2026-01-01',
    ratePercent: '1.00',
    source: 'test-fixture',
    version: 'test-1',
    rounding: { scale: 2, mode: 'BANKERS' as never },
  }];

  assert.throws(
    () => calculateTax(operation('2026-12-02'), rules),
    /Invalid rounding mode in rule test-invalid-mode/,
  );
});



test('rejects impossible validity dates in direct tax rules', () => {
  const rules = [{
    id: 'test-invalid-rule-date',
    tax: 'IBS' as const,
    validFrom: '2026-02-31',
    ratePercent: '1.00',
    source: 'test-fixture',
    version: 'test-1',
  }];

  assert.throws(
    () => calculateTax(operation('2026-12-02'), rules),
    /Invalid rule test-invalid-rule-date\.validFrom/,
  );
});

test('rejects malformed rates in direct tax rules', () => {
  const rules = [{
    id: 'test-invalid-rate',
    tax: 'IBS' as const,
    validFrom: '2026-01-01',
    ratePercent: '1,25',
    source: 'test-fixture',
    version: 'test-1',
  }];

  assert.throws(
    () => calculateTax(operation('2026-12-02'), rules),
    /Invalid ratePercent in rule test-invalid-rate/,
  );
});

test('rejects duplicate identifiers in direct tax rules', () => {
  const rule = {
    id: 'test-duplicate-rule',
    tax: 'IBS' as const,
    validFrom: '2026-01-01',
    ratePercent: '1.00',
    source: 'test-fixture',
    version: 'test-1',
  };

  assert.throws(
    () => calculateTax(operation('2026-12-02'), [rule, { ...rule, tax: 'CBS' }]),
    /Duplicate tax rule id: test-duplicate-rule/,
  );
});


test('validates rounding policy even when a direct rule is not yet effective', () => {
  const rules = [{
    id: 'test-future-invalid-rounding',
    tax: 'IBS' as const,
    validFrom: '2027-01-01',
    ratePercent: '1.00',
    source: 'test-fixture',
    version: 'test-1',
    rounding: { scale: -1, mode: 'HALF_UP' as const },
  }];

  assert.throws(
    () => calculateTax(operation('2026-12-02'), rules),
    /Invalid rounding scale in rule test-future-invalid-rounding/,
  );
});


test('rejects a null rounding policy with a domain validation error', () => {
  const rules = [{
    id: 'test-null-rounding',
    tax: 'IBS' as const,
    validFrom: '2026-01-01',
    ratePercent: '1.00',
    source: 'test-fixture',
    version: 'test-1',
    rounding: null as never,
  }];

  assert.throws(
    () => calculateTax(operation('2026-12-02'), rules),
    /Invalid rounding policy in rule test-null-rounding/,
  );
});

test('rejects a non-object rounding policy with a domain validation error', () => {
  const rules = [{
    id: 'test-string-rounding',
    tax: 'IBS' as const,
    validFrom: '2026-01-01',
    ratePercent: '1.00',
    source: 'test-fixture',
    version: 'test-1',
    rounding: 'HALF_UP' as never,
  }];

  assert.throws(
    () => calculateTax(operation('2026-12-02'), rules),
    /Invalid rounding policy in rule test-string-rounding/,
  );
});


test('rejects a malformed grossAmount before calculation', () => {
  const invalid = { ...operation('2026-12-02'), grossAmount: 'not-a-decimal' };

  assert.throws(
    () => calculateTax(invalid, []),
    /Invalid decimal: not-a-decimal/,
  );
});

test('rejects a negative grossAmount without treating it as the taxable base', () => {
  const invalid = { ...operation('2026-12-02'), grossAmount: '-1.00' };

  assert.throws(
    () => calculateTax(invalid, []),
    /Negative operation grossAmount/,
  );
});

test('rejects duplicate fiscal item identifiers', () => {
  const validItem = operation('2026-12-02').items[0]!;
  const invalid = {
    ...operation('2026-12-02'),
    items: [validItem, { ...validItem, description: 'Second item' }],
  };

  assert.throws(
    () => calculateTax(invalid, []),
    /Duplicate fiscal item id: item-1/,
  );
});

test('rejects fiscal items without a tax profile regime', () => {
  const validItem = operation('2026-12-02').items[0]!;
  const invalid = {
    ...operation('2026-12-02'),
    items: [{ ...validItem, taxProfile: null as never }],
  };

  assert.throws(
    () => calculateTax(invalid, []),
    /Fiscal item taxProfile regime is required: item-1/,
  );
});

test('does not silently equate grossAmount with the sum of item values', () => {
  const input = {
    ...operation('2026-12-02'),
    grossAmount: '150.00',
  };

  const result = calculateTax(input, []);

  assert.equal(result.taxableBase, '100.00');
});


test('accepts explicit operation-level commercial amount components', () => {
  const input = {
    ...operation('2026-12-02'),
    grossAmount: '115.00',
    amountComponents: [
      { id: 'freight-1', kind: 'FREIGHT' as const, amount: '10.00', source: 'ERP' as const },
      { id: 'discount-1', kind: 'DISCOUNT' as const, amount: '5.00', source: 'FISCAL_DOCUMENT' as const },
      { id: 'insurance-1', kind: 'INSURANCE' as const, amount: '10.00', source: 'MANUAL' as const },
    ],
  };

  const result = calculateTax(input, []);

  // The generic engine validates these inputs but does not yet apply them
  // to the item-derived taxable base.
  assert.equal(result.taxableBase, '100.00');
});

test('rejects duplicate operation amount component identifiers', () => {
  const component = {
    id: 'freight-1',
    kind: 'FREIGHT' as const,
    amount: '10.00',
    source: 'ERP' as const,
  };
  const input = {
    ...operation('2026-12-02'),
    amountComponents: [component, { ...component, amount: '12.00' }],
  };

  assert.throws(
    () => calculateTax(input, []),
    /Duplicate operation amount component id: freight-1/,
  );
});

test('rejects unsupported amount component kinds', () => {
  const input = {
    ...operation('2026-12-02'),
    amountComponents: [{
      id: 'component-1',
      kind: 'TAX_BASE' as never,
      amount: '10.00',
      source: 'ERP' as const,
    }],
  };

  assert.throws(
    () => calculateTax(input, []),
    /Invalid operation amount component kind: component-1/,
  );
});

test('rejects negative operation amount components', () => {
  const input = {
    ...operation('2026-12-02'),
    amountComponents: [{
      id: 'discount-1',
      kind: 'DISCOUNT' as const,
      amount: '-5.00',
      source: 'ERP' as const,
    }],
  };

  assert.throws(
    () => calculateTax(input, []),
    /Negative operation amount component: discount-1/,
  );
});


test('rejects operation component allocations that do not reconcile', () => {
  const input = {
    ...operation('2026-12-02'),
    amountComponents: [{
      id: 'freight-1',
      kind: 'FREIGHT' as const,
      amount: '10.00',
      source: 'ERP' as const,
      allocations: [{ itemId: 'item-1', amount: '9.99' }],
    }],
  };

  assert.throws(
    () => calculateTax(input, []),
    /Component allocations do not equal component amount: freight-1/,
  );
});

test('rejects operation component allocations to unknown fiscal items', () => {
  const input = {
    ...operation('2026-12-02'),
    amountComponents: [{
      id: 'freight-1',
      kind: 'FREIGHT' as const,
      amount: '10.00',
      source: 'ERP' as const,
      allocations: [{ itemId: 'missing-item', amount: '10.00' }],
    }],
  };

  assert.throws(
    () => calculateTax(input, []),
    /Unknown item in component allocation: freight-1 -> missing-item/,
  );
});


test('preserves item-derived fractional base precision until tax rounding', () => {
  const input = {
    ...operation('2026-12-02'),
    items: [{
      id: 'fractional-item',
      description: 'Fractional quantity',
      quantity: '0.333',
      unitPrice: '1.00',
      taxProfile: { regime: 'REGULAR' },
    }],
  };
  const rules = [{
    id: 'fractional-ibs',
    tax: 'IBS' as const,
    validFrom: '2026-01-01',
    ratePercent: '100',
    source: 'test-fixture',
    version: 'test-1',
    rounding: { scale: 3, mode: 'HALF_UP' as const },
  }];

  const result = calculateTax(input, rules);

  assert.equal(result.taxableBase, '0.33300');
  assert.equal(result.taxes.IBS.base, '0.33300');
  assert.equal(result.taxes.IBS.amount, '0.333');
});

test('rejects decimal inputs with fractional precision above the technical bound', () => {
  const input = {
    ...operation('2026-12-02'),
    grossAmount: '1.' + '1'.repeat(19),
  };

  assert.throws(
    () => calculateTax(input, []),
    /Decimal exceeds supported precision/,
  );
});

test('rejects a rounding scale above the supported technical bound', () => {
  const rules = [{
    id: 'excessive-rounding-scale',
    tax: 'IBS' as const,
    validFrom: '2026-01-01',
    ratePercent: '1.00',
    source: 'test-fixture',
    version: 'test-1',
    rounding: { scale: 19, mode: 'HALF_UP' as const },
  }];

  assert.throws(
    () => calculateTax(operation('2026-12-02'), rules),
    /Invalid rounding scale in rule excessive-rounding-scale/,
  );
});


test('rejects excessive rate precision even when the rule is not yet effective', () => {
  const rules = [{
    id: 'excessive-future-rate',
    tax: 'IBS' as const,
    validFrom: '2027-01-01',
    ratePercent: '0.' + '1'.repeat(19),
    source: 'test-fixture',
    version: 'test-1',
  }];

  assert.throws(
    () => calculateTax(operation('2026-12-02'), rules),
    /ratePercent exceeds supported precision in rule excessive-future-rate/,
  );
});

import assert from 'node:assert/strict';
import test from 'node:test';
import { resolveRuleSet, type RuleSet } from './rules.ts';

function publishedRuleSet(overrides: Partial<RuleSet> = {}): RuleSet {
  return {
    id: 'br-general',
    version: '2027.1',
    effectiveFrom: '2027-01-01',
    sourceSet: ['official-source:example'],
    status: 'PUBLISHED',
    rules: [
      {
        id: 'ibs-general',
        tax: 'IBS',
        validFrom: '2027-01-01',
        ratePercent: '0.10',
        source: 'official-source:example',
        version: '2027.1',
      },
      {
        id: 'cbs-general',
        tax: 'CBS',
        validFrom: '2027-01-01',
        ratePercent: '0.90',
        source: 'official-source:example',
        version: '2027.1',
      },
    ],
    ...overrides,
  };
}

test('resolves the only published RuleSet effective on the reference date', () => {
  const draft = publishedRuleSet({ id: 'draft-copy', status: 'DRAFT' });
  const result = resolveRuleSet(
    [draft, publishedRuleSet()],
    { referenceDate: '2027-06-30' },
  );

  assert.equal(result.ruleSet.id, 'br-general');
  assert.deepEqual(result.matchedRules.map((rule) => rule.id), ['ibs-general', 'cbs-general']);
  assert.deepEqual(result.warnings, []);
});

test('does not resolve a RuleSet outside its effective period', () => {
  assert.throws(
    () => resolveRuleSet(
      [publishedRuleSet({
        effectiveTo: '2027-06-30',
        rules: publishedRuleSet().rules.map((rule) => ({ ...rule, validTo: '2027-06-30' })),
      })],
      { referenceDate: '2027-07-01' },
    ),
    /No published RuleSet/,
  );
});

test('requires explicit disambiguation when published RuleSets overlap', () => {
  assert.throws(
    () => resolveRuleSet(
      [publishedRuleSet(), publishedRuleSet({ id: 'br-special', version: '2027.2' })],
      { referenceDate: '2027-06-30' },
    ),
    /Ambiguous published RuleSets/,
  );
});

test('supports exact RuleSet id and version selection', () => {
  const result = resolveRuleSet(
    [publishedRuleSet(), publishedRuleSet({ id: 'br-special', version: '2027.2' })],
    { referenceDate: '2027-06-30', ruleSetId: 'br-special', ruleSetVersion: '2027.2' },
  );

  assert.equal(result.ruleSet.id, 'br-special');
  assert.equal(result.ruleSet.version, '2027.2');
});

test('rejects null RuleSet entries instead of throwing a runtime TypeError', () => {
  assert.throws(
    () => resolveRuleSet([null as never], { referenceDate: '2027-06-30' }),
    /Invalid RuleSet entry/,
  );
});

test('rejects malformed RuleSet status values', () => {
  assert.throws(
    () => resolveRuleSet(
      [publishedRuleSet({ status: 'ACTIVE' as never })],
      { referenceDate: '2027-06-30' },
    ),
    /Invalid RuleSet status/,
  );
});

test('rejects malformed source identifiers with a domain validation error', () => {
  assert.throws(
    () => resolveRuleSet(
      [publishedRuleSet({ sourceSet: [null as never] })],
      { referenceDate: '2027-06-30' },
    ),
    /sourceSet contains an empty source/,
  );
});

test('rejects malformed resolution selectors', () => {
  assert.throws(
    () => resolveRuleSet(
      [publishedRuleSet()],
      { referenceDate: '2027-06-30', ruleSetId: '   ' },
    ),
    /Invalid RuleSet id selector/,
  );
});

test('rejects impossible reference dates', () => {
  assert.throws(
    () => resolveRuleSet([publishedRuleSet()], { referenceDate: '2027-02-31' }),
    /Invalid referenceDate/,
  );
});

test('rejects overlapping rules for the same tax in one RuleSet', () => {
  const ruleSet = publishedRuleSet({
    rules: [
      ...publishedRuleSet().rules,
      {
        id: 'ibs-second',
        tax: 'IBS',
        validFrom: '2027-06-01',
        ratePercent: '0.20',
        source: 'official-source:example',
        version: '2027.1',
      },
    ],
  });

  assert.throws(
    () => resolveRuleSet([ruleSet], { referenceDate: '2027-06-30' }),
    /Ambiguous IBS rules/,
  );
});


test('rejects an unsupported tax code in a published RuleSet', () => {
  const ruleSet = publishedRuleSet({
    rules: [{
      id: 'unsupported-tax-rule',
      tax: 'ISS' as never,
      validFrom: '2027-01-01',
      ratePercent: '0.10',
      source: 'official-source:example',
      version: '2027.1',
    }],
  });

  assert.throws(
    () => resolveRuleSet([ruleSet], { referenceDate: '2027-06-30' }),
    /Invalid tax code in rule unsupported-tax-rule/,
  );
});

test('rejects a rule whose source is not declared by its RuleSet', () => {
  const ruleSet = publishedRuleSet({
    rules: [
      {
        id: 'foreign-source-rule',
        tax: 'IBS',
        validFrom: '2027-01-01',
        ratePercent: '0.10',
        source: 'undeclared-source',
        version: '2027.1',
      },
    ],
  });

  assert.throws(
    () => resolveRuleSet([ruleSet], { referenceDate: '2027-06-30' }),
    /Rule source is not declared by RuleSet/,
  );
});

test('rejects a rule that starts before its RuleSet effective period', () => {
  const ruleSet = publishedRuleSet({
    rules: [
      {
        id: 'early-rule',
        tax: 'IBS',
        validFrom: '2026-12-31',
        ratePercent: '0.10',
        source: 'official-source:example',
        version: '2027.1',
      },
    ],
  });

  assert.throws(
    () => resolveRuleSet([ruleSet], { referenceDate: '2027-06-30' }),
    /Rule starts before RuleSet effective period/,
  );
});

test('rejects an open-ended rule inside a RuleSet with a fixed end date', () => {
  const ruleSet = publishedRuleSet({
    effectiveTo: '2027-12-31',
    rules: [
      {
        id: 'open-ended-rule',
        tax: 'IBS',
        validFrom: '2027-01-01',
        ratePercent: '0.10',
        source: 'official-source:example',
        version: '2027.1',
      },
    ],
  });

  assert.throws(
    () => resolveRuleSet([ruleSet], { referenceDate: '2027-06-30' }),
    /Rule exceeds RuleSet effective period/,
  );
});

test('rejects duplicate source identifiers in a RuleSet', () => {
  assert.throws(
    () => resolveRuleSet(
      [publishedRuleSet({ sourceSet: ['official-source:example', 'official-source:example'] })],
      { referenceDate: '2027-06-30' },
    ),
    /duplicate sources/,
  );
});


test('rejects a null rounding policy in a published RuleSet', () => {
  const ruleSet = publishedRuleSet({
    rules: [{
      id: 'null-rounding-rule',
      tax: 'IBS',
      validFrom: '2027-01-01',
      ratePercent: '0.10',
      source: 'official-source:example',
      version: '2027.1',
      rounding: null as never,
    }],
  });

  assert.throws(
    () => resolveRuleSet([ruleSet], { referenceDate: '2027-06-30' }),
    /Invalid rounding policy in rule null-rounding-rule/,
  );
});


test('rejects a rounding scale above the supported exact-decimal bound', () => {
  const ruleSet = publishedRuleSet({
    rules: [{
      id: 'excessive-rounding-scale',
      tax: 'IBS',
      validFrom: '2027-01-01',
      ratePercent: '0.10',
      source: 'official-source:example',
      version: '2027.1',
      rounding: { scale: 19, mode: 'HALF_UP' },
    }],
  });

  assert.throws(
    () => resolveRuleSet([ruleSet], { referenceDate: '2027-06-30' }),
    /Invalid rounding scale in rule excessive-rounding-scale/,
  );
});


test('rejects a published rule rate above the supported decimal precision', () => {
  const ruleSet = publishedRuleSet({
    rules: [{
      id: 'excessive-rate-precision',
      tax: 'IBS',
      validFrom: '2027-01-01',
      ratePercent: '0.' + '1'.repeat(19),
      source: 'official-source:example',
      version: '2027.1',
    }],
  });

  assert.throws(
    () => resolveRuleSet([ruleSet], { referenceDate: '2027-06-30' }),
    /ratePercent exceeds supported precision in rule excessive-rate-precision/,
  );
});

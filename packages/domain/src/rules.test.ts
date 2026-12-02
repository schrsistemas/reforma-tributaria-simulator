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
      [publishedRuleSet({ effectiveTo: '2027-06-30' })],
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

import { MAX_DECIMAL_INTEGER_DIGITS, MAX_DECIMAL_SCALE, type TaxCode, type TaxRule } from './types.js';

export interface RuleSet {
  id: string;
  version: string;
  effectiveFrom: string;
  effectiveTo?: string;
  sourceSet: string[];
  rules: TaxRule[];
  status: 'DRAFT' | 'VALIDATED' | 'PUBLISHED' | 'RETIRED';
}

export interface RuleResolutionContext {
  referenceDate: string;
  ruleSetId?: string;
  ruleSetVersion?: string;
}

export interface RuleResolution {
  ruleSet: RuleSet;
  matchedRules: TaxRule[];
  warnings: string[];
}

/**
 * Validates a calendar date without accepting JavaScript date normalization.
 * Date-only values are compared lexicographically after this validation.
 */
function assertIsoDate(value: string, field: string): void {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new Error(`Invalid ${field}: ${value}`);
  }

  const parsed = new Date(`${value}T00:00:00.000Z`);
  if (
    Number.isNaN(parsed.getTime()) ||
    parsed.toISOString().slice(0, 10) !== value
  ) {
    throw new Error(`Invalid ${field}: ${value}`);
  }
}

function isEffectiveOn(from: string, to: string | undefined, date: string): boolean {
  return from <= date && (to === undefined || date <= to);
}

function assertRuleSetStructure(ruleSet: RuleSet): void {
  if (!ruleSet || typeof ruleSet !== 'object' || Array.isArray(ruleSet)) {
    throw new Error('Invalid RuleSet');
  }
  if (typeof ruleSet.id !== 'string' || !ruleSet.id.trim()) {
    throw new Error('RuleSet id is required');
  }
  if (typeof ruleSet.version !== 'string' || !ruleSet.version.trim()) {
    throw new Error(`RuleSet version is required: ${ruleSet.id}`);
  }
  if (!Array.isArray(ruleSet.sourceSet) || ruleSet.sourceSet.length === 0) {
    throw new Error(`RuleSet sourceSet is required: ${ruleSet.id}`);
  }
  if (ruleSet.sourceSet.some((source) => typeof source !== 'string' || !source.trim())) {
    throw new Error(`RuleSet sourceSet contains an empty source: ${ruleSet.id}`);
  }
  if (new Set(ruleSet.sourceSet).size !== ruleSet.sourceSet.length) {
    throw new Error(`RuleSet sourceSet contains duplicate sources: ${ruleSet.id}`);
  }
  if (!Array.isArray(ruleSet.rules)) {
    throw new Error(`RuleSet rules must be an array: ${ruleSet.id}`);
  }

  assertIsoDate(ruleSet.effectiveFrom, `RuleSet ${ruleSet.id}.effectiveFrom`);
  if (ruleSet.effectiveTo !== undefined) {
    assertIsoDate(ruleSet.effectiveTo, `RuleSet ${ruleSet.id}.effectiveTo`);
    if (ruleSet.effectiveTo < ruleSet.effectiveFrom) {
      throw new Error(`Invalid RuleSet effective period: ${ruleSet.id}`);
    }
  }

  const ruleIds = new Set<string>();
  for (const rule of ruleSet.rules) {
    if (!rule || typeof rule !== 'object' || Array.isArray(rule)) {
      throw new Error(`Invalid rule in RuleSet ${ruleSet.id}`);
    }
    if (typeof rule.id !== 'string' || !rule.id.trim()) {
      throw new Error(`Rule id is required in RuleSet ${ruleSet.id}`);
    }
    if (ruleIds.has(rule.id)) {
      throw new Error(`Duplicate rule id in RuleSet ${ruleSet.id}: ${rule.id}`);
    }
    ruleIds.add(rule.id);

    if (rule.tax !== 'IBS' && rule.tax !== 'CBS') {
      throw new Error(`Invalid tax code in rule ${rule.id}`);
    }
    if (typeof rule.source !== 'string' || !rule.source.trim() ||
        typeof rule.version !== 'string' || !rule.version.trim()) {
      throw new Error(`Rule source and version are required: ${rule.id}`);
    }
    if (!ruleSet.sourceSet.includes(rule.source)) {
      throw new Error(`Rule source is not declared by RuleSet ${ruleSet.id}: ${rule.id}`);
    }
    if (!/^(?:0|[1-9]\d*)(?:\.\d+)?$/.test(rule.ratePercent)) {
      throw new Error(`Invalid ratePercent in rule ${rule.id}: ${rule.ratePercent}`);
    }
    const [rateInteger, rateFraction = ''] = rule.ratePercent.split('.');
    if (rateInteger.length > MAX_DECIMAL_INTEGER_DIGITS || rateFraction.length > MAX_DECIMAL_SCALE) {
      throw new Error(`ratePercent exceeds supported precision in rule ${rule.id}`);
    }
    assertIsoDate(rule.validFrom, `Rule ${rule.id}.validFrom`);
    if (rule.validTo !== undefined) {
      assertIsoDate(rule.validTo, `Rule ${rule.id}.validTo`);
      if (rule.validTo < rule.validFrom) {
        throw new Error(`Invalid rule validity period: ${rule.id}`);
      }
    }
    if (rule.validFrom < ruleSet.effectiveFrom) {
      throw new Error(`Rule starts before RuleSet effective period: ${rule.id}`);
    }
    if (
      ruleSet.effectiveTo !== undefined &&
      (rule.validTo === undefined || rule.validTo > ruleSet.effectiveTo)
    ) {
      throw new Error(`Rule exceeds RuleSet effective period: ${rule.id}`);
    }
    if (rule.rounding !== undefined) {
      if (!rule.rounding || typeof rule.rounding !== 'object' || Array.isArray(rule.rounding)) {
        throw new Error(`Invalid rounding policy in rule ${rule.id}`);
      }
      if (!Number.isSafeInteger(rule.rounding.scale) || rule.rounding.scale < 0 || rule.rounding.scale > MAX_DECIMAL_SCALE) {
        throw new Error(`Invalid rounding scale in rule ${rule.id}`);
      }
      if (!['HALF_UP', 'HALF_EVEN', 'DOWN', 'UP'].includes(rule.rounding.mode)) {
        throw new Error(`Invalid rounding mode in rule ${rule.id}`);
      }
    }
  }
}

/**
 * Resolves exactly one PUBLISHED RuleSet for a reference date.
 *
 * When an id or version is supplied, the selector is applied in addition to
 * the effective-date and publication-status constraints. The resolver never
 * falls back to DRAFT, VALIDATED or RETIRED RuleSets.
 */
export function resolveRuleSet(
  ruleSets: RuleSet[],
  context: RuleResolutionContext,
): RuleResolution {
  if (!context || typeof context !== 'object' || Array.isArray(context)) {
    throw new Error('Invalid RuleSet resolution context');
  }
  if (context.ruleSetId !== undefined &&
      (typeof context.ruleSetId !== 'string' || !context.ruleSetId.trim())) {
    throw new Error('Invalid RuleSet id selector');
  }
  if (context.ruleSetVersion !== undefined &&
      (typeof context.ruleSetVersion !== 'string' || !context.ruleSetVersion.trim())) {
    throw new Error('Invalid RuleSet version selector');
  }
  assertIsoDate(context.referenceDate, 'referenceDate');

  if (!Array.isArray(ruleSets)) {
    throw new Error('RuleSets must be an array');
  }

  for (const ruleSet of ruleSets) {
    if (!ruleSet || typeof ruleSet !== 'object' || Array.isArray(ruleSet)) {
      throw new Error('Invalid RuleSet entry');
    }
    if (!['DRAFT', 'VALIDATED', 'PUBLISHED', 'RETIRED'].includes(ruleSet.status)) {
      throw new Error('Invalid RuleSet status');
    }
  }

  const candidates = ruleSets.filter((ruleSet) => {
    if (ruleSet.status !== 'PUBLISHED') return false;
    if (context.ruleSetId !== undefined && ruleSet.id !== context.ruleSetId) return false;
    if (context.ruleSetVersion !== undefined && ruleSet.version !== context.ruleSetVersion) return false;
    return true;
  });

  for (const candidate of candidates) {
    assertRuleSetStructure(candidate);
  }

  const effective = candidates.filter((ruleSet) =>
    isEffectiveOn(ruleSet.effectiveFrom, ruleSet.effectiveTo, context.referenceDate),
  );

  if (effective.length === 0) {
    throw new Error(
      `No published RuleSet for ${context.referenceDate}` +
      (context.ruleSetId ? ` (id: ${context.ruleSetId})` : '') +
      (context.ruleSetVersion ? ` (version: ${context.ruleSetVersion})` : ''),
    );
  }
  if (effective.length > 1) {
    throw new Error(
      `Ambiguous published RuleSets for ${context.referenceDate}: ${effective.map((item) => `${item.id}@${item.version}`).join(', ')}`,
    );
  }

  const ruleSet = effective[0];
  const matchedRules = ruleSet.rules.filter((rule) =>
    isEffectiveOn(rule.validFrom, rule.validTo, context.referenceDate),
  );

  for (const tax of ['IBS', 'CBS'] satisfies TaxCode[]) {
    const matchingTaxRules = matchedRules.filter((rule) => rule.tax === tax);
    if (matchingTaxRules.length > 1) {
      throw new Error(
        `Ambiguous ${tax} rules in RuleSet ${ruleSet.id}@${ruleSet.version} for ${context.referenceDate}: ${matchingTaxRules.map((rule) => rule.id).join(', ')}`,
      );
    }
  }

  const warnings: string[] = [];
  for (const tax of ['IBS', 'CBS'] satisfies TaxCode[]) {
    if (!matchedRules.some((rule) => rule.tax === tax)) {
      warnings.push(`No effective ${tax} rule in RuleSet ${ruleSet.id}@${ruleSet.version} for ${context.referenceDate}`);
    }
  }

  return { ruleSet, matchedRules, warnings };
}

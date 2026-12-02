import { MAX_DECIMAL_INTEGER_DIGITS, MAX_DECIMAL_SCALE, resolveRuleSet, type FiscalOperation, type RoundingMode, type RoundingPolicy, type RuleResolutionContext, type RuleSet, type TaxResult, type TaxRule } from '@rts/domain';

type Scaled = { value: bigint; scale: number };
const DEFAULT_POLICY: RoundingPolicy = { scale: 2, mode: 'HALF_UP' };

function parseDecimal(input: string): Scaled {
  const normalized = input.trim().replace(',', '.');
  if (!/^-?\d+(?:\.\d+)?$/.test(normalized)) throw new Error(`Invalid decimal: ${input}`);
  const unsignedInput = normalized.startsWith('-') ? normalized.slice(1) : normalized;
  const [integerPart, fractionPart = ''] = unsignedInput.split('.');
  if (integerPart.length > MAX_DECIMAL_INTEGER_DIGITS || fractionPart.length > MAX_DECIMAL_SCALE) {
    throw new Error(`Decimal exceeds supported precision (integer digits: ${MAX_DECIMAL_INTEGER_DIGITS}, fractional digits: ${MAX_DECIMAL_SCALE}): ${input}`);
  }
  const negative = normalized.startsWith('-');
  const unsigned = negative ? normalized.slice(1) : normalized;
  const [whole, fraction = ''] = unsigned.split('.');
  return { value: (negative ? -1n : 1n) * (BigInt(whole) * 10n ** BigInt(fraction.length) + BigInt(fraction || '0')), scale: fraction.length };
}

function rescale(value: Scaled, scale: number): bigint {
  if (value.scale === scale) return value.value;
  if (value.scale < scale) return value.value * 10n ** BigInt(scale - value.scale);
  return value.value / 10n ** BigInt(value.scale - scale);
}

function addScaled(left: Scaled, right: Scaled): Scaled {
  const scale = Math.max(left.scale, right.scale);
  return {
    value: rescale(left, scale) + rescale(right, scale),
    scale,
  };
}

function roundScaled(value: bigint, scale: number, target: number, mode: RoundingMode): bigint {
  if (scale <= target) return value * 10n ** BigInt(target - scale);
  const divisor = 10n ** BigInt(scale - target);
  const sign = value < 0n ? -1n : 1n;
  const absolute = value < 0n ? -value : value;
  const quotient = absolute / divisor;
  const remainder = absolute % divisor;
  let roundUp = false;
  if (mode === 'UP') roundUp = remainder !== 0n;
  else if (mode === 'HALF_UP') roundUp = remainder * 2n >= divisor;
  else if (mode === 'HALF_EVEN') roundUp = remainder * 2n > divisor || (remainder * 2n === divisor && quotient % 2n === 1n);
  return sign * (quotient + (roundUp ? 1n : 0n));
}

function format(value: bigint, scale: number): string {
  const sign = value < 0n ? '-' : '';
  const absolute = value < 0n ? -value : value;
  if (scale === 0) return sign + absolute.toString();
  const base = 10n ** BigInt(scale);
  return `${sign}${absolute / base}.${(absolute % base).toString().padStart(scale, '0')}`;
}

function multiply(left: Scaled, right: Scaled): Scaled {
  return { value: left.value * right.value, scale: left.scale + right.scale };
}

function percentageOf(base: Scaled, ratePercent: Scaled): Scaled {
  return { value: base.value * ratePercent.value, scale: base.scale + ratePercent.scale + 2 };
}

function validateRoundingPolicy(policy: RoundingPolicy, ruleId: string): void {
  if (!policy || typeof policy !== 'object' || Array.isArray(policy)) {
    throw new Error(`Invalid rounding policy in rule ${ruleId}`);
  }
  if (!Number.isSafeInteger(policy.scale) || policy.scale < 0 || policy.scale > MAX_DECIMAL_SCALE) {
    throw new Error(`Invalid rounding scale in rule ${ruleId}`);
  }
  if (!['HALF_UP', 'HALF_EVEN', 'DOWN', 'UP'].includes(policy.mode)) {
    throw new Error(`Invalid rounding mode in rule ${ruleId}`);
  }
}

function toMoney(value: Scaled, policy: RoundingPolicy): string {
  return format(roundScaled(value.value, value.scale, policy.scale, policy.mode), policy.scale);
}

function validDate(date: string, field: string): void {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    throw new Error(`Invalid ${field}: ${date}`);
  }

  // Date.parse normalizes impossible calendar dates (for example, February 31)
  // into a date in the following month. Require an exact ISO calendar round-trip.
  const parsed = new Date(`${date}T00:00:00.000Z`);
  if (
    Number.isNaN(parsed.getTime()) ||
    parsed.toISOString().slice(0, 10) !== date
  ) {
    throw new Error(`Invalid ${field}: ${date}`);
  }
}

function validateTaxRules(rules: TaxRule[]): void {
  if (!Array.isArray(rules)) throw new Error('Tax rules must be an array');

  const ids = new Set<string>();
  for (const rule of rules) {
    if (!rule || typeof rule !== 'object') throw new Error('Invalid tax rule');
    if (typeof rule.id !== 'string' || !rule.id.trim()) throw new Error('Tax rule id is required');
    if (ids.has(rule.id)) throw new Error(`Duplicate tax rule id: ${rule.id}`);
    ids.add(rule.id);
    if (rule.tax !== 'IBS' && rule.tax !== 'CBS') throw new Error(`Invalid tax code in rule ${rule.id}`);
    if (typeof rule.source !== 'string' || !rule.source.trim() ||
        typeof rule.version !== 'string' || !rule.version.trim()) {
      throw new Error(`Rule source and version are required: ${rule.id}`);
    }
    validDate(rule.validFrom, `rule ${rule.id}.validFrom`);
    if (rule.validTo !== undefined) {
      validDate(rule.validTo, `rule ${rule.id}.validTo`);
      if (rule.validTo < rule.validFrom) throw new Error(`Invalid rule validity period: ${rule.id}`);
    }
    if (typeof rule.ratePercent !== 'string' ||
        !/^(?:0|[1-9]\d*)(?:\.\d+)?$/.test(rule.ratePercent)) {
      throw new Error(`Invalid ratePercent in rule ${rule.id}: ${String(rule.ratePercent)}`);
    }
    const [rateInteger, rateFraction = ''] = rule.ratePercent.split('.');
    if (rateInteger.length > MAX_DECIMAL_INTEGER_DIGITS || rateFraction.length > MAX_DECIMAL_SCALE) {
      throw new Error(`ratePercent exceeds supported precision in rule ${rule.id}`);
    }
    if (rule.rounding !== undefined) validateRoundingPolicy(rule.rounding, rule.id);
  }
}

function validateFiscalOperation(operation: FiscalOperation): void {
  if (!operation || typeof operation !== 'object' || Array.isArray(operation)) {
    throw new Error('Invalid fiscal operation');
  }
  if (typeof operation.id !== 'string' || !operation.id.trim()) {
    throw new Error('Operation id is required');
  }
  if (typeof operation.issuedAt !== 'string') {
    throw new Error('Operation issue date is required');
  }
  if (operation.currency !== 'BRL') {
    throw new Error('Unsupported operation currency');
  }
  if (typeof operation.grossAmount !== 'string') {
    throw new Error('Operation grossAmount must be a decimal string');
  }
  const grossAmount = parseDecimal(operation.grossAmount);
  if (grossAmount.value < 0n) {
    throw new Error('Negative operation grossAmount');
  }
  if (!Array.isArray(operation.items) || operation.items.length === 0) {
    throw new Error('At least one operation item is required');
  }

  if (operation.amountComponents !== undefined) {
    if (!Array.isArray(operation.amountComponents)) {
      throw new Error('Operation amountComponents must be an array');
    }
    const componentIds = new Set<string>();
    for (const component of operation.amountComponents) {
      if (!component || typeof component !== 'object' || Array.isArray(component)) {
        throw new Error('Invalid operation amount component');
      }
      if (typeof component.id !== 'string' || !component.id.trim()) {
        throw new Error('Operation amount component id is required');
      }
      if (componentIds.has(component.id)) {
        throw new Error(`Duplicate operation amount component id: ${component.id}`);
      }
      componentIds.add(component.id);
      if (!['FREIGHT', 'INSURANCE', 'DISCOUNT', 'OTHER'].includes(component.kind)) {
        throw new Error(`Invalid operation amount component kind: ${component.id}`);
      }
      if (typeof component.amount !== 'string') {
        throw new Error(`Operation amount component amount must be a decimal string: ${component.id}`);
      }
      if (parseDecimal(component.amount).value < 0n) {
        throw new Error(`Negative operation amount component: ${component.id}`);
      }
      if (!['ERP', 'FISCAL_DOCUMENT', 'MANUAL'].includes(component.source)) {
        throw new Error(`Invalid operation amount component source: ${component.id}`);
      }
      if (component.description !== undefined &&
          (typeof component.description !== 'string' || !component.description.trim())) {
        throw new Error(`Invalid operation amount component description: ${component.id}`);
      }
      if (component.sourceReference !== undefined &&
          (typeof component.sourceReference !== 'string' || !component.sourceReference.trim())) {
        throw new Error(`Invalid operation amount component sourceReference: ${component.id}`);
      }
      if (component.allocations !== undefined) {
        if (!Array.isArray(component.allocations) || component.allocations.length === 0) {
          throw new Error(`Invalid item allocations for component: ${component.id}`);
        }
        const operationItemIds = new Set(operation.items
          .filter(item => item && typeof item.id === 'string')
          .map(item => item.id));
        const allocationItemIds = new Set<string>();
        let allocatedTotal: Scaled = { value: 0n, scale: 0 };
        for (const allocation of component.allocations) {
          if (!allocation || typeof allocation !== 'object' ||
              typeof allocation.itemId !== 'string' || !allocation.itemId.trim() ||
              typeof allocation.amount !== 'string') {
            throw new Error(`Invalid item allocation for component: ${component.id}`);
          }
          if (!operationItemIds.has(allocation.itemId)) {
            throw new Error(`Unknown item in component allocation: ${component.id} -> ${allocation.itemId}`);
          }
          if (allocationItemIds.has(allocation.itemId)) {
            throw new Error(`Duplicate item allocation: ${component.id} -> ${allocation.itemId}`);
          }
          allocationItemIds.add(allocation.itemId);
          const allocationAmount = parseDecimal(allocation.amount);
          if (allocationAmount.value < 0n) {
            throw new Error(`Negative item allocation: ${component.id} -> ${allocation.itemId}`);
          }
          allocatedTotal = addScaled(allocatedTotal, allocationAmount);
        }
        const componentAmount = parseDecimal(component.amount);
        const comparisonScale = Math.max(allocatedTotal.scale, componentAmount.scale);
        if (rescale(allocatedTotal, comparisonScale) !== rescale(componentAmount, comparisonScale)) {
          throw new Error(`Component allocations do not equal component amount: ${component.id}`);
        }
      }
    }
  }

  const itemIds = new Set<string>();
  for (const item of operation.items) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      throw new Error('Invalid fiscal operation item');
    }
    if (typeof item.id !== 'string' || !item.id.trim()) {
      throw new Error('Fiscal item id is required');
    }
    if (itemIds.has(item.id)) {
      throw new Error(`Duplicate fiscal item id: ${item.id}`);
    }
    itemIds.add(item.id);
    if (typeof item.description !== 'string' || !item.description.trim()) {
      throw new Error(`Fiscal item description is required: ${item.id}`);
    }
    if (typeof item.quantity !== 'string' || typeof item.unitPrice !== 'string') {
      throw new Error(`Fiscal item quantity and unitPrice must be decimal strings: ${item.id}`);
    }
    if (!item.taxProfile || typeof item.taxProfile !== 'object' ||
        typeof item.taxProfile.regime !== 'string' || !item.taxProfile.regime.trim()) {
      throw new Error(`Fiscal item taxProfile regime is required: ${item.id}`);
    }
    const quantity = parseDecimal(item.quantity);
    const unitPrice = parseDecimal(item.unitPrice);
    if (quantity.value < 0n || unitPrice.value < 0n) {
      throw new Error(`Negative quantity or unit price: ${item.id}`);
    }
  }
}

function applicableRule(rules: TaxRule[], tax: TaxRule['tax'], date: string): TaxRule | undefined {
  const matches = rules.filter(rule => rule.tax === tax && rule.validFrom <= date && (!rule.validTo || date <= rule.validTo));
  if (matches.length > 1) throw new Error(`Ambiguous ${tax} rules for ${date}: ${matches.map(rule => rule.id).join(', ')}`);
  return matches[0];
}

/**
 * Generic scenario calculator only; not an official tax computation engine.
 * It intentionally does not implement CST/cClassTrib, NCM/NBS, tax-location
 * rates, reductions, credits, IS, Simples Nacional or document-specific bases.
 */
export function calculateTax(operation: FiscalOperation, rules: TaxRule[], calculationVersion = '0.3.0'): TaxResult {
  validateFiscalOperation(operation);
  validDate(operation.issuedAt, 'operation.issuedAt');
  validateTaxRules(rules);

  const lineValues = operation.items.map(item => {
    const quantity = parseDecimal(item.quantity);
    const unitPrice = parseDecimal(item.unitPrice);
    return multiply(quantity, unitPrice);
  });
  const baseScale = Math.max(2, ...lineValues.map(value => value.scale));
  const baseValue = lineValues.reduce((sum, value) => sum + rescale(value, baseScale), 0n);
  // Preserve the exact item-derived base through tax calculation.
  // Formatting it at its source scale keeps the reported base auditable and avoids early cent rounding.
  const baseScaled: Scaled = { value: baseValue, scale: baseScale };
  const base = format(baseValue, baseScale);

  const taxes: TaxResult['taxes'] = {
    IBS: { base, ratePercent: '0.00', amount: '0.00' },
    CBS: { base, ratePercent: '0.00', amount: '0.00' }
  };
  const ruleTrace: TaxResult['ruleTrace'] = [];
  let total: Scaled = { value: 0n, scale: 0 };

  for (const tax of ['IBS', 'CBS'] as const) {
    const rule = applicableRule(rules, tax, operation.issuedAt);
    if (!rule) continue;
    const policy = rule.rounding ?? DEFAULT_POLICY;
    validateRoundingPolicy(policy, rule.id);
    const rate = parseDecimal(rule.ratePercent);
    if (rate.value < 0n) throw new Error(`Negative rate is not supported: ${rule.id}`);
    const amount = toMoney(percentageOf(baseScaled, rate), policy);
    taxes[tax] = { base, ratePercent: rule.ratePercent, amount };
    total = addScaled(total, parseDecimal(amount));
    ruleTrace.push({ ruleId: rule.id, tax, source: rule.source, version: rule.version });
  }

  return { operationId: operation.id, calculationVersion, taxes, totalTax: toMoney(total, DEFAULT_POLICY), taxableBase: base, ruleTrace, roundingPolicy: DEFAULT_POLICY };
}


/** Result with the exact published RuleSet identity used by the calculation. */
export interface RuleSetTaxResult extends TaxResult {
  ruleSet: {
    id: string;
    version: string;
  };
  warnings: string[];
}

/**
 * Resolves a single published RuleSet and calculates using only its effective
 * rules. The operation date and resolution date must match so a caller cannot
 * accidentally calculate with a RuleSet selected for another date.
 *
 * This remains a generic IBS/CBS scenario calculation; RuleSet resolution does
 * not imply that the tax model covers every legal classification or tax base.
 */
export function calculateTaxWithRuleSet(
  operation: FiscalOperation,
  ruleSets: RuleSet[],
  context: RuleResolutionContext,
  calculationVersion = '0.4.0',
): RuleSetTaxResult {
  if (operation.issuedAt !== context.referenceDate) {
    throw new Error(
      `Operation date ${operation.issuedAt} does not match RuleSet reference date ${context.referenceDate}`,
    );
  }

  const resolution = resolveRuleSet(ruleSets, context);
  const result = calculateTax(operation, resolution.matchedRules, calculationVersion);

  return {
    ...result,
    ruleSet: {
      id: resolution.ruleSet.id,
      version: resolution.ruleSet.version,
    },
    warnings: resolution.warnings,
  };
}

import type {
  DecimalString,
  FiscalOperation,
  FiscalAmountComponentKind,
} from './types.js';

export type CommercialComponentTreatment = 'ADD' | 'SUBTRACT' | 'EXCLUDE';

/**
 * Explicit commercial reconciliation instructions, keyed by component id.
 * No default treatment is inferred from the component kind.
 */
export interface FiscalAmountCompositionPolicy {
  componentTreatment: Record<string, CommercialComponentTreatment>;
}

export interface FiscalAmountCompositionResult {
  itemSubtotal: DecimalString;
  includedComponentAdjustment: DecimalString;
  excludedComponentsTotal: DecimalString;
  composedCommercialTotal: DecimalString;
  declaredGrossAmount: DecimalString;
  difference: DecimalString;
  reconciled: boolean;
}

interface ScaledDecimal {
  value: bigint;
  scale: number;
}

function parseDecimal(value: string, field: string): ScaledDecimal {
  const normalized = value.trim().replace(',', '.');
  if (!/^-?\d+(?:\.\d+)?$/.test(normalized)) {
    throw new Error(`Invalid decimal in ${field}: ${value}`);
  }
  const negative = normalized.startsWith('-');
  const unsigned = negative ? normalized.slice(1) : normalized;
  const [whole, fraction = ''] = unsigned.split('.');
  return {
    value: (negative ? -1n : 1n) *
      (BigInt(whole) * 10n ** BigInt(fraction.length) + BigInt(fraction || '0')),
    scale: fraction.length,
  };
}

function rescale(value: ScaledDecimal, scale: number): bigint {
  return value.scale === scale
    ? value.value
    : value.value * 10n ** BigInt(scale - value.scale);
}

function format(value: bigint, scale: number): string {
  const sign = value < 0n ? '-' : '';
  const absolute = value < 0n ? -value : value;
  if (scale === 0) return sign + absolute.toString();
  const divisor = 10n ** BigInt(scale);
  return `${sign}${absolute / divisor}.${(absolute % divisor).toString().padStart(scale, '0')}`;
}

function add(left: ScaledDecimal, right: ScaledDecimal): ScaledDecimal {
  const scale = Math.max(left.scale, right.scale);
  return { value: rescale(left, scale) + rescale(right, scale), scale };
}

function multiply(left: ScaledDecimal, right: ScaledDecimal): ScaledDecimal {
  return { value: left.value * right.value, scale: left.scale + right.scale };
}

function kindIsSupported(value: string): value is FiscalAmountComponentKind {
  return ['FREIGHT', 'INSURANCE', 'DISCOUNT', 'OTHER'].includes(value);
}

/**
 * Computes a commercial reconciliation using explicit per-component
 * instructions. It does not determine or modify any tax base.
 */
export function composeFiscalOperationAmounts(
  operation: FiscalOperation,
  policy: FiscalAmountCompositionPolicy,
): FiscalAmountCompositionResult {
  if (!operation || typeof operation !== 'object' || Array.isArray(operation)) {
    throw new Error('Invalid fiscal operation');
  }
  if (!Array.isArray(operation.items) || operation.items.length === 0) {
    throw new Error('At least one operation item is required');
  }
  if (!policy || typeof policy !== 'object' || Array.isArray(policy) ||
      !policy.componentTreatment || typeof policy.componentTreatment !== 'object' ||
      Array.isArray(policy.componentTreatment)) {
    throw new Error('Explicit component treatment policy is required');
  }

  let itemSubtotal: ScaledDecimal = { value: 0n, scale: 0 };
  for (const item of operation.items) {
    if (!item || typeof item !== 'object' ||
        typeof item.quantity !== 'string' || typeof item.unitPrice !== 'string') {
      throw new Error('Invalid fiscal operation item for amount composition');
    }
    const quantity = parseDecimal(item.quantity, `item ${item.id}.quantity`);
    const unitPrice = parseDecimal(item.unitPrice, `item ${item.id}.unitPrice`);
    if (quantity.value < 0n || unitPrice.value < 0n) {
      throw new Error(`Negative quantity or unit price: ${item.id}`);
    }
    itemSubtotal = add(itemSubtotal, multiply(quantity, unitPrice));
  }

  const components = operation.amountComponents ?? [];
  const knownIds = new Set<string>();
  let includedAdjustment: ScaledDecimal = { value: 0n, scale: 0 };
  let excludedTotal: ScaledDecimal = { value: 0n, scale: 0 };

  for (const component of components) {
    if (!component || typeof component !== 'object' ||
        typeof component.id !== 'string' || !component.id.trim()) {
      throw new Error('Invalid operation amount component');
    }
    if (knownIds.has(component.id)) {
      throw new Error(`Duplicate operation amount component id: ${component.id}`);
    }
    knownIds.add(component.id);
    if (!kindIsSupported(component.kind)) {
      throw new Error(`Invalid operation amount component kind: ${component.id}`);
    }
    if (typeof component.amount !== 'string') {
      throw new Error(`Invalid amount component decimal: ${component.id}`);
    }
    const amount = parseDecimal(component.amount, `component ${component.id}.amount`);
    if (amount.value < 0n) {
      throw new Error(`Negative operation amount component: ${component.id}`);
    }

    const treatment = policy.componentTreatment[component.id];
    if (!['ADD', 'SUBTRACT', 'EXCLUDE'].includes(treatment)) {
      throw new Error(`Missing or invalid commercial treatment for component: ${component.id}`);
    }
    if (treatment === 'EXCLUDE') {
      excludedTotal = add(excludedTotal, amount);
    } else {
      includedAdjustment = add(includedAdjustment, {
        value: treatment === 'SUBTRACT' ? -amount.value : amount.value,
        scale: amount.scale,
      });
    }
  }

  for (const componentId of Object.keys(policy.componentTreatment)) {
    if (!knownIds.has(componentId)) {
      throw new Error(`Commercial treatment references unknown component: ${componentId}`);
    }
  }

  const composed = add(itemSubtotal, includedAdjustment);
  const declared = parseDecimal(operation.grossAmount, 'operation.grossAmount');
  const difference = add(composed, { value: -declared.value, scale: declared.scale });
  const scale = Math.max(
    itemSubtotal.scale,
    includedAdjustment.scale,
    excludedTotal.scale,
    composed.scale,
    declared.scale,
    difference.scale,
  );

  return {
    itemSubtotal: format(rescale(itemSubtotal, scale), scale),
    includedComponentAdjustment: format(rescale(includedAdjustment, scale), scale),
    excludedComponentsTotal: format(rescale(excludedTotal, scale), scale),
    composedCommercialTotal: format(rescale(composed, scale), scale),
    declaredGrossAmount: format(rescale(declared, scale), scale),
    difference: format(rescale(difference, scale), scale),
    reconciled: difference.value === 0n,
  };
}

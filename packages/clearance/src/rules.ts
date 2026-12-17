/**
 * Rule sets: jurisdiction-specific legal limits plus screening policy.
 */
import { lbToKg } from './units.js';

export interface RuleSet {
  id: string;
  name: string;
  description: string;
  /** Legal limits that apply to implements of husbandry on every bridge. */
  implementOfHusbandry?: {
    maxAxleKg?: number;
    maxGrossKg?: number;
  };
  /** Total spare width (both sides together) below which a crossing is flagged, metres. */
  widthMarginM: number;
  /** Spare height below which a crossing is flagged, metres. */
  heightMarginM: number;
  /** Capacity ÷ demand below this (but ≥ 1) is a caution rather than a pass. */
  cautionRatio: number;
  /** What to do with a structure that has no load rating and no posted limit. */
  unknownCapacity: 'caution' | 'fail';
  /** Apply the rating vehicle's dynamic allowance to the machine too (recommended). */
  dynamicAllowance: boolean;
  source?: { title: string; url: string };
}

/** Postings and load ratings only. */
export const GENERIC_RULES: RuleSet = {
  id: 'generic',
  name: 'Postings and load ratings',
  description:
    'Checks closures, posted limits, the National Bridge Inventory load rating, width and height. No state-specific implement limits.',
  widthMarginM: 0.3,
  heightMarginM: 0.15,
  cautionRatio: 1.1,
  unknownCapacity: 'caution',
  dynamicAllowance: true,
};

/**
 * Iowa: implements of husbandry may put at most 20,000 lb on any one axle and
 * 80,000 lb in all on a bridge, in addition to any posting or embargo.
 */
export const IOWA_IOH_RULES: RuleSet = {
  ...GENERIC_RULES,
  id: 'us-ia',
  name: 'Iowa implements of husbandry',
  description:
    'Everything in “Postings and load ratings”, plus Iowa’s limit for farm implements on bridges: 20,000 lb per axle and 80,000 lb gross.',
  implementOfHusbandry: {
    maxAxleKg: lbToKg(20000),
    maxGrossKg: lbToKg(80000),
  },
  source: {
    title: 'Iowa DOT, Implements of husbandry and bridges (brochure 778)',
    url: 'https://iowadot.gov/pdf_files/778.pdf',
  },
};

/** Strict screening: anything unrated blocks the crossing. */
export const STRICT_RULES: RuleSet = {
  ...GENERIC_RULES,
  id: 'strict',
  name: 'Strict (unknown capacity fails)',
  description:
    'Like “Postings and load ratings”, but a structure without a load rating or posting is treated as failing, and the caution band is wider.',
  cautionRatio: 1.25,
  unknownCapacity: 'fail',
};

export const RULESETS: readonly RuleSet[] = [GENERIC_RULES, IOWA_IOH_RULES, STRICT_RULES];

/** Look up a rule set by id (falls back to {@link GENERIC_RULES}). */
export function getRuleSet(id: string | undefined): RuleSet {
  return RULESETS.find((r) => r.id === id) ?? GENERIC_RULES;
}

/** Suggested rule set for a jurisdiction code such as "US-IA". */
export function ruleSetForJurisdiction(jurisdiction: string | undefined): RuleSet {
  if (jurisdiction?.toUpperCase() === 'US-IA') return IOWA_IOH_RULES;
  return GENERIC_RULES;
}

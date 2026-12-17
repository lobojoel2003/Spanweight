/**
 * A structure (bridge, culvert or restricted road segment) as the clearance
 * check sees it: legal status, posted limits, load rating and geometry.
 */
import type { RatingVehicle } from './loadEffects.js';

export type StructureStatus =
  /** Open, no restriction. */
  | 'open'
  /** Posted for load. */
  | 'posted'
  /** Posted for another load-capacity restriction (speed, one vehicle at a time). */
  | 'restricted'
  /** Closed to all traffic. */
  | 'closed'
  /** New structure, not yet open. */
  | 'not-open'
  /** Open only because of temporary shoring. */
  | 'shored'
  /** Temporary structure. */
  | 'temporary'
  /** Posting recommended but not legally implemented. */
  | 'posting-recommended'
  | 'unknown';

/** Posted (signed) or embargoed limits, kilograms. Any may be absent. */
export interface Posting {
  /** Gross limit for any vehicle. */
  grossKg?: number;
  /** Gross limit for single-unit vehicles. */
  singleUnitKg?: number;
  /** Gross limit for combinations (tractor + trailer / cart). */
  combinationKg?: number;
  /** Limit per single axle. */
  axleKg?: number;
  /** Limit per tandem axle group. */
  tandemKg?: number;
  /** Where the limit came from, e.g. "Posted sign (OSM maxweight)" or "County embargo". */
  source?: string;
  note?: string;
}

/** A load rating, expressed as a rating factor of a reference vehicle. */
export interface LoadRating {
  /** Operating rating factor: maximum permissible occasional load ÷ reference vehicle. */
  operatingFactor?: number;
  /** Inventory rating factor: load that can be carried indefinitely ÷ reference vehicle. */
  inventoryFactor?: number;
  vehicle: RatingVehicle;
  /** Rating method description, e.g. "Load Factor (metric tons)". */
  method?: string;
  source?: string;
  /** True for structures under deep fill where live load is not significant (NBI 99.9). */
  noLiveLoadLimit?: boolean;
}

export type StructureKind = 'bridge' | 'culvert' | 'road';

export interface Structure {
  id: string;
  name?: string;
  kind?: StructureKind;
  status?: StructureStatus;
  posting?: Posting;
  rating?: LoadRating;
  /** Longest span, metres (NBI item 48). Unknown spans are screened over a range. */
  spanM?: number;
  /** Total structure length, metres (NBI item 49). */
  lengthM?: number;
  /** Usable width between curbs or rails, metres (NBI item 51). */
  roadwayWidthM?: number;
  /** Minimum vertical clearance over the roadway, metres (NBI item 53). */
  verticalClearanceM?: number;
  /** NBI item 70 bridge posting evaluation, 0 (well below legal) to 5 (at or above legal). */
  postingEvaluation?: number;
  /** Free-text notices (e.g. from the county engineer) that make a crossing a caution. */
  notices?: string[];
}

export const STATUS_LABELS: Record<StructureStatus, string> = {
  open: 'Open, no restriction',
  posted: 'Posted for load',
  restricted: 'Posted for other load-capacity restriction',
  closed: 'Closed to all traffic',
  'not-open': 'New structure, not yet open',
  shored: 'Open only with temporary shoring',
  temporary: 'Temporary structure',
  'posting-recommended': 'Load posting recommended, not legally in force',
  unknown: 'Status unknown',
};

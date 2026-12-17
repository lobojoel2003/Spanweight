/**
 * Machine profiles: a farm machine (or machine combination) described by its
 * axles, empty and loaded, in one or more configurations such as
 * "header mounted" or "header on transport cart".
 */

/**
 * `implement` = implement of husbandry (tractor, cart, combine, sprayer...).
 * `truck` = a road vehicle such as a semi with a grain trailer.
 */
export type MachineClass = 'implement' | 'truck';

export type MachineKind = 'tractor-cart' | 'combine' | 'truck' | 'sprayer' | 'tanker' | 'other';

export interface AxleSpec {
  /** Human label, e.g. "Tractor rear" or "Cart". */
  label?: string;
  /** Distance behind the front axle of the combination, metres. First axle = 0. */
  positionM: number;
  /** Axle load with the machine empty, kilograms. */
  emptyKg: number;
  /** Axle load with the machine fully loaded, kilograms. */
  loadedKg: number;
}

export interface MachineConfiguration {
  id: string;
  label: string;
  /** Widest point in this configuration, metres. */
  widthM: number;
  /** Tallest point in transport, metres. */
  heightM?: number;
  /** Overall length, metres. */
  lengthM?: number;
  axles: AxleSpec[];
}

export interface Payload {
  /** Capacity in `unit`, e.g. 875 (bushels). */
  capacity: number;
  unit: 'bu' | 'gal' | 'kg' | 'lb';
  /** Mass of one unit of payload, kilograms (e.g. 25.4 kg per bushel of corn). */
  massPerUnitKg: number;
  /** What is carried, e.g. "corn". */
  material?: string;
}

export interface MachineProfile {
  id: string;
  name: string;
  description?: string;
  class: MachineClass;
  kind?: MachineKind;
  /** Top travel speed on the road, km/h. */
  maxSpeedKmh?: number;
  payload?: Payload;
  configurations: MachineConfiguration[];
}

/** `empty`, `loaded`, or a fraction of the full load between 0 and 1. */
export type LoadLevel = 'empty' | 'loaded' | number;

export interface ResolvedAxle {
  label: string;
  positionM: number;
  massKg: number;
}

/** A machine in one configuration at one load level: what a bridge actually sees. */
export interface ResolvedMachine {
  profileId: string;
  name: string;
  class: MachineClass;
  configurationId: string;
  configurationLabel: string;
  /** 0 = empty, 1 = fully loaded. */
  loadFraction: number;
  axles: ResolvedAxle[];
  grossKg: number;
  maxAxleKg: number;
  widthM: number;
  heightM?: number;
  lengthM: number;
  /** Distance from first to last axle, metres. */
  axleSpreadM: number;
  /** Payload carried, in the profile's payload unit, if a payload is defined. */
  payloadAmount?: number;
}

export function loadFractionOf(load: LoadLevel): number {
  if (load === 'empty') return 0;
  if (load === 'loaded') return 1;
  if (!Number.isFinite(load)) return 0;
  return Math.min(1, Math.max(0, load));
}

export function findConfiguration(
  profile: MachineProfile,
  configurationId?: string,
): MachineConfiguration {
  const config =
    (configurationId && profile.configurations.find((c) => c.id === configurationId)) ||
    profile.configurations[0];
  if (!config) throw new Error(`Machine profile "${profile.id}" has no configurations`);
  return config;
}

/** Resolve a profile, configuration and load level into concrete axle loads. */
export function resolveMachine(
  profile: MachineProfile,
  configurationId?: string,
  load: LoadLevel = 'empty',
): ResolvedMachine {
  const config = findConfiguration(profile, configurationId);
  const f = loadFractionOf(load);
  const sorted = [...config.axles].sort((a, b) => a.positionM - b.positionM);
  const first = sorted[0]?.positionM ?? 0;
  const axles: ResolvedAxle[] = sorted.map((a, i) => ({
    label: a.label ?? `Axle ${i + 1}`,
    positionM: a.positionM - first,
    massKg: a.emptyKg + (a.loadedKg - a.emptyKg) * f,
  }));
  const grossKg = axles.reduce((sum, a) => sum + a.massKg, 0);
  const maxAxleKg = axles.reduce((max, a) => Math.max(max, a.massKg), 0);
  const axleSpreadM = axles.length ? (axles[axles.length - 1]?.positionM ?? 0) : 0;
  const resolved: ResolvedMachine = {
    profileId: profile.id,
    name: profile.name,
    class: profile.class,
    configurationId: config.id,
    configurationLabel: config.label,
    loadFraction: f,
    axles,
    grossKg,
    maxAxleKg,
    widthM: config.widthM,
    lengthM: config.lengthM ?? axleSpreadM + 2,
    axleSpreadM,
  };
  if (config.heightM !== undefined) resolved.heightM = config.heightM;
  if (profile.payload) resolved.payloadAmount = profile.payload.capacity * f;
  return resolved;
}

/**
 * Group axles into tandem / tridem groups: consecutive axles closer than
 * 96 in (2.44 m) act as one group, as in US federal size and weight practice.
 */
export function axleGroups(
  machine: Pick<ResolvedMachine, 'axles'>,
  maxSpacingM = 2.44,
): ResolvedAxle[][] {
  const groups: ResolvedAxle[][] = [];
  let current: ResolvedAxle[] = [];
  for (const axle of machine.axles) {
    const prev = current[current.length - 1];
    if (prev && axle.positionM - prev.positionM <= maxSpacingM) current.push(axle);
    else {
      if (current.length) groups.push(current);
      current = [axle];
    }
  }
  if (current.length) groups.push(current);
  return groups;
}

/** Return a list of human-readable problems with a profile; empty when valid. */
export function validateProfile(profile: MachineProfile): string[] {
  const errors: string[] = [];
  if (!profile.id?.trim()) errors.push('Profile needs an id.');
  if (!profile.name?.trim()) errors.push('Profile needs a name.');
  if (profile.class !== 'implement' && profile.class !== 'truck')
    errors.push('Class must be "implement" or "truck".');
  if (!profile.configurations?.length) errors.push('Profile needs at least one configuration.');
  const ids = new Set<string>();
  for (const config of profile.configurations ?? []) {
    const where = `Configuration "${config.label || config.id}"`;
    if (!config.id) errors.push(`${where} needs an id.`);
    if (ids.has(config.id)) errors.push(`${where} repeats id "${config.id}".`);
    ids.add(config.id);
    if (!(config.widthM > 0) || config.widthM > 30)
      errors.push(`${where}: width must be between 0 and 30 m.`);
    if (config.heightM !== undefined && (!(config.heightM > 0) || config.heightM > 10))
      errors.push(`${where}: height must be between 0 and 10 m.`);
    if (!config.axles?.length) errors.push(`${where} needs at least one axle.`);
    for (const [i, axle] of (config.axles ?? []).entries()) {
      const a = `${where}, axle ${i + 1}`;
      if (!Number.isFinite(axle.positionM) || axle.positionM < 0 || axle.positionM > 60)
        errors.push(`${a}: position must be between 0 and 60 m.`);
      if (!(axle.emptyKg >= 0)) errors.push(`${a}: empty load must be zero or more.`);
      if (!(axle.loadedKg >= 0)) errors.push(`${a}: loaded load must be zero or more.`);
      if (axle.loadedKg < axle.emptyKg)
        errors.push(`${a}: loaded load cannot be less than empty load.`);
    }
  }
  if (profile.payload) {
    if (!(profile.payload.capacity > 0)) errors.push('Payload capacity must be positive.');
    if (!(profile.payload.massPerUnitKg > 0)) errors.push('Payload unit mass must be positive.');
  }
  return errors;
}

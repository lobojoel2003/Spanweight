/**
 * Example machine profiles with typical published-class weights. They are
 * starting points: weigh your own machines and edit the numbers.
 */
import type { MachineProfile } from './machine.js';
import { lbToKg, ftToM } from './units.js';

const lb = (v: number) => Math.round(lbToKg(v));
const ft = (v: number) => Math.round(ftToM(v) * 100) / 100;
/** Shelled corn at the standard 56 lb per bushel. */
const CORN_BU_KG = lbToKg(56);

export const TRACTOR_GRAIN_CART: MachineProfile = {
  id: 'tractor-cart-875',
  name: 'Tractor + 875 bu grain cart',
  description:
    'MFWD row-crop tractor pulling a single-axle 875-bushel grain cart. A loaded cart of this size weighs about 68,700 lb on its own.',
  class: 'implement',
  kind: 'tractor-cart',
  maxSpeedKmh: 40,
  payload: { capacity: 875, unit: 'bu', massPerUnitKg: CORN_BU_KG, material: 'corn' },
  configurations: [
    {
      id: 'standard',
      label: 'Transport',
      widthM: ft(12),
      heightM: ft(13),
      lengthM: ft(44),
      axles: [
        { label: 'Tractor front', positionM: 0, emptyKg: lb(12000), loadedKg: lb(12000) },
        { label: 'Tractor rear', positionM: 3.0, emptyKg: lb(19500), loadedKg: lb(26000) },
        { label: 'Cart', positionM: 8.6, emptyKg: lb(17700), loadedKg: lb(60700) },
      ],
    },
  ],
};

export const COMBINE_40FT: MachineProfile = {
  id: 'combine-40ft',
  name: 'Combine + 40 ft header',
  description:
    'Class 8 combine with a 40 ft draper. Travel with the header mounted, or on its transport cart behind the combine.',
  class: 'implement',
  kind: 'combine',
  maxSpeedKmh: 30,
  payload: { capacity: 400, unit: 'bu', massPerUnitKg: CORN_BU_KG, material: 'corn' },
  configurations: [
    {
      id: 'header-cart',
      label: 'Header on cart',
      widthM: ft(13),
      heightM: ft(13),
      lengthM: ft(72),
      axles: [
        { label: 'Combine front', positionM: 0, emptyKg: lb(24000), loadedKg: lb(40800) },
        { label: 'Combine rear', positionM: 3.9, emptyKg: lb(10500), loadedKg: lb(16100) },
        { label: 'Header cart front', positionM: 10.0, emptyKg: lb(5500), loadedKg: lb(5500) },
        { label: 'Header cart rear', positionM: 18.5, emptyKg: lb(5500), loadedKg: lb(5500) },
      ],
    },
    {
      id: 'header-on',
      label: 'Header mounted',
      widthM: ft(40),
      heightM: ft(13),
      lengthM: ft(38),
      axles: [
        { label: 'Combine front', positionM: 0, emptyKg: lb(33000), loadedKg: lb(49800) },
        { label: 'Combine rear', positionM: 3.9, emptyKg: lb(9000), loadedKg: lb(14600) },
      ],
    },
  ],
};

export const SEMI_GRAIN_TRAILER: MachineProfile = {
  id: 'semi-grain',
  name: 'Semi + grain trailer',
  description: 'Five-axle tractor-trailer at the 80,000 lb federal gross limit when loaded.',
  class: 'truck',
  kind: 'truck',
  maxSpeedKmh: 88,
  payload: { capacity: 785, unit: 'bu', massPerUnitKg: CORN_BU_KG, material: 'corn' },
  configurations: [
    {
      id: 'standard',
      label: 'Road',
      widthM: ft(8.5),
      heightM: ft(13.5),
      lengthM: ft(70),
      axles: [
        { label: 'Steer', positionM: 0, emptyKg: lb(12000), loadedKg: lb(12000) },
        { label: 'Drive 1', positionM: 5.2, emptyKg: lb(8000), loadedKg: lb(17000) },
        { label: 'Drive 2', positionM: 6.5, emptyKg: lb(8000), loadedKg: lb(17000) },
        { label: 'Trailer 1', positionM: 16.5, emptyKg: lb(4000), loadedKg: lb(17000) },
        { label: 'Trailer 2', positionM: 17.8, emptyKg: lb(4000), loadedKg: lb(17000) },
      ],
    },
  ],
};

export const SPRAYER_1200: MachineProfile = {
  id: 'sprayer-1200',
  name: 'Self-propelled sprayer, 1,200 gal',
  description: 'Self-propelled sprayer with a 120 ft boom folded for transport.',
  class: 'implement',
  kind: 'sprayer',
  maxSpeedKmh: 48,
  payload: { capacity: 1200, unit: 'gal', massPerUnitKg: lbToKg(8.34), material: 'water' },
  configurations: [
    {
      id: 'standard',
      label: 'Boom folded',
      widthM: ft(12),
      heightM: ft(13),
      lengthM: ft(30),
      axles: [
        { label: 'Front', positionM: 0, emptyKg: lb(14000), loadedKg: lb(19000) },
        { label: 'Rear', positionM: 4.2, emptyKg: lb(16000), loadedKg: lb(21000) },
      ],
    },
  ],
};

export const MANURE_TANKER: MachineProfile = {
  id: 'tanker-9500',
  name: '4WD tractor + 9,500 gal tanker',
  description: 'Four-wheel-drive tractor pulling a tandem-axle 9,500 gallon liquid manure tanker.',
  class: 'implement',
  kind: 'tanker',
  maxSpeedKmh: 40,
  payload: { capacity: 9500, unit: 'gal', massPerUnitKg: lbToKg(8.5), material: 'liquid manure' },
  configurations: [
    {
      id: 'standard',
      label: 'Transport',
      widthM: ft(12.5),
      heightM: ft(12),
      lengthM: ft(51),
      axles: [
        { label: 'Tractor front', positionM: 0, emptyKg: lb(15000), loadedKg: lb(15000) },
        { label: 'Tractor rear', positionM: 3.6, emptyKg: lb(19000), loadedKg: lb(29000) },
        { label: 'Tanker 1', positionM: 9.2, emptyKg: lb(11000), loadedKg: lb(46375) },
        { label: 'Tanker 2', positionM: 10.8, emptyKg: lb(11000), loadedKg: lb(46375) },
      ],
    },
  ],
};

export const PRESET_MACHINES: readonly MachineProfile[] = [
  TRACTOR_GRAIN_CART,
  COMBINE_40FT,
  SEMI_GRAIN_TRAILER,
  SPRAYER_1200,
  MANURE_TANKER,
];

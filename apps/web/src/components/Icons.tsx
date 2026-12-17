import type { MachineKind } from '@spanweight/clearance';
import type { JSX } from 'preact';

type IconName =
  | 'bridge'
  | 'route'
  | 'swap'
  | 'share'
  | 'settings'
  | 'info'
  | 'layers'
  | 'plus'
  | 'trash'
  | 'edit'
  | 'download'
  | 'upload'
  | 'close'
  | 'check'
  | 'alert'
  | 'block'
  | 'offline'
  | 'crosshair'
  | 'chevron'
  | 'flag'
  | 'pin'
  | 'moon'
  | 'sun'
  | 'shield'
  | 'copy'
  | 'map'
  | 'machine';

const PATHS: Record<IconName, string> = {
  bridge: 'M2 15h20M4 15v4M20 15v4M8 15v4M16 15v4M3 15c3-6 15-6 18 0',
  route:
    'M6 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4ZM18 9a2 2 0 1 0 0-4 2 2 0 0 0 0 4ZM6 15V9a4 4 0 0 1 4-4h2M18 9v6a4 4 0 0 1-4 4h-2',
  swap: 'M7 4v16M7 4 3 8M7 4l4 4M17 20V4M17 20l-4-4M17 20l4-4',
  share: 'M4 12v7a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-7M16 6l-4-4-4 4M12 2v13',
  settings:
    'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z',
  info: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20ZM12 16v-4M12 8h.01',
  layers: 'm12 2 10 5-10 5L2 7l10-5ZM2 17l10 5 10-5M2 12l10 5 10-5',
  plus: 'M12 5v14M5 12h14',
  trash: 'M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6M10 11v6M14 11v6',
  edit: 'M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z',
  download: 'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3',
  upload: 'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 8l-5-5-5 5M12 3v12',
  close: 'M18 6 6 18M6 6l12 12',
  check: 'M20 6 9 17l-5-5',
  alert:
    'M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0ZM12 9v4M12 17h.01',
  block: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20ZM4.9 4.9l14.2 14.2',
  offline:
    'M2 2l20 20M8.5 16.4a5 5 0 0 1 7 0M2 8.8a15 15 0 0 1 4.2-2.7M10.7 5.1A15 15 0 0 1 22 8.8M5 12.9a10 10 0 0 1 5.2-2.8M16.8 10.7a10 10 0 0 1 2.2 2.2M12 20h.01',
  crosshair: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20ZM22 12h-4M6 12H2M12 6V2M12 22v-4',
  chevron: 'm9 18 6-6-6-6',
  flag: 'M4 22V4M4 4h13l-2 4 2 4H4',
  pin: 'M12 22s-7-6.2-7-12a7 7 0 1 1 14 0c0 5.8-7 12-7 12ZM12 12a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z',
  moon: 'M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8Z',
  sun: 'M12 17a5 5 0 1 0 0-10 5 5 0 0 0 0 10ZM12 1v2M12 21v2M4.2 4.2l1.4 1.4M18.4 18.4l1.4 1.4M1 12h2M21 12h2M4.2 19.8l1.4-1.4M18.4 5.6l1.4-1.4',
  shield: 'M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z',
  copy: 'M9 9h11v11H9zM5 15H4V4h11v1',
  map: 'M9 4 3 6v14l6-2 6 2 6-2V4l-6 2-6-2ZM9 4v14M15 6v14',
  machine: 'M3 17h18M5 17V9h7l2 4h5v4M8 9V6h3',
};

export function Icon({
  name,
  size = 18,
  title,
}: {
  name: IconName;
  size?: number;
  title?: string;
}) {
  return (
    <svg
      class="icon"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width="2"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden={title ? undefined : 'true'}
      role={title ? 'img' : undefined}
    >
      {title && <title>{title}</title>}
      <path d={PATHS[name]} />
    </svg>
  );
}

const wheel = (cx: number, cy: number, r: number) => (
  <>
    <circle cx={cx} cy={cy} r={r} />
    <circle cx={cx} cy={cy} r={r * 0.42} class="hub" />
  </>
);

const SILHOUETTES: Record<MachineKind, () => JSX.Element> = {
  'tractor-cart': () => (
    <>
      <path d="M8 20h14v-8h-3l-2-7H11v7H8z" />
      <rect x="12.5" y="6.5" width="3.5" height="4.5" rx="0.6" class="glass" />
      <path d="M22 22h8" class="line" />
      <path d="M30 9h26l-4 13H34z" />
      <path d="M53 9l7-6" class="line" />
      {wheel(12, 22.5, 3)}
      {wheel(19.5, 21.5, 4.6)}
      {wheel(43, 23, 4.2)}
    </>
  ),
  combine: () => (
    <>
      <path d="M2 18h9l2-4h5V6h8v-2h10v4h12l4 6v6H12z" />
      <rect x="18.5" y="7" width="6" height="6" rx="0.6" class="glass" />
      <path d="M2 18v4h10v-4" />
      <path d="M48 8l10-4" class="line" />
      {wheel(22, 22, 5)}
      {wheel(46, 23, 3.4)}
    </>
  ),
  truck: () => (
    <>
      <path d="M3 21V11l4-5h8v15z" />
      <rect x="7" y="8" width="5" height="4" rx="0.5" class="glass" />
      <path d="M17 8h43v9l-4 4H20l-3-4z" />
      {wheel(8, 23, 3)}
      {wheel(16, 23, 3)}
      {wheel(22, 23, 3)}
      {wheel(48, 23, 3)}
      {wheel(55, 23, 3)}
    </>
  ),
  sprayer: () => (
    <>
      <path d="M6 17h48v-6H34V5h-9v6H6z" />
      <rect x="27" y="6.5" width="5" height="4" rx="0.5" class="glass" />
      <ellipse cx="44" cy="11" rx="9" ry="3.6" class="tank" />
      <path d="M4 9h12M4 9v8" class="line" />
      {wheel(14, 21.5, 4.4)}
      {wheel(46, 21.5, 4.4)}
    </>
  ),
  tanker: () => (
    <>
      <path d="M4 20h13v-8h-3l-2-6H8v6H4z" />
      <rect x="8.5" y="7" width="3" height="4" rx="0.5" class="glass" />
      <path d="M17 21h6" class="line" />
      <rect x="23" y="7" width="35" height="12" rx="6" />
      {wheel(8, 22.5, 2.6)}
      {wheel(14.5, 21.5, 4.2)}
      {wheel(40, 23, 3.4)}
      {wheel(48, 23, 3.4)}
    </>
  ),
  other: () => (
    <>
      <path d="M6 19h40V9H6z" />
      {wheel(14, 22, 4)}
      {wheel(38, 22, 4)}
    </>
  ),
};

export function MachineSilhouette({
  kind,
  label,
}: {
  kind?: MachineKind | undefined;
  label?: string;
}) {
  const draw = SILHOUETTES[kind ?? 'other'] ?? SILHOUETTES.other;
  return (
    <svg class="silhouette" viewBox="0 0 62 28" aria-hidden="true" data-label={label}>
      {draw()}
    </svg>
  );
}

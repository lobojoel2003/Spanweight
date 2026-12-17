import type { RegionPlace } from '@spanweight/router';
import type { TripPoint } from '../lib/share';
import type { PickMode } from '../map/MapView';
import { Icon } from './Icons';
import { Card } from './ui';

const GROUPS: { label: string; kinds: RegionPlace['kind'][] }[] = [
  { label: 'Fields', kinds: ['field'] },
  { label: 'Bins and elevators', kinds: ['bin', 'elevator'] },
  { label: 'Farmsteads and towns', kinds: ['farmstead', 'town', 'other'] },
];

export function pointLabel(p: TripPoint | undefined, places: RegionPlace[]): string {
  if (!p) return '';
  if (p.kind === 'place') return places.find((x) => x.id === p.id)?.name ?? 'Unknown place';
  return `Map point ${p.lat.toFixed(4)}, ${p.lon.toFixed(4)}`;
}

function PointSelect({
  id,
  label,
  value,
  places,
  picking,
  onChange,
  onPick,
}: {
  id: 'from' | 'to';
  label: string;
  value: TripPoint | undefined;
  places: RegionPlace[];
  picking: boolean;
  onChange(p: TripPoint | undefined): void;
  onPick(): void;
}) {
  const selectValue = value?.kind === 'place' ? value.id : value ? '__point' : '';
  return (
    <div class="trip-row">
      <span class={`trip-dot trip-dot--${id}`} aria-hidden="true">
        {id === 'from' ? 'A' : 'B'}
      </span>
      <label class="sr-only" for={`trip-${id}`}>
        {label}
      </label>
      <select
        id={`trip-${id}`}
        data-testid={`trip-${id}`}
        value={selectValue}
        onChange={(e) => {
          const v = (e.currentTarget as HTMLSelectElement).value;
          if (v === '') onChange(undefined);
          else if (v !== '__point') onChange({ kind: 'place', id: v });
        }}
      >
        <option value="">{label}…</option>
        {value?.kind === 'point' && <option value="__point">{pointLabel(value, places)}</option>}
        {GROUPS.map((g) => {
          const items = places.filter((p) => g.kinds.includes(p.kind));
          if (!items.length) return null;
          return (
            <optgroup label={g.label}>
              {items.map((p) => (
                <option value={p.id}>{p.name}</option>
              ))}
            </optgroup>
          );
        })}
      </select>
      <button
        type="button"
        class={picking ? 'icon-btn is-active' : 'icon-btn'}
        aria-pressed={picking}
        aria-label={`Pick ${id === 'from' ? 'start' : 'destination'} on the map`}
        title="Pick on the map"
        onClick={onPick}
        data-testid={`pick-${id}`}
      >
        <Icon name="crosshair" />
      </button>
    </div>
  );
}

export function TripCard({
  from,
  to,
  places,
  pickMode,
  onFrom,
  onTo,
  onSwap,
  onPick,
}: {
  from: TripPoint | undefined;
  to: TripPoint | undefined;
  places: RegionPlace[];
  pickMode: PickMode;
  onFrom(p: TripPoint | undefined): void;
  onTo(p: TripPoint | undefined): void;
  onSwap(): void;
  onPick(mode: PickMode): void;
}) {
  return (
    <Card
      title="Trip"
      actions={
        <button
          type="button"
          class="icon-btn"
          aria-label="Swap start and destination"
          title="Swap"
          onClick={onSwap}
          disabled={!from && !to}
        >
          <Icon name="swap" />
        </button>
      }
    >
      <div class="trip">
        <PointSelect
          id="from"
          label="From field or place"
          value={from}
          places={places}
          picking={pickMode === 'from'}
          onChange={onFrom}
          onPick={() => onPick(pickMode === 'from' ? null : 'from')}
        />
        <PointSelect
          id="to"
          label="To bin site or elevator"
          value={to}
          places={places}
          picking={pickMode === 'to'}
          onChange={onTo}
          onPick={() => onPick(pickMode === 'to' ? null : 'to')}
        />
      </div>
      {(pickMode === 'from' || pickMode === 'to') && (
        <p class="hint hint--live" role="status">
          Tap the map where the machine {pickMode === 'from' ? 'starts (a field gate)' : 'is going'}
          .
        </p>
      )}
    </Card>
  );
}

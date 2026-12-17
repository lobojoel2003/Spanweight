import {
  formatLength,
  formatMass,
  type MachineProfile,
  type ResolvedMachine,
  type UnitSystem,
} from '@spanweight/clearance';
import { formatPayload } from '../lib/format';
import { Icon, MachineSilhouette } from './Icons';
import { Card, Segmented } from './ui';

export type LoadMode = 'empty' | 'partial' | 'loaded';

export function loadMode(load: number): LoadMode {
  return load <= 0 ? 'empty' : load >= 1 ? 'loaded' : 'partial';
}

export function loadLabel(profile: MachineProfile, load: number): string {
  if (load <= 0) return 'empty';
  if (load >= 1) return 'loaded';
  const pct = `${Math.round(load * 100)}%`;
  return profile.payload
    ? `${pct} (${formatPayload(load * profile.payload.capacity, profile.payload.unit)})`
    : pct;
}

export function MachineCard({
  profile,
  machine,
  configId,
  load,
  units,
  onConfig,
  onLoad,
  onChange,
}: {
  profile: MachineProfile;
  machine: ResolvedMachine;
  configId: string;
  load: number;
  units: UnitSystem;
  onConfig(id: string): void;
  onLoad(load: number): void;
  onChange(): void;
}) {
  const mode = loadMode(load);
  return (
    <Card
      class="machine-card"
      title="Machine"
      actions={
        <button
          type="button"
          class="btn btn--ghost btn--sm"
          onClick={onChange}
          data-testid="change-machine"
        >
          Change
        </button>
      }
    >
      <div class="machine-card__summary">
        <MachineSilhouette kind={profile.kind} label={profile.name} />
        <div>
          <div class="machine-card__name" data-testid="machine-name">
            {profile.name}
          </div>
          <div class="machine-card__facts">
            <span title="Gross weight">{formatMass(machine.grossKg, units)}</span>
            <span title="Heaviest axle">axle {formatMass(machine.maxAxleKg, units)}</span>
            <span title="Width">{formatLength(machine.widthM, units)} wide</span>
          </div>
        </div>
      </div>
      {profile.configurations.length > 1 && (
        <Segmented
          label="Configuration"
          testId="config"
          value={configId}
          options={profile.configurations.map((c) => ({ value: c.id, label: c.label }))}
          onChange={onConfig}
        />
      )}
      <Segmented<LoadMode>
        label="Load"
        testId="load"
        value={mode}
        options={[
          { value: 'empty', label: 'Empty' },
          { value: 'partial', label: 'Partial' },
          { value: 'loaded', label: 'Loaded' },
        ]}
        onChange={(m) =>
          onLoad(m === 'empty' ? 0 : m === 'loaded' ? 1 : load > 0 && load < 1 ? load : 0.5)
        }
      />
      {mode === 'partial' && (
        <label class="slider">
          <span class="slider__label">
            Load <strong>{loadLabel(profile, load)}</strong>
          </span>
          <input
            type="range"
            min={1}
            max={99}
            value={Math.round(load * 100)}
            aria-label="Load percentage"
            onInput={(e) => onLoad(Number((e.currentTarget as HTMLInputElement).value) / 100)}
          />
        </label>
      )}
    </Card>
  );
}

export function MachinesTab({
  machines,
  customIds,
  selectedId,
  units,
  onSelect,
  onEdit,
  onDuplicate,
  onDelete,
  onNew,
}: {
  machines: MachineProfile[];
  customIds: Set<string>;
  selectedId: string;
  units: UnitSystem;
  onSelect(id: string): void;
  onEdit(profile: MachineProfile): void;
  onDuplicate(profile: MachineProfile): void;
  onDelete(id: string): void;
  onNew(): void;
}) {
  return (
    <div class="stack">
      <p class="lede">
        Each machine has a profile: empty and loaded axle loads, axle spacing, and width with and
        without the header. Presets use typical numbers — weigh your own machines and edit a copy.
      </p>
      <ul class="machine-list" data-testid="machine-list">
        {machines.map((m) => {
          const c = m.configurations[0];
          const loaded = c ? c.axles.reduce((s, a) => s + a.loadedKg, 0) : 0;
          const empty = c ? c.axles.reduce((s, a) => s + a.emptyKg, 0) : 0;
          const custom = customIds.has(m.id);
          return (
            <li class={m.id === selectedId ? 'machine-item is-selected' : 'machine-item'}>
              <button type="button" class="machine-item__main" onClick={() => onSelect(m.id)}>
                <MachineSilhouette kind={m.kind} label={m.name} />
                <span>
                  <span class="machine-item__name">
                    {m.name}
                    {custom && <span class="tag">Yours</span>}
                  </span>
                  <span class="machine-item__facts">
                    {formatMass(empty, units)} empty · {formatMass(loaded, units)} loaded ·{' '}
                    {m.configurations.map((x) => formatLength(x.widthM, units)).join(' / ')} wide
                  </span>
                </span>
              </button>
              <div class="machine-item__actions">
                {custom ? (
                  <>
                    <button
                      type="button"
                      class="icon-btn"
                      aria-label={`Edit ${m.name}`}
                      onClick={() => onEdit(m)}
                    >
                      <Icon name="edit" />
                    </button>
                    <button
                      type="button"
                      class="icon-btn"
                      aria-label={`Delete ${m.name}`}
                      onClick={() => onDelete(m.id)}
                    >
                      <Icon name="trash" />
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    class="icon-btn"
                    aria-label={`Copy and edit ${m.name}`}
                    title="Copy and edit"
                    onClick={() => onDuplicate(m)}
                  >
                    <Icon name="copy" />
                  </button>
                )}
              </div>
            </li>
          );
        })}
      </ul>
      <button type="button" class="btn btn--primary" onClick={onNew} data-testid="new-machine">
        <Icon name="plus" /> New machine profile
      </button>
    </div>
  );
}

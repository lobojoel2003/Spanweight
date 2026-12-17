import { useState } from 'preact/hooks';
import {
  validateProfile,
  type AxleSpec,
  type MachineConfiguration,
  type MachineKind,
  type MachineProfile,
  type UnitSystem,
} from '@spanweight/clearance';
import {
  kgToMass,
  lengthToM,
  lengthUnit,
  massToKg,
  massUnit,
  mToLength,
  round,
} from '../lib/format';
import { Icon } from './Icons';
import { Dialog, Field, NumberInput } from './ui';

const KINDS: { value: MachineKind; label: string }[] = [
  { value: 'tractor-cart', label: 'Tractor + cart' },
  { value: 'combine', label: 'Combine' },
  { value: 'truck', label: 'Truck' },
  { value: 'sprayer', label: 'Sprayer' },
  { value: 'tanker', label: 'Tractor + tanker' },
  { value: 'other', label: 'Other' },
];

export function blankProfile(): MachineProfile {
  return {
    id: `custom-${Date.now().toString(36)}`,
    name: 'My machine',
    class: 'implement',
    kind: 'tractor-cart',
    maxSpeedKmh: 40,
    configurations: [
      {
        id: 'standard',
        label: 'Transport',
        widthM: 3.66,
        heightM: 3.96,
        lengthM: 12,
        axles: [
          { label: 'Front', positionM: 0, emptyKg: 5000, loadedKg: 5000 },
          { label: 'Rear', positionM: 3, emptyKg: 8000, loadedKg: 10000 },
        ],
      },
    ],
  };
}

export function MachineEditor({
  initial,
  units,
  onSave,
  onClose,
}: {
  initial: MachineProfile;
  units: UnitSystem;
  onSave(profile: MachineProfile): void;
  onClose(): void;
}) {
  const [p, setP] = useState<MachineProfile>(() => structuredClone(initial));
  const [ci, setCi] = useState(0);
  const errors = validateProfile(p);
  const config = p.configurations[ci] ?? p.configurations[0];
  const lu = lengthUnit(units);
  const mu = massUnit(units);
  const len = (m: number | undefined) =>
    m === undefined ? undefined : round(mToLength(m, units), 2);
  const mass = (kg: number) => Math.round(kgToMass(kg, units));

  const update = (patch: Partial<MachineProfile>) => setP({ ...p, ...patch });
  const updateConfig = (patch: Partial<MachineConfiguration>) =>
    setP({
      ...p,
      configurations: p.configurations.map((c, i) => (i === ci ? { ...c, ...patch } : c)),
    });
  const updateAxle = (ai: number, patch: Partial<AxleSpec>) =>
    updateConfig({
      axles: (config?.axles ?? []).map((a, i) => (i === ai ? { ...a, ...patch } : a)),
    });

  return (
    <Dialog
      title={initial.name === 'My machine' ? 'New machine profile' : `Edit ${initial.name}`}
      onClose={onClose}
      wide
      footer={
        <>
          {errors.length > 0 && <span class="form-error">{errors[0]}</span>}
          <button type="button" class="btn btn--ghost" onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            class="btn btn--primary"
            disabled={errors.length > 0}
            onClick={() => onSave(p)}
            data-testid="save-machine"
          >
            Save machine
          </button>
        </>
      }
    >
      <div class="grid-2">
        <Field label="Name">
          <input
            value={p.name}
            onInput={(e) => update({ name: (e.currentTarget as HTMLInputElement).value })}
            data-testid="machine-name-input"
          />
        </Field>
        <Field label="Type">
          <select
            value={p.kind}
            onChange={(e) =>
              update({ kind: (e.currentTarget as HTMLSelectElement).value as MachineKind })
            }
          >
            {KINDS.map((k) => (
              <option value={k.value}>{k.label}</option>
            ))}
          </select>
        </Field>
        <Field
          label="Legal class"
          hint="Implements of husbandry get state implement limits on bridges."
        >
          <select
            value={p.class}
            onChange={(e) =>
              update({
                class: (e.currentTarget as HTMLSelectElement).value as 'implement' | 'truck',
              })
            }
          >
            <option value="implement">Implement of husbandry</option>
            <option value="truck">Truck / road vehicle</option>
          </select>
        </Field>
        <Field label="Top speed">
          <NumberInput
            value={
              p.maxSpeedKmh === undefined
                ? undefined
                : round(units === 'imperial' ? p.maxSpeedKmh / 1.609344 : p.maxSpeedKmh, 0)
            }
            onInput={(v) =>
              update({
                maxSpeedKmh: v === undefined ? undefined : units === 'imperial' ? v * 1.609344 : v,
              })
            }
            min={1}
            suffix={units === 'imperial' ? 'mph' : 'km/h'}
          />
        </Field>
      </div>

      <fieldset class="fieldset">
        <legend>Payload (optional)</legend>
        <div class="grid-3">
          <Field label="Capacity">
            <NumberInput
              value={p.payload?.capacity}
              min={0}
              onInput={(v) =>
                update({
                  payload: v
                    ? {
                        capacity: v,
                        unit: p.payload?.unit ?? 'bu',
                        massPerUnitKg: p.payload?.massPerUnitKg ?? 25.4,
                      }
                    : undefined,
                })
              }
            />
          </Field>
          <Field label="Unit">
            <select
              value={p.payload?.unit ?? 'bu'}
              disabled={!p.payload}
              onChange={(e) =>
                p.payload &&
                update({
                  payload: {
                    ...p.payload,
                    unit: (e.currentTarget as HTMLSelectElement).value as 'bu',
                  },
                })
              }
            >
              <option value="bu">bushels</option>
              <option value="gal">gallons</option>
              <option value="lb">pounds</option>
              <option value="kg">kilograms</option>
            </select>
          </Field>
          <Field label={`Weight per unit (${mu})`}>
            <NumberInput
              value={p.payload ? round(kgToMass(p.payload.massPerUnitKg, units), 2) : undefined}
              disabled={!p.payload}
              onInput={(v) =>
                p.payload &&
                v &&
                update({ payload: { ...p.payload, massPerUnitKg: massToKg(v, units) } })
              }
            />
          </Field>
        </div>
      </fieldset>

      <div class="config-tabs" role="tablist">
        {p.configurations.map((c, i) => (
          <button
            type="button"
            role="tab"
            aria-selected={i === ci}
            class={i === ci ? 'chip is-active' : 'chip'}
            onClick={() => setCi(i)}
          >
            {c.label || `Configuration ${i + 1}`}
          </button>
        ))}
        <button
          type="button"
          class="chip chip--add"
          onClick={() => {
            const copy = structuredClone(
              config ?? blankProfile().configurations[0]!,
            ) as MachineConfiguration;
            copy.id = `config-${p.configurations.length + 1}`;
            copy.label = 'Header mounted';
            setP({ ...p, configurations: [...p.configurations, copy] });
            setCi(p.configurations.length);
          }}
        >
          <Icon name="plus" size={14} /> Configuration
        </button>
      </div>

      {config && (
        <div class="stack">
          <div class="grid-4">
            <Field label="Label">
              <input
                value={config.label}
                onInput={(e) =>
                  updateConfig({ label: (e.currentTarget as HTMLInputElement).value })
                }
              />
            </Field>
            <Field label={`Width (${lu})`}>
              <NumberInput
                value={len(config.widthM)}
                min={0}
                onInput={(v) => updateConfig({ widthM: v === undefined ? 0 : lengthToM(v, units) })}
                data-testid="width-input"
              />
            </Field>
            <Field label={`Height (${lu})`}>
              <NumberInput
                value={len(config.heightM)}
                min={0}
                onInput={(v) =>
                  updateConfig({ heightM: v === undefined ? undefined : lengthToM(v, units) })
                }
              />
            </Field>
            <Field label={`Length (${lu})`}>
              <NumberInput
                value={len(config.lengthM)}
                min={0}
                onInput={(v) =>
                  updateConfig({ lengthM: v === undefined ? undefined : lengthToM(v, units) })
                }
              />
            </Field>
          </div>
          <table class="axle-table">
            <thead>
              <tr>
                <th>Axle</th>
                <th>Behind front axle ({lu})</th>
                <th>Empty ({mu})</th>
                <th>Loaded ({mu})</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {config.axles.map((a, ai) => (
                <tr>
                  <td>
                    <input
                      value={a.label ?? ''}
                      aria-label={`Axle ${ai + 1} label`}
                      onInput={(e) =>
                        updateAxle(ai, { label: (e.currentTarget as HTMLInputElement).value })
                      }
                    />
                  </td>
                  <td>
                    <NumberInput
                      value={len(a.positionM)}
                      min={0}
                      aria-label={`Axle ${ai + 1} position`}
                      onInput={(v) => updateAxle(ai, { positionM: lengthToM(v ?? 0, units) })}
                    />
                  </td>
                  <td>
                    <NumberInput
                      value={mass(a.emptyKg)}
                      min={0}
                      step={10}
                      aria-label={`Axle ${ai + 1} empty load`}
                      onInput={(v) => updateAxle(ai, { emptyKg: massToKg(v ?? 0, units) })}
                    />
                  </td>
                  <td>
                    <NumberInput
                      value={mass(a.loadedKg)}
                      min={0}
                      step={10}
                      aria-label={`Axle ${ai + 1} loaded load`}
                      onInput={(v) => updateAxle(ai, { loadedKg: massToKg(v ?? 0, units) })}
                    />
                  </td>
                  <td>
                    <button
                      type="button"
                      class="icon-btn"
                      aria-label={`Remove axle ${ai + 1}`}
                      disabled={config.axles.length <= 1}
                      onClick={() =>
                        updateConfig({ axles: config.axles.filter((_, i) => i !== ai) })
                      }
                    >
                      <Icon name="trash" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <div class="row">
            <button
              type="button"
              class="btn btn--ghost btn--sm"
              onClick={() => {
                const last = config.axles[config.axles.length - 1];
                updateConfig({
                  axles: [
                    ...config.axles,
                    {
                      label: `Axle ${config.axles.length + 1}`,
                      positionM: (last?.positionM ?? 0) + 1.5,
                      emptyKg: last?.emptyKg ?? 3000,
                      loadedKg: last?.loadedKg ?? 5000,
                    },
                  ],
                });
              }}
            >
              <Icon name="plus" size={14} /> Add axle
            </button>
            {p.configurations.length > 1 && (
              <button
                type="button"
                class="btn btn--ghost btn--sm btn--danger"
                onClick={() => {
                  setP({ ...p, configurations: p.configurations.filter((_, i) => i !== ci) });
                  setCi(0);
                }}
              >
                <Icon name="trash" size={14} /> Remove configuration
              </button>
            )}
          </div>
          <p class="hint">
            Weigh each axle on a scale, empty and full. Position is the distance behind the front
            axle of the whole combination; include the hitch load on the tractor's rear axle.
          </p>
        </div>
      )}
    </Dialog>
  );
}

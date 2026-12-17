import { useState } from 'preact/hooks';
import { RULESETS, type UnitSystem } from '@spanweight/clearance';
import type { RegionFile } from '@spanweight/router';
import { fetchJson, type RegionEntry } from '../lib/regions';
import { BUILD_DATE, VERSION_LABEL } from '../version';
import { Icon } from './Icons';
import { Dialog, Field, Segmented, readJsonFile } from './ui';

export interface Settings {
  units: UnitSystem;
  /** 'auto' picks the rule set suggested by the region's jurisdiction. */
  rulesId: string;
  theme: 'auto' | 'light' | 'dark';
  avoidCaution: boolean;
  basemap: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  units: 'imperial',
  rulesId: 'auto',
  theme: 'auto',
  avoidCaution: false,
  basemap: true,
};

export function SettingsDialog({
  settings,
  region,
  onChange,
  onClose,
}: {
  settings: Settings;
  region: RegionFile | null;
  onChange(s: Settings): void;
  onClose(): void;
}) {
  const set = (patch: Partial<Settings>) => onChange({ ...settings, ...patch });
  const autoName =
    region?.jurisdiction?.toUpperCase() === 'US-IA'
      ? 'Iowa implements of husbandry'
      : 'Postings and load ratings';
  return (
    <Dialog title="Settings" onClose={onClose}>
      <div class="stack">
        <Field label="Units">
          <Segmented
            label="Units"
            value={settings.units}
            options={[
              { value: 'imperial', label: 'US (ft, lb, tons)' },
              { value: 'metric', label: 'Metric' },
            ]}
            onChange={(units) => set({ units })}
          />
        </Field>
        <Field
          label="Rules"
          hint="Legal postings and embargoes always apply. State rules add limits for implements of husbandry."
        >
          <select
            value={settings.rulesId}
            onChange={(e) => set({ rulesId: (e.currentTarget as HTMLSelectElement).value })}
            data-testid="rules"
          >
            <option value="auto">Automatic for this region ({autoName})</option>
            {RULESETS.map((r) => (
              <option value={r.id}>{r.name}</option>
            ))}
          </select>
        </Field>
        <p class="hint">{RULESETS.find((r) => r.id === settings.rulesId)?.description}</p>
        <label class="toggle">
          <input
            type="checkbox"
            checked={settings.avoidCaution}
            onChange={(e) => set({ avoidCaution: (e.currentTarget as HTMLInputElement).checked })}
          />
          <span>
            <strong>Avoid caution crossings</strong>
            <span class="hint">
              Only use structures that clear with margin and have complete records.
            </span>
          </span>
        </label>
        <Field label="Theme">
          <Segmented
            label="Theme"
            value={settings.theme}
            options={[
              { value: 'auto', label: 'Auto' },
              { value: 'light', label: 'Day' },
              { value: 'dark', label: 'Night' },
            ]}
            onChange={(theme) => set({ theme })}
          />
        </Field>
        <label class="toggle">
          <input
            type="checkbox"
            checked={settings.basemap}
            disabled={region?.basemap === false}
            onChange={(e) => set({ basemap: (e.currentTarget as HTMLInputElement).checked })}
          />
          <span>
            <strong>OpenStreetMap basemap</strong>
            <span class="hint">
              {region?.basemap === false
                ? 'Not available for the fictional demo region.'
                : 'Shown underneath when online; the route data itself always works offline.'}
            </span>
          </span>
        </label>
      </div>
    </Dialog>
  );
}

export function RegionsDialog({
  regions,
  currentId,
  onOpen,
  onImport,
  onRemove,
  onClose,
}: {
  regions: RegionEntry[];
  currentId: string | undefined;
  onOpen(entry: RegionEntry): void;
  onImport(data: unknown): Promise<void>;
  onRemove(entry: RegionEntry): void;
  onClose(): void;
}) {
  const [url, setUrl] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const run = async (fn: () => Promise<unknown>) => {
    setError('');
    setBusy(true);
    try {
      await onImport(await fn());
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog title="Regions" onClose={onClose}>
      <div class="stack">
        <ul class="region-list">
          {regions.map((r) => (
            <li class={r.id === currentId ? 'region-item is-selected' : 'region-item'}>
              <button type="button" class="region-item__main" onClick={() => onOpen(r)}>
                <Icon name="map" />
                <span>
                  <span class="region-item__name">
                    {r.name} {r.fictional && <span class="tag">Fictional</span>}
                    {r.source === 'imported' && <span class="tag">On this device</span>}
                  </span>
                  {r.description && <span class="region-item__desc">{r.description}</span>}
                </span>
              </button>
              {r.source === 'imported' && (
                <button
                  type="button"
                  class="icon-btn"
                  aria-label={`Remove ${r.name}`}
                  onClick={() => onRemove(r)}
                >
                  <Icon name="trash" />
                </button>
              )}
            </li>
          ))}
        </ul>
        <p class="hint">
          Build a region for your county from OpenStreetMap and the National Bridge Inventory with{' '}
          <code>npm run region</code>, then open the file here. It is stored on this device and
          works offline.
        </p>
        <div class="import">
          <label class="btn btn--ghost btn--sm file-btn">
            <Icon name="upload" size={14} /> Open region file
            <input
              type="file"
              accept="application/json,.json"
              disabled={busy}
              onChange={(e) => {
                const f = (e.currentTarget as HTMLInputElement).files?.[0];
                if (f) void run(() => readJsonFile(f));
              }}
            />
          </label>
          <form
            class="url-form"
            onSubmit={(e) => {
              e.preventDefault();
              if (url) void run(() => fetchJson(url));
            }}
          >
            <input
              type="url"
              placeholder="https://…/region.json"
              value={url}
              onInput={(e) => setUrl((e.currentTarget as HTMLInputElement).value)}
              aria-label="Region file URL"
            />
            <button type="submit" class="btn btn--sm" disabled={!url || busy}>
              Load
            </button>
          </form>
        </div>
        {error && <p class="form-error">{error}</p>}
      </div>
    </Dialog>
  );
}

export function AboutDialog({ region, onClose }: { region: RegionFile | null; onClose(): void }) {
  return (
    <Dialog title="About Spanweight" onClose={onClose}>
      <div class="stack about">
        <div class="about__brand">
          <img src={`${import.meta.env.BASE_URL}favicon.svg`} alt="" width={48} height={48} />
          <div>
            <strong>Spanweight</strong>
            <span class="muted" data-testid="version">
              {VERSION_LABEL} · {BUILD_DATE}
            </span>
          </div>
        </div>
        <p>
          Spanweight plans field-to-field routes for each farm machine, loaded or empty, that avoid
          bridges too weak or too narrow for it — and shows why the shortest route is red.
        </p>
        <div class="callout callout--caution">
          <Icon name="alert" />
          <p>
            <strong>Planning aid, not a permit.</strong> Posted signs, embargoes and your county
            engineer always govern. Inventory data can be out of date and load-rating screening is a
            simplification. If in doubt, stop and call the county.
          </p>
        </div>
        {region && (
          <>
            <h3 class="section-title">Data for {region.name}</h3>
            <ul class="sources">
              {region.sources.map((s) => (
                <li>
                  {s.url ? (
                    <a href={s.url} target="_blank" rel="noreferrer">
                      {s.name}
                    </a>
                  ) : (
                    s.name
                  )}
                  {s.license && <span class="muted"> · {s.license}</span>}
                  {s.note && <span class="muted"> · {s.note}</span>}
                </li>
              ))}
              <li class="muted">Built {region.builtAt.slice(0, 10)}</li>
            </ul>
          </>
        )}
        <h3 class="section-title">Open source</h3>
        <p>
          The app is licensed under the GNU AGPL v3. The <code>@spanweight/clearance</code> library
          that turns bridge posting, rating and width into a pass or fail is Apache-2.0. Maps by{' '}
          <a href="https://maplibre.org" target="_blank" rel="noreferrer">
            MapLibre
          </a>
          .
        </p>
        <p>
          <a href="https://github.com/lobojoel2003/Spanweight" target="_blank" rel="noreferrer">
            Source code, issues and releases on GitHub
          </a>
        </p>
      </div>
    </Dialog>
  );
}

import { useState } from 'preact/hooks';
import type { UnitSystem } from '@spanweight/clearance';
import {
  ADVISORY_FORMAT,
  advisoryLabel,
  isAdvisoryActive,
  parseAdvisoryFile,
  type Advisory,
  type AdvisoryTarget,
  type AdvisoryType,
  type RegionGraph,
} from '@spanweight/router';
import {
  formatLength,
  formatMass,
  lengthToM,
  lengthUnit,
  niceName,
  tonUnit,
  tonsToKg,
} from '../lib/format';
import { fetchJson } from '../lib/regions';
import { load as loadPref, save as savePref } from '../lib/storage';
import { Icon } from './Icons';
import { Card, Field, NumberInput, download, readJsonFile } from './ui';

export function targetLabel(graph: RegionGraph, target: AdvisoryTarget): string {
  if (target.kind === 'structure') {
    const s = graph.structures.get(target.id);
    const nbi = s?.nbi;
    if (nbi?.facilityCarried)
      return `${niceName(nbi.facilityCarried)}${nbi.featuresIntersected ? ` over ${niceName(nbi.featuresIntersected)}` : ''} (${target.id})`;
    return s?.label ?? `Structure ${target.id}`;
  }
  return target.edge >= 0 && target.edge < graph.edgeCount
    ? `${graph.edgeName(target.edge)} (road segment)`
    : 'Road segment';
}

function describe(a: Advisory, units: UnitSystem): string {
  const parts: string[] = [];
  if (a.grossKg) parts.push(`${formatMass(a.grossKg, units)} gross`);
  if (a.axleKg) parts.push(`${formatMass(a.axleKg, units)} per axle`);
  if (a.widthM) parts.push(`${formatLength(a.widthM, units)} wide`);
  if (a.heightM) parts.push(`${formatLength(a.heightM, units)} high`);
  return parts.join(', ');
}

export function EngineerTab({
  graph,
  advisories,
  target,
  units,
  picking,
  onPickRoad,
  onAdd,
  onRemove,
  onImport,
  onShare,
  onSelectTarget,
}: {
  graph: RegionGraph;
  advisories: Advisory[];
  target: AdvisoryTarget | null;
  units: UnitSystem;
  picking: boolean;
  onPickRoad(): void;
  onAdd(a: Advisory): void;
  onRemove(id: string): void;
  onImport(list: Advisory[], source: string): void;
  onShare(): void;
  onSelectTarget(t: AdvisoryTarget): void;
}) {
  const [type, setType] = useState<AdvisoryType>('closure');
  const [gross, setGross] = useState<number | undefined>(undefined);
  const [axle, setAxle] = useState<number | undefined>(undefined);
  const [width, setWidth] = useState<number | undefined>(undefined);
  const [height, setHeight] = useState<number | undefined>(undefined);
  const [reason, setReason] = useState('');
  const [issuedBy, setIssuedBy] = useState(() => loadPref('issuedBy', ''));
  const [from, setFrom] = useState(() => new Date().toISOString().slice(0, 10));
  const [until, setUntil] = useState('');
  const [url, setUrl] = useState('');
  const [error, setError] = useState('');

  const published = graph.file.advisories ?? [];
  const regionId = graph.file.id;
  const local = advisories.filter((a) => !a.regionId || a.regionId === regionId);

  const valid =
    !!target &&
    (type === 'closure' || type === 'notice'
      ? true
      : type === 'embargo'
        ? !!gross || !!axle
        : type === 'width'
          ? !!width
          : !!height);

  const submit = () => {
    if (!target || !valid) return;
    const a: Advisory = {
      id: `adv-${Date.now().toString(36)}`,
      regionId,
      target,
      type,
      createdAt: new Date().toISOString(),
    };
    if (type === 'embargo') {
      if (gross) a.grossKg = tonsToKg(gross, units);
      if (axle) a.axleKg = tonsToKg(axle, units);
    }
    if (type === 'width' && width) a.widthM = lengthToM(width, units);
    if (type === 'height' && height) a.heightM = lengthToM(height, units);
    if (reason.trim()) a.reason = reason.trim();
    if (issuedBy.trim()) {
      a.issuedBy = issuedBy.trim();
      savePref('issuedBy', a.issuedBy);
    }
    if (from) a.from = from;
    if (until) a.until = until;
    onAdd(a);
    setReason('');
  };

  const importFrom = async (getter: () => Promise<unknown>, source: string) => {
    setError('');
    try {
      const file = parseAdvisoryFile(await getter());
      onImport(file.advisories, source);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  const today = new Date();
  const row = (a: Advisory, removable: boolean) => (
    <li
      class={isAdvisoryActive(a, today) ? 'advisory' : 'advisory is-inactive'}
      data-testid={removable ? 'advisory' : 'published-advisory'}
    >
      <button type="button" class="advisory__main" onClick={() => onSelectTarget(a.target)}>
        <span class={`tag tag--${a.type}`}>{advisoryLabel(a)}</span>
        <span class="advisory__target">{targetLabel(graph, a.target)}</span>
        <span class="advisory__meta">
          {[
            describe(a, units),
            a.reason,
            a.issuedBy,
            a.from && `from ${a.from}`,
            a.until && `until ${a.until}`,
            !isAdvisoryActive(a, today) && 'not in force today',
          ]
            .filter(Boolean)
            .join(' · ')}
        </span>
      </button>
      {removable && (
        <button
          type="button"
          class="icon-btn"
          aria-label="Remove advisory"
          onClick={() => onRemove(a.id)}
        >
          <Icon name="trash" />
        </button>
      )}
    </li>
  );

  return (
    <div class="stack">
      <p class="lede">
        County engineers and road crews can close bridges and roads, add embargoes and leave
        notices. Routes respect them immediately. Export them as a file to publish, or share a link
        with your crews.
      </p>
      <Card title="Add a closure or embargo">
        <div class="stack">
          <div class="target" data-testid="advisory-target">
            <Icon name="pin" size={16} />
            {target ? (
              <span>{targetLabel(graph, target)}</span>
            ) : (
              <span class="muted">Tap a bridge on the map, or pick a road.</span>
            )}
            <button
              type="button"
              class={picking ? 'btn btn--sm is-active' : 'btn btn--sm btn--ghost'}
              onClick={onPickRoad}
              aria-pressed={picking}
            >
              <Icon name="crosshair" size={14} /> {picking ? 'Tap a road…' : 'Pick a road'}
            </button>
          </div>
          <div class="grid-2">
            <Field label="Type">
              <select
                value={type}
                onChange={(e) =>
                  setType((e.currentTarget as HTMLSelectElement).value as AdvisoryType)
                }
                data-testid="advisory-type"
              >
                <option value="closure">Closed to all traffic</option>
                <option value="embargo">Embargo (weight limit)</option>
                <option value="width">Width restriction</option>
                <option value="height">Height restriction</option>
                <option value="notice">Notice (caution)</option>
              </select>
            </Field>
            {type === 'embargo' && (
              <>
                <Field label={`Gross limit (${tonUnit(units)})`}>
                  <NumberInput
                    value={gross}
                    min={0}
                    onInput={setGross}
                    data-testid="advisory-gross"
                  />
                </Field>
                <Field label={`Axle limit (${tonUnit(units)})`}>
                  <NumberInput value={axle} min={0} onInput={setAxle} />
                </Field>
              </>
            )}
            {type === 'width' && (
              <Field label={`Width limit (${lengthUnit(units)})`}>
                <NumberInput value={width} min={0} onInput={setWidth} />
              </Field>
            )}
            {type === 'height' && (
              <Field label={`Height limit (${lengthUnit(units)})`}>
                <NumberInput value={height} min={0} onInput={setHeight} />
              </Field>
            )}
            <Field label="In force from">
              <input
                type="date"
                value={from}
                onInput={(e) => setFrom((e.currentTarget as HTMLInputElement).value)}
              />
            </Field>
            <Field label="Until (optional)">
              <input
                type="date"
                value={until}
                onInput={(e) => setUntil((e.currentTarget as HTMLInputElement).value)}
              />
            </Field>
          </div>
          <Field label="Reason">
            <input
              value={reason}
              placeholder="e.g. Scour at the north abutment"
              onInput={(e) => setReason((e.currentTarget as HTMLInputElement).value)}
              data-testid="advisory-reason"
            />
          </Field>
          <Field label="Issued by">
            <input
              value={issuedBy}
              placeholder="e.g. County Engineer"
              onInput={(e) => setIssuedBy((e.currentTarget as HTMLInputElement).value)}
            />
          </Field>
          <button
            type="button"
            class="btn btn--primary"
            disabled={!valid}
            onClick={submit}
            data-testid="add-advisory"
          >
            <Icon name="plus" /> Add advisory
          </button>
        </div>
      </Card>

      <Card
        title={`On this device (${local.length})`}
        actions={
          <>
            <button
              type="button"
              class="icon-btn"
              aria-label="Export advisories"
              title="Export file"
              disabled={!local.length}
              onClick={() =>
                download(`spanweight-advisories-${regionId}.json`, {
                  format: ADVISORY_FORMAT,
                  version: 1,
                  regionId,
                  publishedAt: new Date().toISOString(),
                  advisories: local,
                })
              }
            >
              <Icon name="download" />
            </button>
            <button
              type="button"
              class="icon-btn"
              aria-label="Share advisories as a link"
              title="Copy link"
              disabled={!local.length}
              onClick={onShare}
            >
              <Icon name="share" />
            </button>
          </>
        }
      >
        {local.length ? (
          <ul class="advisories">{local.map((a) => row(a, true))}</ul>
        ) : (
          <p class="muted">None yet.</p>
        )}
        <div class="import">
          <label class="btn btn--ghost btn--sm file-btn">
            <Icon name="upload" size={14} /> Import file
            <input
              type="file"
              accept="application/json,.json"
              onChange={(e) => {
                const f = (e.currentTarget as HTMLInputElement).files?.[0];
                if (f) void importFrom(() => readJsonFile(f), f.name);
              }}
            />
          </label>
          <form
            class="url-form"
            onSubmit={(e) => {
              e.preventDefault();
              if (url) void importFrom(() => fetchJson(url), url);
            }}
          >
            <input
              type="url"
              placeholder="https://county.example/advisories.json"
              value={url}
              onInput={(e) => setUrl((e.currentTarget as HTMLInputElement).value)}
              aria-label="Advisory file URL"
            />
            <button type="submit" class="btn btn--sm" disabled={!url}>
              Load
            </button>
          </form>
        </div>
        {error && <p class="form-error">{error}</p>}
      </Card>

      {published.length > 0 && (
        <Card title={`Published with this region (${published.length})`}>
          <ul class="advisories">{published.map((a) => row(a, false))}</ul>
        </Card>
      )}
    </div>
  );
}

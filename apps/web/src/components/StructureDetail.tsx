import {
  HS20_TONNES,
  NBI_POSTING_EVALUATION,
  NBI_RATING_METHODS,
  NBI_STATUS,
  NBI_STRUCTURE_KIND,
  NBI_STRUCTURE_TYPE,
  STATUS_LABELS,
  formatLength,
  formatMass,
  tonnesToKg,
  type Check,
  type NbiFields,
  type ResolvedMachine,
  type UnitSystem,
} from '@spanweight/clearance';
import type { EdgeFinding, RegionStructure } from '@spanweight/router';
import { niceName } from '../lib/format';
import { Icon } from './Icons';
import { UsageBar, VerdictBadge } from './ui';

function ratingText(
  value: number | undefined,
  method: string | undefined,
  units: UnitSystem,
): string | undefined {
  if (value === undefined) return undefined;
  const info = NBI_RATING_METHODS[method ?? ''];
  if (info?.unit === 'factor')
    return `rating factor ${value.toFixed(2)} (${info.vehicle === 'HL93' ? 'HL-93' : 'MS18 / HS20'})`;
  if (value >= 99.9) return 'not live-load governed (deep fill)';
  return `${formatMass(tonnesToKg(value), units)} (MS18 / HS20 truck)`;
}

function CheckRow({ check, units }: { check: Check; units: UnitSystem }) {
  const showBar =
    check.ratio !== undefined && Number.isFinite(check.ratio) && check.quantity !== undefined;
  let detail = '';
  if (check.quantity === 'mass' && check.demand !== undefined && check.capacity !== undefined)
    detail = `${formatMass(check.demand, units)} of ${formatMass(check.capacity, units)}`;
  else if (
    check.quantity === 'length' &&
    check.demand !== undefined &&
    check.capacity !== undefined
  )
    detail = `${formatLength(check.demand, units)} of ${formatLength(check.capacity, units)}`;
  else if (
    check.quantity === 'factor' &&
    check.demand !== undefined &&
    check.capacity !== undefined
  )
    detail = `needs ${check.demand.toFixed(2)} · has ${check.capacity.toFixed(2)}`;
  return (
    <li class={`check check--${check.verdict}`} data-testid={`check-${check.id}`}>
      <div class="check__head">
        <VerdictBadge verdict={check.verdict} size="sm" label={check.label} />
        {detail && <span class="check__detail">{detail}</span>}
      </div>
      {showBar && <UsageBar ratio={check.ratio as number} verdict={check.verdict} />}
      <p class="check__msg">{check.message}</p>
      {check.source && <p class="check__src">{check.source}</p>}
    </li>
  );
}

function Facts({
  nbi,
  rs,
  units,
}: {
  nbi: NbiFields | undefined;
  rs: RegionStructure | undefined;
  units: UnitSystem;
}) {
  const rows: [string, string | undefined][] = [];
  if (nbi) {
    rows.push([
      'Status',
      nbi.statusCode ? `${NBI_STATUS[nbi.statusCode]?.label ?? nbi.statusCode}` : undefined,
    ]);
    rows.push([
      'Type',
      [
        NBI_STRUCTURE_KIND[nbi.structureKind ?? ''],
        NBI_STRUCTURE_TYPE[nbi.structureType ?? '']?.toLowerCase(),
      ]
        .filter(Boolean)
        .join(' '),
    ]);
    rows.push([
      'Built',
      nbi.yearBuilt
        ? `${nbi.yearBuilt}${nbi.yearReconstructed ? `, rebuilt ${nbi.yearReconstructed}` : ''}`
        : undefined,
    ]);
    rows.push(['Longest span', nbi.maxSpanM ? formatLength(nbi.maxSpanM, units) : undefined]);
    rows.push([
      'Length',
      nbi.structureLengthM ? formatLength(nbi.structureLengthM, units) : undefined,
    ]);
    rows.push([
      'Roadway width',
      nbi.roadwayWidthM
        ? formatLength(nbi.roadwayWidthM, units)
        : 'not restrictive (culvert or no curbs)',
    ]);
    rows.push([
      'Vertical clearance',
      nbi.minVerticalClearanceM && nbi.minVerticalClearanceM < 99
        ? formatLength(nbi.minVerticalClearanceM, units)
        : undefined,
    ]);
    rows.push(['Operating rating', ratingText(nbi.operatingRating, nbi.operatingMethod, units)]);
    rows.push(['Inventory rating', ratingText(nbi.inventoryRating, nbi.inventoryMethod, units)]);
    rows.push(['Rating method', NBI_RATING_METHODS[nbi.operatingMethod ?? '']?.label]);
    rows.push([
      'Posting evaluation',
      nbi.postingEvaluation !== undefined
        ? NBI_POSTING_EVALUATION[nbi.postingEvaluation]
        : undefined,
    ]);
    const cond = [
      nbi.deckCondition && nbi.deckCondition !== 'N' ? `deck ${nbi.deckCondition}` : '',
      nbi.superstructureCondition && nbi.superstructureCondition !== 'N'
        ? `super ${nbi.superstructureCondition}`
        : '',
      nbi.substructureCondition && nbi.substructureCondition !== 'N'
        ? `sub ${nbi.substructureCondition}`
        : '',
      nbi.culvertCondition && nbi.culvertCondition !== 'N' ? `culvert ${nbi.culvertCondition}` : '',
    ].filter(Boolean);
    rows.push(['Condition (0–9)', cond.length ? cond.join(' · ') : undefined]);
    rows.push(['Last inspection', nbi.inspectionDate]);
    rows.push([
      'Daily traffic',
      nbi.averageDailyTraffic !== undefined
        ? nbi.averageDailyTraffic.toLocaleString('en-US')
        : undefined,
    ]);
    rows.push(['Location', niceName(nbi.location)]);
  }
  if (rs?.posting?.grossKg)
    rows.push([
      'Posted',
      `${formatMass(rs.posting.grossKg, units)} — ${rs.posting.source ?? 'sign'}`,
    ]);
  if (rs?.maxWidthM) rows.push(['Signed width', formatLength(rs.maxWidthM, units)]);
  if (rs?.match)
    rows.push([
      'Joined to road',
      rs.match.method === 'osm-only'
        ? 'OpenStreetMap bridge (not in the National Bridge Inventory)'
        : `${rs.match.method === 'bridge-way' ? 'bridge way' : rs.match.method === 'name' ? 'by road name' : 'nearest road'}, ${formatLength(rs.match.distanceM, units)} away`,
    ]);
  return (
    <dl class="facts">
      {rows
        .filter(([, v]) => v)
        .map(([k, v]) => (
          <>
            <dt>{k}</dt>
            <dd>{v}</dd>
          </>
        ))}
    </dl>
  );
}

export function StructureDetail({
  finding,
  regionStructure,
  machine,
  units,
  onClose,
  onAdvisory,
}: {
  finding: EdgeFinding;
  regionStructure: RegionStructure | undefined;
  machine: ResolvedMachine;
  units: UnitSystem;
  onClose(): void;
  onAdvisory(): void;
}) {
  const ev = finding.evaluation;
  const nbi = regionStructure?.nbi;
  const title =
    finding.kind === 'structure'
      ? niceName(finding.structure.name ?? regionStructure?.label) || `Structure ${finding.id}`
      : finding.kind === 'advisory'
        ? `Road notice: ${finding.structure.name ?? ''}`
        : 'Road restriction';
  const status = finding.structure.status;
  return (
    <div class="detail" data-testid="structure-detail">
      <header class="detail__head">
        <button type="button" class="icon-btn" aria-label="Back" onClick={onClose}>
          <Icon name="chevron" />
        </button>
        <div>
          <p class="eyebrow">
            {finding.kind === 'structure'
              ? `${finding.structure.kind === 'culvert' ? 'Culvert' : 'Bridge'}${nbi ? ` · NBI ${finding.id}` : ''}`
              : 'Road segment'}
          </p>
          <h2 class="detail__title">{title}</h2>
        </div>
      </header>
      <div class={`verdict-banner verdict-banner--${ev.verdict}`}>
        <VerdictBadge
          verdict={ev.verdict}
          label={
            ev.verdict === 'pass' ? 'Clears' : ev.verdict === 'caution' ? 'Caution' : 'Do not cross'
          }
        />
        <p>
          <strong>
            {machine.name}, {machine.configurationLabel.toLowerCase()},{' '}
            {machine.loadFraction <= 0
              ? 'empty'
              : machine.loadFraction >= 1
                ? 'loaded'
                : `${Math.round(machine.loadFraction * 100)}% loaded`}
          </strong>
          : {ev.summary}
        </p>
      </div>
      <h3 class="section-title">Checks</h3>
      <ul class="checks">
        {ev.checks.map((c) => (
          <CheckRow check={c} units={units} />
        ))}
      </ul>
      {finding.structure.rating?.operatingFactor !== undefined &&
        finding.structure.rating.vehicle === 'HS20' && (
          <p class="hint">
            Load-rating check: this machine's bending moment and shear on the span, with impact,
            compared with the rated capacity of{' '}
            {formatMass(tonnesToKg(finding.structure.rating.operatingFactor * HS20_TONNES), units)}{' '}
            of HS20 truck.
          </p>
        )}
      <h3 class="section-title">Record</h3>
      <Facts nbi={nbi} rs={regionStructure} units={units} />
      {status && !nbi && <p class="hint">{STATUS_LABELS[status]}</p>}
      <button
        type="button"
        class="btn btn--ghost"
        onClick={onAdvisory}
        data-testid="add-advisory-here"
      >
        <Icon name="shield" size={16} /> Add closure or embargo here
      </button>
    </div>
  );
}

import { useState } from 'preact/hooks';
import type { MachineProfile, UnitSystem } from '@spanweight/clearance';
import type { Crossing, NetworkAssessment, RouteReport, Step, TripPlan } from '@spanweight/router';
import { formatDistance, formatDuration, formatPayload, niceName, plural } from '../lib/format';
import { Icon } from './Icons';
import { Card, VerdictBadge } from './ui';

function CrossingItem({
  c,
  onSelect,
  units,
}: {
  c: Crossing;
  onSelect(c: Crossing): void;
  units: UnitSystem;
}) {
  const ev = c.finding.evaluation;
  const name =
    c.finding.kind === 'structure'
      ? niceName(c.finding.structure.name) || `Structure ${c.finding.id}`
      : c.finding.kind === 'advisory'
        ? `Road notice: ${niceName(c.finding.structure.name) || 'road'}`
        : 'Road restriction';
  return (
    <li>
      <button type="button" class="crossing" onClick={() => onSelect(c)} data-testid="crossing">
        <VerdictBadge verdict={ev.verdict} size="sm" />
        <span class="crossing__text">
          <span class="crossing__name">{name}</span>
          <span class="crossing__why">{ev.summary}</span>
        </span>
        <span class="crossing__at">{formatDistance(c.atM, units)}</span>
      </button>
    </li>
  );
}

/** Why no route exists: the most common failing checks across the region. */
function blockingReasons(assessment: NetworkAssessment): { label: string; count: number }[] {
  const counts = new Map<string, number>();
  const names: Record<string, string> = {
    'posted-gross': 'over the posted limit',
    'posted-axle': 'over the posted axle limit',
    'posted-tandem': 'over the posted tandem limit',
    'legal-gross': 'over the implement gross limit',
    'legal-axle': 'over the implement axle limit',
    rating: 'over the load rating',
    'rating-missing': 'with no load rating',
    width: 'too narrow',
    height: 'too low',
    status: 'closed',
  };
  for (const f of assessment.structures.values()) {
    if (f.evaluation.verdict !== 'fail') continue;
    const ids = new Set(f.evaluation.checks.filter((c) => c.verdict === 'fail').map((c) => c.id));
    for (const id of ids) counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  return [...counts.entries()]
    .map(([id, count]) => ({ label: names[id] ?? id, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 3);
}

function lowestMargin(route: RouteReport): number | undefined {
  const ratios = route.crossings
    .map((c) => c.finding.evaluation.ratio)
    .filter((r): r is number => r !== undefined && Number.isFinite(r));
  return ratios.length ? Math.min(...ratios) : undefined;
}

export function Overview({
  assessment,
  machineLabel,
}: {
  assessment: NetworkAssessment;
  machineLabel: string;
}) {
  const s = assessment.summary();
  const total = s.pass + s.caution + s.fail;
  return (
    <Card class="overview" title="Bridges for this machine">
      <p class="lede">
        <strong>{machineLabel}</strong>: {plural(total, 'structure')} in this region.
      </p>
      <div class="tally" data-testid="tally">
        <span class="tally__item tally__item--pass">
          <strong>{s.pass}</strong> clear
        </span>
        <span class="tally__item tally__item--caution">
          <strong>{s.caution}</strong> caution
        </span>
        <span class="tally__item tally__item--fail">
          <strong>{s.fail}</strong> fail
        </span>
      </div>
      <p class="hint">
        Pick a field and a destination to plan a route. Tap any bridge on the map to see why it
        clears or fails.
      </p>
    </Card>
  );
}

export function Directions({
  steps,
  units,
  onSelect,
}: {
  steps: Step[];
  units: UnitSystem;
  onSelect(c: Crossing): void;
}) {
  return (
    <ol class="directions" data-testid="directions">
      {steps.map((s, i) => (
        <li class={`step step--${s.kind}`}>
          <span class="step__n">
            {s.kind === 'arrive' ? <Icon name="flag" size={14} /> : i + 1}
          </span>
          <span class="step__body">
            <span class="step__text">{s.instruction}</span>
            {s.distanceM > 0 && (
              <span class="step__dist">{formatDistance(s.distanceM, units)}</span>
            )}
            {s.crossings.map((c) => (
              <button type="button" class="step__crossing" onClick={() => onSelect(c)}>
                <VerdictBadge verdict={c.finding.evaluation.verdict} size="sm" label="" />
                {niceName(c.finding.structure.name) || c.finding.id}
              </button>
            ))}
          </span>
        </li>
      ))}
    </ol>
  );
}

export function PlanResult({
  plan,
  profile,
  steps,
  units,
  showAdvice,
  onSelectCrossing,
  onShowAdvice,
  onUseLoad,
  onShare,
  onFit,
}: {
  plan: TripPlan;
  profile: MachineProfile;
  steps: Step[];
  units: UnitSystem;
  showAdvice: boolean;
  onSelectCrossing(c: Crossing): void;
  onShowAdvice(show: boolean): void;
  onUseLoad(fraction: number): void;
  onShare(): void;
  onFit(): void;
}) {
  const [showSteps, setShowSteps] = useState(false);
  const { safe, shortest } = plan;
  if (!shortest) {
    return (
      <Card class="result result--none">
        <p>
          <Icon name="alert" /> These two points are not connected by roads in this region.
        </p>
      </Card>
    );
  }
  const failing = shortest.crossings.filter((c) => c.finding.evaluation.verdict === 'fail');
  const reasons = safe ? [] : blockingReasons(plan.assessment);
  const margin = safe ? lowestMargin(safe) : undefined;
  return (
    <div class="stack" data-testid="plan-result">
      {safe ? (
        <Card class={`result result--${safe.verdict}`}>
          <div class="result__head">
            <VerdictBadge
              verdict={safe.verdict}
              label={safe.verdict === 'pass' ? 'Clears every span' : 'Clears, with cautions'}
            />
            <div class="result__actions">
              <button
                type="button"
                class="icon-btn"
                aria-label="Show route on map"
                title="Show on map"
                onClick={onFit}
              >
                <Icon name="map" />
              </button>
              <button
                type="button"
                class="btn btn--sm btn--primary"
                onClick={onShare}
                data-testid="share"
              >
                <Icon name="share" size={15} /> Share
              </button>
            </div>
          </div>
          <div class="result__stats" data-testid="safe-stats">
            <span>
              <strong>{formatDistance(safe.distanceM, units)}</strong>
            </span>
            <span>{formatDuration(safe.durationS)}</span>
            <span>
              {plural(
                safe.crossings.filter((c) => c.finding.kind === 'structure').length,
                'structure',
              )}
            </span>
            {margin !== undefined && (
              <span title="Lowest capacity ÷ demand on the route">
                min margin {margin.toFixed(2)}×
              </span>
            )}
          </div>
          {safe.crossings.length > 0 && (
            <ul class="crossings">
              {safe.crossings.map((c) => (
                <CrossingItem c={c} units={units} onSelect={onSelectCrossing} />
              ))}
            </ul>
          )}
          <button
            type="button"
            class="btn btn--ghost btn--sm"
            onClick={() => setShowSteps(!showSteps)}
            aria-expanded={showSteps}
            data-testid="toggle-directions"
          >
            <Icon name="route" size={15} />{' '}
            {showSteps ? 'Hide directions' : 'Turn-by-turn directions'}
          </button>
          {showSteps && <Directions steps={steps} units={units} onSelect={onSelectCrossing} />}
        </Card>
      ) : (
        <Card class="result result--fail">
          <div class="result__head">
            <VerdictBadge verdict="fail" label="No route clears" />
          </div>
          <p data-testid="no-route">
            No route between these points clears every structure for this machine at this load.
          </p>
          {reasons.length > 0 && (
            <ul class="reasons">
              {reasons.map((r) => (
                <li>
                  {plural(r.count, 'structure')} {r.label}
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}

      {!plan.shortestIsSafe && failing.length > 0 && (
        <Card class="why-red" title={<>Why the shortest route is red</>}>
          <p>
            The shortest route is <strong>{formatDistance(shortest.distanceM, units)}</strong>
            {safe && safe.distanceM > shortest.distanceM && (
              <>
                {' '}
                — {formatDistance(safe.distanceM - shortest.distanceM, units)} shorter than the
                clear route
              </>
            )}
            , but it crosses {plural(failing.length, 'structure')} this machine must not cross:
          </p>
          <ul class="crossings" data-testid="conflicts">
            {failing.map((c) => (
              <CrossingItem c={c} units={units} onSelect={onSelectCrossing} />
            ))}
          </ul>
        </Card>
      )}

      {plan.advice.map((a) => (
        <Card
          class="advice"
          title={
            a.purpose === 'shortest-route'
              ? 'A lighter load takes the short way'
              : 'A lighter load gets through'
          }
        >
          <p data-testid="advice">
            Carry at most{' '}
            <strong>
              {a.payloadAmount !== undefined && a.payloadUnit
                ? formatPayload(a.payloadAmount, a.payloadUnit)
                : `${Math.round(a.fraction * 100)}% of a full load`}
            </strong>{' '}
            ({Math.round(a.fraction * 100)}%){' '}
            {a.purpose === 'shortest-route'
              ? `and the ${formatDistance(a.route.distanceM, units)} shortest route clears.`
              : `and a ${formatDistance(a.route.distanceM, units)} route clears.`}
          </p>
          <div class="row">
            <button
              type="button"
              class="btn btn--sm btn--ghost"
              aria-pressed={showAdvice}
              onClick={() => onShowAdvice(!showAdvice)}
            >
              {showAdvice ? 'Hide on map' : 'Show on map'}
            </button>
            <button type="button" class="btn btn--sm" onClick={() => onUseLoad(a.fraction)}>
              Plan with this load
            </button>
          </div>
          {profile.payload && (
            <p class="hint">
              Partial loads assume the payload spreads over the axles as it does when full.
            </p>
          )}
        </Card>
      ))}
    </div>
  );
}

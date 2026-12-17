import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import {
  PRESET_MACHINES,
  getRuleSet,
  resolveMachine,
  ruleSetForJurisdiction,
  type MachineProfile,
} from '@spanweight/clearance';
import {
  RegionGraph,
  assessNetwork,
  bboxOf,
  buildDirections,
  planTrip,
  type Advisory,
  type AdvisoryTarget,
  type Crossing,
  type EdgeFinding,
  type LngLat,
  type RegionFile,
  type SnapPoint,
} from '@spanweight/router';
import {
  AboutDialog,
  DEFAULT_SETTINGS,
  RegionsDialog,
  SettingsDialog,
  type Settings,
} from './components/Dialogs';
import { EngineerTab } from './components/EngineerPanel';
import { Icon } from './components/Icons';
import { MachineEditor, blankProfile } from './components/MachineEditor';
import { MachineCard, MachinesTab, loadLabel } from './components/MachinePanel';
import { Overview, PlanResult } from './components/Results';
import { StructureDetail } from './components/StructureDetail';
import { TripCard } from './components/TripPanel';
import { Dialog } from './components/ui';
import {
  blockedEdges,
  restrictionLayer,
  routeLayers,
  staticLayers,
  structureLayer,
} from './lib/mapData';
import {
  importRegion,
  listRegions,
  loadRegion,
  removeImportedRegion,
  type RegionEntry,
} from './lib/regions';
import { decodeShare, encodeShare, type ShareState, type TripPoint } from './lib/share';
import { load, save } from './lib/storage';
import { MapView, type MapFocus, type PickMode } from './map/MapView';

type Tab = 'plan' | 'machines' | 'engineer';
type Selection = { kind: 'structure'; id: string } | { kind: 'edge'; edge: number } | null;
type DialogName = 'settings' | 'about' | 'regions' | 'share' | null;

interface Persisted {
  region?: string;
  machine?: string;
  config?: string;
  load?: number;
  from?: TripPoint;
  to?: TripPoint;
}

const DEMO_TRIP: Pick<Persisted, 'from' | 'to'> = {
  from: { kind: 'place', id: 'creek-bottom' },
  to: { kind: 'place', id: 'home-bins' },
};

function mergeAdvisories(base: Advisory[], extra: Advisory[] | undefined): Advisory[] {
  if (!extra?.length) return base;
  const ids = new Set(base.map((a) => a.id));
  return [...base, ...extra.filter((a) => !ids.has(a.id))];
}

function prefersDark(): boolean {
  return typeof matchMedia === 'function' && matchMedia('(prefers-color-scheme: dark)').matches;
}

export function App() {
  const shared = useMemo<ShareState>(() => decodeShare(location.hash), []);
  const stored = useMemo(() => load<Persisted>('state', {}), []);
  const fresh = !location.hash && !stored.region;

  const [settings, setSettings] = useState<Settings>(() => ({
    ...DEFAULT_SETTINGS,
    ...load<Partial<Settings>>('settings', {}),
    ...(shared.rules ? { rulesId: shared.rules } : {}),
  }));
  const [systemDark, setSystemDark] = useState(prefersDark);
  const [regions, setRegions] = useState<RegionEntry[]>([]);
  const [regionId, setRegionId] = useState(shared.region ?? stored.region ?? 'demo');
  const [regionFile, setRegionFile] = useState<RegionFile | null>(null);
  const [regionError, setRegionError] = useState('');
  const [customMachines, setCustomMachines] = useState<MachineProfile[]>(() => {
    const list = load<MachineProfile[]>('machines', []);
    const p = shared.profile;
    return p && !list.some((m) => m.id === p.id) ? [...list, p] : list;
  });
  const [machineId, setMachineId] = useState(
    shared.machine ?? stored.machine ?? PRESET_MACHINES[0]!.id,
  );
  const [configId, setConfigId] = useState(shared.config ?? stored.config ?? '');
  const [loadFraction, setLoadFraction] = useState(shared.load ?? stored.load ?? 1);
  const sameRegion = (shared.region ?? stored.region ?? 'demo') === (stored.region ?? 'demo');
  const [from, setFrom] = useState<TripPoint | undefined>(
    shared.from ?? (sameRegion ? stored.from : undefined) ?? (fresh ? DEMO_TRIP.from : undefined),
  );
  const [to, setTo] = useState<TripPoint | undefined>(
    shared.to ?? (sameRegion ? stored.to : undefined) ?? (fresh ? DEMO_TRIP.to : undefined),
  );
  const [advisories, setAdvisories] = useState<Advisory[]>(() =>
    mergeAdvisories(load<Advisory[]>('advisories', []), shared.advisories),
  );
  const [tab, setTab] = useState<Tab>('plan');
  const [selection, setSelection] = useState<Selection>(null);
  const [dialog, setDialog] = useState<DialogName>(null);
  const [editing, setEditing] = useState<MachineProfile | null>(null);
  const [pickMode, setPickMode] = useState<PickMode>(null);
  const [focus, setFocus] = useState<MapFocus | null>(null);
  const [showAdvice, setShowAdvice] = useState(false);
  const [toast, setToast] = useState('');
  const [online, setOnline] = useState(typeof navigator === 'undefined' ? true : navigator.onLine);
  const [sheetOpen, setSheetOpen] = useState(true);
  const [advisoryTarget, setAdvisoryTarget] = useState<AdvisoryTarget | null>(null);
  const [shareUrl, setShareUrl] = useState('');
  const panelBody = useRef<HTMLDivElement>(null);

  // --- Environment -----------------------------------------------------------
  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    const mq = typeof matchMedia === 'function' ? matchMedia('(prefers-color-scheme: dark)') : null;
    const onScheme = () => setSystemDark(prefersDark());
    mq?.addEventListener('change', onScheme);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
      mq?.removeEventListener('change', onScheme);
    };
  }, []);
  const theme = settings.theme === 'auto' ? (systemDark ? 'dark' : 'light') : settings.theme;
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(''), 3500);
    return () => clearTimeout(t);
  }, [toast]);
  useEffect(() => {
    if (shared.advisories?.length)
      setToast(`Added ${shared.advisories.length} advisories from the link.`);
    else if (shared.profile) setToast(`Added machine “${shared.profile.name}” from the link.`);
  }, [shared]);

  // --- Regions ----------------------------------------------------------------
  useEffect(() => {
    void listRegions().then(setRegions);
  }, []);
  useEffect(() => {
    if (!regions.length) return;
    const entry =
      regions.find((r) => r.id === regionId) ?? regions.find((r) => r.id === 'demo') ?? regions[0];
    if (!entry) return;
    let cancelled = false;
    setRegionError('');
    loadRegion(entry)
      .then((file) => {
        if (cancelled) return;
        setRegionFile(file);
        if (entry.id !== regionId) setRegionId(entry.id);
      })
      .catch((e: unknown) => {
        if (!cancelled) setRegionError(e instanceof Error ? e.message : String(e));
      });
    return () => {
      cancelled = true;
    };
  }, [regions, regionId]);
  const graph = useMemo(() => (regionFile ? new RegionGraph(regionFile) : null), [regionFile]);

  // --- Machine ----------------------------------------------------------------
  const machines = useMemo(() => [...PRESET_MACHINES, ...customMachines], [customMachines]);
  const customIds = useMemo(() => new Set(customMachines.map((m) => m.id)), [customMachines]);
  const profile =
    machines.find((m) => m.id === machineId) ?? (PRESET_MACHINES[0] as MachineProfile);
  const config = profile.configurations.find((c) => c.id === configId) ?? profile.configurations[0];
  const cfgId = config?.id ?? '';
  const machine = useMemo(
    () => resolveMachine(profile, cfgId, loadFraction),
    [profile, cfgId, loadFraction],
  );
  const rules = useMemo(
    () =>
      settings.rulesId === 'auto'
        ? ruleSetForJurisdiction(regionFile?.jurisdiction)
        : getRuleSet(settings.rulesId),
    [settings.rulesId, regionFile],
  );

  // --- Analysis ---------------------------------------------------------------
  const assessment = useMemo(
    () =>
      graph ? assessNetwork(graph, machine, { rules, units: settings.units, advisories }) : null,
    [graph, machine, rules, settings.units, advisories],
  );
  const snapOf = useCallback(
    (p: TripPoint | undefined): SnapPoint | null => {
      if (!graph || !p) return null;
      if (p.kind === 'place') {
        const place = graph.file.places.find((x) => x.id === p.id);
        if (!place) return null;
        return graph.snap(place.access ?? [place.lon, place.lat], 5000);
      }
      return graph.snap([p.lon, p.lat], 3000);
    },
    [graph],
  );
  const start = useMemo(() => snapOf(from), [snapOf, from]);
  const end = useMemo(() => snapOf(to), [snapOf, to]);
  const plan = useMemo(() => {
    if (!graph || !assessment || !start || !end) return null;
    return planTrip(graph, { profile, configurationId: cfgId, load: loadFraction }, start, end, {
      rules,
      units: settings.units,
      advisories,
      avoidCaution: settings.avoidCaution,
      assessment,
    });
  }, [
    graph,
    assessment,
    start,
    end,
    profile,
    cfgId,
    loadFraction,
    rules,
    settings.units,
    settings.avoidCaution,
    advisories,
  ]);
  const steps = useMemo(
    () => (graph && plan?.safe ? buildDirections(graph, plan.safe) : []),
    [graph, plan],
  );

  // --- Map data ---------------------------------------------------------------
  const layers = useMemo(() => (graph ? staticLayers(graph) : null), [graph]);
  const dynamic = useMemo(() => {
    if (!graph) return {};
    const routes = routeLayers(plan, showAdvice);
    return {
      structures: structureLayer(graph, assessment),
      restrictions: restrictionLayer(graph, assessment),
      blocked: blockedEdges(graph, assessment),
      safe: routes.safe,
      shortest: routes.shortest,
      advice: routes.advice,
      conflicts: routes.conflicts,
    };
  }, [graph, assessment, plan, showAdvice]);

  const fitPlan = useCallback(() => {
    if (!plan) return;
    const coords: LngLat[] = [
      ...(plan.safe?.coordinates ?? []),
      ...(plan.shortest?.coordinates ?? []),
    ];
    if (coords.length < 2) return;
    const wide = window.innerWidth >= 900;
    setFocus({
      bbox: bboxOf(coords),
      nonce: Date.now(),
      padding: wide
        ? { top: 70, bottom: 70, left: 70, right: 70 }
        : { top: 60, bottom: Math.round(window.innerHeight * 0.62), left: 30, right: 30 },
    });
  }, [plan]);
  // Fit the map when the trip itself changes (not on every machine tweak).
  const tripKey = `${regionFile?.id}|${JSON.stringify(from)}|${JSON.stringify(to)}`;
  useEffect(() => {
    if (plan) fitPlan();
    setShowAdvice(false);
  }, [tripKey, !!plan]);

  // --- Persistence & URL ------------------------------------------------------
  // Layout effects: saved before the change is painted, so nothing is lost if the app closes at once.
  useLayoutEffect(() => save('settings', settings), [settings]);
  useLayoutEffect(() => save('machines', customMachines), [customMachines]);
  useLayoutEffect(() => save('advisories', advisories), [advisories]);
  const shareState = useMemo<ShareState>(() => {
    const s: ShareState = {
      region: regionFile?.id ?? regionId,
      machine: profile.id,
      config: cfgId,
      load: loadFraction,
    };
    if (from) s.from = from;
    if (to) s.to = to;
    if (settings.rulesId !== 'auto') s.rules = settings.rulesId;
    return s;
  }, [regionFile, regionId, profile, cfgId, loadFraction, from, to, settings.rulesId]);
  useLayoutEffect(() => {
    if (!regionFile) return;
    const persisted: Persisted = {
      region: regionFile.id,
      machine: profile.id,
      config: cfgId,
      load: loadFraction,
    };
    if (from) persisted.from = from;
    if (to) persisted.to = to;
    save('state', persisted);
    history.replaceState(null, '', `#${encodeShare(shareState)}`);
  }, [shareState, regionFile]);

  // --- Actions ----------------------------------------------------------------
  const share = (withAdvisories = false) => {
    const state: ShareState = { ...shareState };
    if (customIds.has(profile.id)) state.profile = profile;
    if (withAdvisories)
      state.advisories = advisories.filter((a) => !a.regionId || a.regionId === regionFile?.id);
    setShareUrl(`${location.origin}${location.pathname}#${encodeShare(state)}`);
    setDialog('share');
  };

  const selectCrossing = (c: Crossing) => {
    if (c.finding.kind === 'structure') setSelection({ kind: 'structure', id: c.finding.id });
    else setSelection({ kind: 'edge', edge: c.edge });
    setFocus({ bbox: [c.point[0], c.point[1], c.point[0], c.point[1]], nonce: Date.now() });
    setSheetOpen(true);
  };

  const onPick = (lngLat: [number, number]) => {
    const p: TripPoint = { kind: 'point', lon: lngLat[0], lat: lngLat[1] };
    if (pickMode === 'from') setFrom(p);
    if (pickMode === 'to') setTo(p);
    setPickMode(null);
    setSheetOpen(true);
  };

  const onSelectStructure = (id: string | null) => {
    if (id && tab === 'engineer') setAdvisoryTarget({ kind: 'structure', id });
    setSelection(id ? { kind: 'structure', id } : null);
    if (id) setSheetOpen(true);
  };

  const onSelectEdge = (edge: number) => {
    if (pickMode === 'edge') {
      const way = graph?.file.edges[edge]?.w;
      setAdvisoryTarget({ kind: 'edge', edge, ...(way ? { way } : {}) });
      setPickMode(null);
      return;
    }
    setSelection({ kind: 'edge', edge });
    setSheetOpen(true);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && pickMode) setPickMode(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [pickMode]);

  useEffect(() => {
    panelBody.current?.scrollTo({ top: 0 });
  }, [selection, tab]);

  const selectedFinding: EdgeFinding | null = useMemo(() => {
    if (!assessment || !selection) return null;
    if (selection.kind === 'structure') return assessment.structures.get(selection.id) ?? null;
    return assessment.edgeFindings.get(selection.edge)?.find((f) => f.offsetM === null) ?? null;
  }, [assessment, selection]);

  const machineText = `${profile.name}, ${loadLabel(profile, loadFraction)}`;
  const places = regionFile?.places ?? [];

  // --- Render -----------------------------------------------------------------
  let content;
  if (selectedFinding && graph) {
    content = (
      <StructureDetail
        finding={selectedFinding}
        regionStructure={
          selection?.kind === 'structure' ? graph.structures.get(selection.id) : undefined
        }
        machine={machine}
        units={settings.units}
        onClose={() => setSelection(null)}
        onAdvisory={() => {
          setAdvisoryTarget(
            selection?.kind === 'structure'
              ? { kind: 'structure', id: selection.id }
              : selection?.kind === 'edge'
                ? { kind: 'edge', edge: selection.edge }
                : null,
          );
          setSelection(null);
          setTab('engineer');
        }}
      />
    );
  } else if (tab === 'machines') {
    content = (
      <MachinesTab
        machines={machines}
        customIds={customIds}
        selectedId={profile.id}
        units={settings.units}
        onSelect={(id) => {
          setMachineId(id);
          setConfigId('');
          setTab('plan');
        }}
        onEdit={(p) => setEditing(p)}
        onDuplicate={(p) =>
          setEditing({
            ...structuredClone(p),
            id: `custom-${Date.now().toString(36)}`,
            name: `${p.name} (mine)`,
          })
        }
        onDelete={(id) => {
          setCustomMachines(customMachines.filter((m) => m.id !== id));
          if (machineId === id) setMachineId(PRESET_MACHINES[0]!.id);
        }}
        onNew={() => setEditing(blankProfile())}
      />
    );
  } else if (tab === 'engineer' && graph) {
    content = (
      <EngineerTab
        graph={graph}
        advisories={advisories}
        target={advisoryTarget}
        units={settings.units}
        picking={pickMode === 'edge'}
        onPickRoad={() => setPickMode(pickMode === 'edge' ? null : 'edge')}
        onAdd={(a) => {
          setAdvisories([...advisories, a]);
          setToast('Advisory added. Routes now respect it.');
        }}
        onRemove={(id) => setAdvisories(advisories.filter((a) => a.id !== id))}
        onImport={(list, source) => {
          const merged = mergeAdvisories(advisories, list);
          setAdvisories(merged);
          setToast(`Imported ${merged.length - advisories.length} advisories from ${source}.`);
        }}
        onShare={() => share(true)}
        onSelectTarget={(t) => {
          setAdvisoryTarget(t);
          if (t.kind === 'structure') setSelection({ kind: 'structure', id: t.id });
        }}
      />
    );
  } else {
    content = (
      <div class="stack">
        <MachineCard
          profile={profile}
          machine={machine}
          configId={cfgId}
          load={loadFraction}
          units={settings.units}
          onConfig={setConfigId}
          onLoad={setLoadFraction}
          onChange={() => setTab('machines')}
        />
        <TripCard
          from={from}
          to={to}
          places={places}
          pickMode={pickMode}
          onFrom={setFrom}
          onTo={setTo}
          onSwap={() => {
            setFrom(to);
            setTo(from);
          }}
          onPick={(m) => {
            setPickMode(m);
            if (m && window.innerWidth < 900) setSheetOpen(false);
          }}
        />
        {plan ? (
          <PlanResult
            plan={plan}
            profile={profile}
            steps={steps}
            units={settings.units}
            showAdvice={showAdvice}
            onSelectCrossing={selectCrossing}
            onShowAdvice={setShowAdvice}
            onUseLoad={(f) => setLoadFraction(Math.max(0, Math.min(1, f)))}
            onShare={() => share(false)}
            onFit={fitPlan}
          />
        ) : (
          assessment && <Overview assessment={assessment} machineLabel={machineText} />
        )}
        {(from && !start) || (to && !end) ? (
          <p class="form-error">That point is too far from any road in this region.</p>
        ) : null}
      </div>
    );
  }

  return (
    <div class={`app ${sheetOpen ? 'sheet-open' : 'sheet-peek'}`} data-theme={theme}>
      <aside class="panel" aria-label="Planner">
        <header class="topbar">
          <div class="brand">
            <img src={`${import.meta.env.BASE_URL}favicon.svg`} alt="" width={34} height={34} />
            <div class="brand__text">
              <span class="brand__name">Spanweight</span>
              <button
                type="button"
                class="region-link"
                onClick={() => setDialog('regions')}
                data-testid="region-chip"
                title="Change region"
              >
                {regionFile?.name ?? 'Loading region…'}
                <Icon name="chevron" size={13} />
              </button>
            </div>
          </div>
          <div class="topbar__actions">
            {!online && (
              <span
                class="offline"
                title="Offline: routes and bridge checks still work"
                data-testid="offline"
              >
                <Icon name="offline" size={15} /> Offline
              </span>
            )}
            <button
              type="button"
              class="icon-btn"
              aria-label={theme === 'dark' ? 'Switch to day theme' : 'Switch to night theme'}
              onClick={() =>
                setSettings({ ...settings, theme: theme === 'dark' ? 'light' : 'dark' })
              }
            >
              <Icon name={theme === 'dark' ? 'sun' : 'moon'} />
            </button>
            <button
              type="button"
              class="icon-btn"
              aria-label="Settings"
              onClick={() => setDialog('settings')}
              data-testid="open-settings"
            >
              <Icon name="settings" />
            </button>
            <button
              type="button"
              class="icon-btn"
              aria-label="About"
              onClick={() => setDialog('about')}
              data-testid="open-about"
            >
              <Icon name="info" />
            </button>
          </div>
          <button
            type="button"
            class="sheet-handle"
            aria-label={sheetOpen ? 'Collapse panel' : 'Expand panel'}
            onClick={() => setSheetOpen(!sheetOpen)}
          />
        </header>
        <nav class="tabs" role="tablist">
          {(
            [
              ['plan', 'Plan', 'route'],
              ['machines', 'Machines', 'machine'],
              ['engineer', 'Closures', 'shield'],
            ] as const
          ).map(([id, label, icon]) => (
            <button
              type="button"
              role="tab"
              aria-selected={tab === id && !selectedFinding}
              class={tab === id ? 'tab is-active' : 'tab'}
              onClick={() => {
                setTab(id);
                setSelection(null);
                setSheetOpen(true);
              }}
              data-testid={`tab-${id}`}
            >
              <Icon name={icon} size={16} /> {label}
            </button>
          ))}
        </nav>
        <div class="panel__body" ref={panelBody}>
          {regionError && <p class="form-error">{regionError}</p>}
          {regionFile?.fictional && tab === 'plan' && !selectedFinding && (
            <p class="ribbon">
              <Icon name="info" size={15} /> Fictional demo county — open your county's region file
              from the region menu.
            </p>
          )}
          {content}
        </div>
      </aside>

      <main class="map-wrap">
        {regionFile && (
          <MapView
            regionId={regionFile.id}
            initialBbox={regionFile.bbox}
            staticLayers={layers}
            dynamic={dynamic}
            places={places}
            endpoints={{
              ...(start ? { from: start.point } : {}),
              ...(end ? { to: end.point } : {}),
            }}
            selectedStructure={selection?.kind === 'structure' ? selection.id : null}
            theme={theme}
            basemap={settings.basemap && regionFile.basemap !== false && online}
            pickMode={pickMode}
            focus={focus}
            onPick={onPick}
            onSelectStructure={onSelectStructure}
            onSelectEdge={onSelectEdge}
          />
        )}
        {pickMode && (
          <div class="pick-banner" role="status">
            <Icon name="crosshair" size={16} />
            {pickMode === 'edge'
              ? 'Tap the road to close or restrict'
              : pickMode === 'from'
                ? 'Tap the start point'
                : 'Tap the destination'}
            <button type="button" class="btn btn--sm btn--ghost" onClick={() => setPickMode(null)}>
              Cancel
            </button>
          </div>
        )}
        <div class="legend" aria-label="Legend">
          <span>
            <i class="dot dot--pass" /> Clears
          </span>
          <span>
            <i class="dot dot--caution" /> Caution
          </span>
          <span>
            <i class="dot dot--fail" /> Fails
          </span>
          <span>
            <i class="line line--safe" /> Clear route
          </span>
          <span>
            <i class="line line--shortest" /> Shortest, blocked
          </span>
        </div>
      </main>

      {dialog === 'settings' && (
        <SettingsDialog
          settings={settings}
          region={regionFile}
          onChange={setSettings}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog === 'about' && <AboutDialog region={regionFile} onClose={() => setDialog(null)} />}
      {dialog === 'regions' && (
        <RegionsDialog
          regions={regions}
          currentId={regionFile?.id}
          onOpen={(r) => {
            if (r.id !== regionFile?.id) {
              setFrom(undefined);
              setTo(undefined);
              setSelection(null);
              setRegionId(r.id);
            }
            setDialog(null);
          }}
          onImport={async (data) => {
            const entry = await importRegion(data);
            setRegions(await listRegions());
            setFrom(undefined);
            setTo(undefined);
            setRegionId(entry.id);
            setDialog(null);
            setToast(`Saved “${entry.name}” on this device.`);
          }}
          onRemove={(r) => {
            void removeImportedRegion(r.id).then(async () => {
              setRegions(await listRegions());
              if (r.id === regionFile?.id) setRegionId('demo');
            });
          }}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog === 'share' && (
        <Dialog title="Share this route" onClose={() => setDialog(null)}>
          <div class="stack">
            <p>
              Anyone with the link sees the same machine, load, trip and verdicts — offline too,
              once the app is installed.
            </p>
            <input
              class="share-url"
              readOnly
              value={shareUrl}
              data-testid="share-url"
              onFocus={(e) => (e.currentTarget as HTMLInputElement).select()}
            />
            <div class="row">
              <button
                type="button"
                class="btn btn--primary"
                onClick={() => {
                  void navigator.clipboard
                    ?.writeText(shareUrl)
                    .then(() => setToast('Link copied.'))
                    .catch(() => setToast('Select the link and copy it.'));
                }}
              >
                <Icon name="copy" size={16} /> Copy link
              </button>
              {typeof navigator.share === 'function' && (
                <button
                  type="button"
                  class="btn"
                  onClick={() =>
                    void navigator
                      .share({ title: 'Spanweight route', url: shareUrl })
                      .catch(() => undefined)
                  }
                >
                  <Icon name="share" size={16} /> Share…
                </button>
              )}
            </div>
          </div>
        </Dialog>
      )}
      {editing && (
        <MachineEditor
          initial={editing}
          units={settings.units}
          onClose={() => setEditing(null)}
          onSave={(p) => {
            const exists = customMachines.some((m) => m.id === p.id);
            setCustomMachines(
              exists ? customMachines.map((m) => (m.id === p.id ? p : m)) : [...customMachines, p],
            );
            setMachineId(p.id);
            setConfigId('');
            setEditing(null);
            setTab('plan');
            setToast(`Saved “${p.name}”.`);
          }}
        />
      )}
      {toast && (
        <div class="toast" role="status" data-testid="toast">
          {toast}
        </div>
      )}
    </div>
  );
}

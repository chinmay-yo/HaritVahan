// Cars (ADR-0014): cradle-to-grave screening comparison of popular electric, strong-hybrid and combustion cars sold in
// India, by phase and by component, with a recyclability index at end of life. All numbers come from lca_core.vehicles
// through /api/v1/vehicles; settings live in the URL (?grid=&life=&car=&vs=&tab=&add=) so every view can be linked.
// Cars added in the workbench (ADR-0015) join every view and are marked Added.
import { Button, ErrorState, EvRoadScene, Icon, Notice, PageHeader, Panel, Segmented, Skeleton, Tabs } from "../../components";
import { useWorkbench } from "../../app/workbench";
import { setQuery } from "../../app/router";
import { fmtNum } from "../../lib/format";
import { api } from "../../services/api";
import { useQuery } from "../../services/query";
import { AddCarDialog } from "./AddCarDialog";
import { AddedCarPanel } from "./AddedCar";
import { CarSources } from "./CarSources";
import { CarStrip } from "./CarStrip";
import { CarWeb } from "./CarWeb";
import { ComponentHeatmap } from "./ComponentHeatmap";
import { EndOfLife } from "./EndOfLife";
import { GridShift } from "./GridShift";
import { LifetimeRace } from "./LifetimeRace";
import { PhaseBars } from "./PhaseBars";
import { ProbabilityGrid } from "./ProbabilityGrid";
import { GRID_OPTIONS, LIFETIMES, carSettings, defaultComparator, findings, kmText, lakhText, selectedCar } from "./carsData";
import s from "./cars.module.css";

const TABS = [
  { key: "compare", label: "Compare" },
  { key: "inside", label: "Inside a car" },
  { key: "eol", label: "End of life" },
  { key: "sources", label: "Sources and method" },
];

export function CarsPage() {
  const wb = useWorkbench();
  const query = wb.route.query;
  const { grid, lifetime } = carSettings(query);
  const tab = TABS.some((t) => t.key === query.tab) ? query.tab : "compare";
  const catalog = useQuery("cars:catalog", (sig) => api.vehicles(sig));
  const cmp = useQuery(`cars:compare:${grid}:${lifetime}`, (sig) => api.vehiclesCompare(grid, lifetime, sig));
  const rows = cmp.data?.vehicles ?? [];
  const car = selectedCar(rows, query.car);
  const other = defaultComparator(rows, car, query.vs);
  const detail = useQuery(car ? `cars:detail:${car.id}:${grid}:${lifetime}` : null, (sig) => api.vehicleDetail(car!.id, grid, lifetime, sig));
  const select = (id: string) => setQuery({ car: id, vs: null });
  const statement = cmp.data?.statement ?? catalog.data?.statement;
  const added = rows.filter((r) => r.origin === "USER").length;

  return (
    <div className={s.page}>
      <PageHeader title="Cars"
        description={<>Lifetime greenhouse-gas emissions of ten cars popular in India: five electric cars from five brands, two strong hybrids, and the best-selling petrol, diesel and CNG cars{added ? <>, plus {added === 1 ? "one car" : `${added} cars`} added in this workbench</> : null}. Each is followed from making its parts and battery to driving {kmText(lifetime)} and servicing it, then scored for how much of it is recovered when it is scrapped.</>}
        actions={<Button onClick={() => setQuery({ add: "1" })} disabled={wb.readOnly} testId="add-car"
          title={wb.readOnly ? "This deployment is a read-only demo: adding cars is disabled" : "Add a car to the comparison from its published figures"}>
          <Icon name="plus" size={14} />Add a car</Button>} />
      <EvRoadScene source={grid === "solar" || grid === "decarbonising" ? grid : "today"} testId="cars-road"
        title={cmp.data?.grid.label ?? GRID_OPTIONS.find((o) => o.value === grid)?.label ?? "Today's grid"}
        detail={cmp.data ? `${fmtNum(cmp.data.grid.factor_kg_per_kwh, 3)} kg CO₂e per kWh at the plug` : undefined} />
      {statement && <Notice tone="info" testId="cars-statement">{statement}</Notice>}

      <div className={s.settings} data-testid="car-settings">
        <div className={s.setting}>
          <span className={s.settingLabel}>Charging electricity</span>
          <Segmented label="Charging electricity" value={grid} onChange={(v) => setQuery({ grid: v === "today" ? null : v })} options={GRID_OPTIONS} />
        </div>
        <div className={s.setting}>
          <span className={s.settingLabel}>Lifetime distance</span>
          <Segmented label="Lifetime distance" value={String(lifetime)} onChange={(v) => setQuery({ life: v === "150000" ? null : v })}
            options={LIFETIMES.map((l) => ({ value: String(l), label: lakhText(l) }))} />
        </div>
        {cmp.data && (
          <p className={s.settingsNote} data-testid="car-grid-factor">
            Each kWh at the plug carries <b>{fmtNum(cmp.data.grid.factor_kg_per_kwh, 3)} kg CO₂e</b>{grid === "decarbonising" ? `, averaged over ${fmtNum(cmp.data.grid.years, 1)} years of a grid falling ${fmtNum(cmp.data.grid.decline_per_year * 100, 1)}% a year` : grid === "solar" ? " from rooftop solar" : ", from the CEA grid with losses and upstream fuel"}. Petrol, diesel and CNG cars do not change with this setting.
          </p>
        )}
      </div>

      {cmp.error ? <ErrorState error={cmp.error} title="The car comparison did not load" onRetry={cmp.refetch} />
        : !cmp.data || !car ? <Skeleton lines={14} />
        : (
          <>
            <CarStrip rows={rows} selected={car.id} onSelect={select} />
            <div>
              <Tabs tabs={TABS} active={tab} onChange={(k) => setQuery({ tab: k === "compare" ? null : k })} label="Car views" idPrefix="cars" />
              <div className={s.tabPanel} role="tabpanel" id={`cars-panel-${tab}`} aria-labelledby={`cars-tab-${tab}`}>
                {tab === "compare" && (
                  <>
                    <div className={s.split}>
                      <PhaseBars cmp={cmp.data} selected={car.id} onSelect={select} />
                      <div className={s.stack}>
                        <Panel title="What the numbers say" subtitle={`${cmp.data.grid.label}, ${kmText(lifetime)}`} testId="car-findings">
                          <ul className={s.findings}>{findings(cmp.data).map((f) => <li key={f}>{f}</li>)}</ul>
                        </Panel>
                        <GridShift lifetime={lifetime} current={grid} selected={car.id} onSelect={select} />
                      </div>
                    </div>
                    <div className={s.split}>
                      <LifetimeRace cmp={cmp.data} car={car} other={other} onOther={(id) => setQuery({ vs: id })} />
                      <ProbabilityGrid cmp={cmp.data} selected={car.id} other={other?.id} onPick={(ev, o) => setQuery({ car: ev, vs: o })} />
                    </div>
                  </>
                )}
                {tab === "inside" && (
                  <>
                    <CarWeb vehicleId={car.id} grid={grid} lifetime={lifetime} detail={detail.data?.id === car.id ? detail.data : undefined} />
                    <ComponentHeatmap cmp={cmp.data} selected={car.id} onSelect={select} />
                  </>
                )}
                {tab === "eol" && <EndOfLife cmp={cmp.data} car={car} detail={detail.data?.id === car.id ? detail.data : undefined} onSelect={select} />}
                {tab === "sources" && car.origin === "USER" && <AddedCarPanel car={car} onRemoved={() => setQuery({ car: null, vs: null })} />}
                {tab === "sources" && (catalog.data
                  ? <CarSources catalog={catalog.data} cmp={cmp.data} detail={detail.data?.id === car.id ? detail.data : undefined} />
                  : catalog.error ? <ErrorState error={catalog.error} title="The car catalogue did not load" onRetry={catalog.refetch} /> : <Skeleton lines={8} />)}
              </div>
            </div>
          </>
        )}
      {query.add === "1" && (
        <AddCarDialog grid={grid} lifetime={lifetime} rows={rows} onClose={() => setQuery({ add: null })}
          onAdded={(id) => setQuery({ add: null, car: id, vs: null })} />
      )}
    </div>
  );
}

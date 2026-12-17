import { useEffect, useMemo, useState } from "react";
import "./App.css";
import { allocatePower } from "./utils/allocation.js";
import { summarizeAgentActivity } from "./utils/agent-summary.js";

const INITIAL_LOADS = [
  { id: "water", name: "GW-NORTH-019", label: "Water pump · North wing", kind: "Critical", priority: 1, demandKw: 0.82, minimumKw: 0.82, enabled: true, signal: 74, lastSeen: "06:48:42" },
  { id: "cold", name: "NODE-7F2A", label: "Cold storage · Lab 02", kind: "Critical", priority: 1, demandKw: 0.68, minimumKw: 0.68, enabled: true, signal: 59, lastSeen: "06:48:36" },
  { id: "hvac", name: "GW-DELTA-004", label: "HVAC systems · Building A", kind: "Standard", priority: 2, demandKw: 1.48, minimumKw: 0.85, enabled: true, signal: 85, lastSeen: "06:48:21" },
  { id: "lighting", name: "GW-SIGMA-008", label: "Lighting · Campus zones", kind: "Standard", priority: 3, demandKw: 0.91, minimumKw: 0.45, enabled: true, signal: 68, lastSeen: "06:47:54" },
  { id: "ev", name: "NODE-3C11", label: "EV charging · North lot", kind: "Flexible", priority: 4, demandKw: 1.36, minimumKw: 0, enabled: true, signal: 43, lastSeen: "06:48:08" },
];

const WHATSAPP_SUPPORT_NUMBER = "923445531997";
const DATABASE_LOAD_NAMES = {
  water: "Water pumps",
  cold: "Cold storage",
  hvac: "HVAC systems",
  lighting: "Lighting",
  ev: "EV charging",
};

const NAV_ITEMS = [
  ["Overview", "grid"],
  ["IoT Monitor", "radar"],
  ["Agent Ledger", "ledger"],
  ["Cluster Lab", "lab"],
  ["Vault Health", "vault"],
  ["Contact Desk", "contact"],
];

function Icon({ name, size = 18 }) {
  const paths = {
    grid: <><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/></>,
    bolt: <path d="M13 2 4.5 13h6L9.5 22 19 10.5h-6L13 2Z"/>,
    radar: <><circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/><path d="M12 12 18 6M12 4V2m8 10h2"/></>,
    agents: <><circle cx="12" cy="5" r="2"/><circle cx="5" cy="18" r="2"/><circle cx="19" cy="18" r="2"/><path d="m10.5 7-4 9m7-9 4 9M7 18h10"/></>,
    ledger: <><path d="M6 3h12v18H6z"/><path d="M9 7h6M9 11h6M9 15h4"/></>,
    lab: <><path d="M9 3h6M10 3v6l-5 9a2 2 0 0 0 2 3h10a2 2 0 0 0 2-3l-5-9V3"/><path d="M7 16h10"/></>,
    vault: <><rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="12" cy="12" r="4"/><circle cx="12" cy="12" r="1"/></>,
    bell: <><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9"/><path d="M10 20h4"/></>,
    shield: <path d="M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11Z"/>,
    contact: <><path d="M4 5h16v12H8l-4 4z"/><path d="M8 9h8m-8 4h5"/></>,
    arrow: <><path d="M7 17 17 7M7 7h10v10"/></>,
    check: <path d="m5 12 4 4L19 6"/>,
    search: <><circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/></>,
    download: <><path d="M12 3v12m-5-5 5 5 5-5"/><path d="M5 19h14"/></>,
    clock: <><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></>,
    close: <><path d="m6 6 12 12M18 6 6 18"/></>,
  };
  return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">{paths[name]}</svg>;
}

function PageHeading({ eyebrow, title, description, status = "SIMULATION MODE" }) {
  return (
    <div className="page-heading">
      <div><p>{eyebrow}</p><h1>{title}</h1><span>{description}</span></div>
      <span className="page-status"><i />{status}</span>
    </div>
  );
}

function Metric({ label, value, detail, icon = "bolt", tone = "" }) {
  return (
    <article className="metric-card">
      <span className={`metric-icon ${tone}`}><Icon name={icon} size={17}/></span>
      <small>{label}</small><strong>{value}</strong><span className="metric-detail">{detail}</span>
    </article>
  );
}

function SignalBar({ value }) {
  return <div className="signal-track"><span style={{ width: `${value}%` }}/></div>;
}

function ActivityChart() {
  const actual = "0,156 38,146 74,152 112,121 148,132 184,97 219,114 254,74 290,96 326,61 362,82 398,39 434,69 470,23 506,52 542,16 578,37 614,8 650,29 700,-2";
  const baseline = "0,163 38,157 74,160 112,143 148,149 184,129 219,137 254,116 290,127 326,106 362,114 398,96 434,105 470,82 506,91 542,74 578,87 614,61 650,72 700,54";
  return (
    <svg className="activity-chart" viewBox="0 0 700 190" preserveAspectRatio="none" role="img" aria-label="Illustrative simulated telemetry trend">
      <defs><linearGradient id="area" x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stopColor="#26d6a0" stopOpacity=".22"/><stop offset="100%" stopColor="#26d6a0" stopOpacity="0"/></linearGradient></defs>
      {[30, 70, 110, 150].map((y) => <line key={y} x1="0" x2="700" y1={y} y2={y} className="chart-grid"/> )}
      <polygon points={`0,190 ${actual} 700,190`} fill="url(#area)"/>
      <polyline points={actual} fill="none" stroke="#38d7a3" strokeWidth="2.5" vectorEffect="non-scaling-stroke"/>
      <polyline points={baseline} fill="none" stroke="#66858a" strokeWidth="1.2" strokeDasharray="5 6" vectorEffect="non-scaling-stroke"/>
    </svg>
  );
}

function LoadRow({ load, allocated, onToggle }) {
  const ratio = load.demandKw ? Math.min(100, allocated / load.demandKw * 100) : 0;
  const state = !load.enabled ? "Off · sim" : ratio >= 99 ? "Supplied" : ratio > 0 ? "Balanced" : "Waiting";
  return (
    <div className="load-table-row">
      <div className="device-identity"><span className={`node-dot ${load.enabled ? "" : "offline"}`}/><div><strong>{load.name}</strong><small>{load.label}</small></div></div>
      <span className={`priority-tag ${load.kind.toLowerCase()}`}>{load.kind}</span>
      <div className="device-allocation"><div><strong>{allocated.toFixed(2)} kW</strong><small>of {load.demandKw.toFixed(2)} kW</small></div><SignalBar value={ratio}/></div>
      <span className={`state-tag ${load.enabled ? "ok" : "dim"}`}><i/>{state}</span>
      <button type="button" className={`switch ${load.enabled ? "on" : ""}`} onClick={() => onToggle(load.id)} aria-label={`${load.enabled ? "Disable" : "Enable"} ${load.name}`} aria-pressed={load.enabled}><i/></button>
    </div>
  );
}

function OverviewPage({ loads, allocation, demand, allocated, capacity, utilization, onToggle, onNavigate }) {
  const [events, setEvents] = useState([
    ["GW-NORTH-019", "Sample meter event", "06:48:42", "Demo"],
    ["NODE-7F2A", "Sample payload accepted", "06:48:36", "Demo"],
    ["GW-DELTA-004", "Sample gateway heartbeat", "06:48:21", "Demo"],
  ]);
  const [recentRunCount, setRecentRunCount] = useState(0);
  const [cycleSaving, setCycleSaving] = useState(false);
  const [cycleError, setCycleError] = useState("");
  const [savedRun, setSavedRun] = useState(null);
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/allocation-runs", { credentials: "same-origin", signal: controller.signal })
      .then(async (response) => {
        const payload = await response.json();
        if (!response.ok) throw new Error(payload.error || "Could not load saved allocation runs.");
        setRecentRunCount(payload.runs.length);
        if (payload.runs.length > 0) setSavedRun(payload.runs[0]);
      })
      .catch((error) => {
        if (error.name !== "AbortError") {
          setCycleError(error instanceof Error ? error.message : "Could not load saved allocation runs.");
        }
      });
    return () => controller.abort();
  }, []);

  async function runCycle() {
    setCycleSaving(true);
    setCycleError("");
    try {
      const response = await fetch("/api/allocation-runs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({
          capacityKw: capacity,
          enabledLoadNames: loads.filter((load) => load.enabled).map((load) => DATABASE_LOAD_NAMES[load.id]),
        }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "Could not save this allocation run.");
      setRecentRunCount((count) => Math.min(20, count + 1));
      setSavedRun(payload.run);
      setEvents((current) => [["SYSTEM", "Priority allocation saved to PostgreSQL", "Just now", "Policy"], ...current].slice(0, 4));
    } catch (error) {
      setCycleError(error instanceof Error ? error.message : "Could not reach the allocation API.");
    } finally {
      setCycleSaving(false);
    }
  }
  return (
    <>
      <PageHeading eyebrow="edge_plane // infrastructure_node" title="Operational overview" description="A simulation command surface for connected gateways, autonomous agents, and signed telemetry." status="LOCAL SIMULATION"/>
      <div className="overview-grid">
        <section className="panel stream-panel">
          <div className="panel-title"><div><small>01 / INGRESS LATTICE</small><h2>Edge event stream</h2></div><span className="live-tag"><i/>SIMULATED</span></div>
          <p className="panel-subtitle">Sample device activity across the demo fleet</p>
          <div className="stream-rate">{events.length} <small>SAMPLE EVENTS</small></div>
          <div className="stream-events">
            {events.map(([node, text, time, status], index) => <article className="stream-event" key={`${node}-${time}-${index}`}><div><strong>{node}</strong><time>{time}</time></div><p>{text}</p><div className="event-status"><span>{status.toUpperCase()}</span><strong>{loads[index % loads.length]?.signal ?? 74}% SIGNAL</strong></div><SignalBar value={loads[index % loads.length]?.signal ?? 74}/></article>)}
          </div>
          <button type="button" className="panel-link" onClick={() => onNavigate("IoT Monitor")}>Open IoT monitor <Icon name="arrow" size={13}/></button>
        </section>

        <section className="panel activity-panel">
          <div className="panel-title"><div><small>02 / OPERATIONAL GRID</small><h2>Energy activity monitor</h2></div><span className="live-tag"><i/>LOCAL DATA</span></div>
          <p className="panel-subtitle">Illustrative load behavior · generated demo profile</p>
          <div className="overview-kpis">
            <div><small>CONNECTED LOADS</small><strong>{loads.filter((load) => load.enabled).length}</strong><span>demo nodes</span></div>
            <div><small>REQUESTED DEMAND</small><strong>{demand.toFixed(2)}<em> kW</em></strong><span>current scenario</span></div>
            <div><small>RECENT SAVED CYCLES</small><strong>{recentRunCount}</strong><span>latest 20 for this account</span></div>
          </div>
          <div className="chart-heading"><strong>{allocated.toFixed(2)} kW <small>allocated</small></strong><span>CAPACITY {capacity.toFixed(1)} kW</span></div>
          <div className="chart-box"><ActivityChart/><div className="chart-axis"><span>06:00</span><span>09:00</span><span>12:00</span><span>15:00</span><span>NOW</span></div></div>
          <div className="chart-legend"><span><i/>Site demand</span><span><i className="legend-dashed"/>Reference profile</span><small>SIMULATED · NOT LIVE METER DATA</small></div>
          <div className="overview-actions"><button className="primary-button" type="button" onClick={runCycle} disabled={cycleSaving}><Icon name="agents" size={15}/>{cycleSaving ? "Saving allocation..." : "Run balancing cycle"}</button><button type="button" className="outline-button" onClick={() => onNavigate("Cluster Lab")}>Open Cluster Lab</button></div>
          {cycleError && <p className="session-error" role="alert">{cycleError}</p>}
          {savedRun && <p className="allocation-save-note" role="status">Saved to PostgreSQL · Run #{savedRun.id} · {Number(savedRun.allocatedKw).toFixed(2)} kW allocated</p>}
        </section>

        <aside className="overview-side">
          <article className="panel aggregate-card"><div className="panel-title"><small>Active site capacity</small><span className="tiny-icon"><Icon name="bolt" size={13}/></span></div><strong>{capacity.toFixed(1)} <small>kW</small></strong><p>North Campus · demo profile</p><div className="mini-bars">{[32,45,41,57,51,66,61,72,68,82].map((height,index)=><i key={index} style={{height:`${height}%`}}/>)}</div><span className="aggregate-foot">{utilization.toFixed(0)}% ALLOCATED</span></article>
          <article className="panel aggregate-card"><div className="panel-title"><small>Allocation headroom</small><span className="tiny-icon"><Icon name="shield" size={13}/></span></div><strong>{Math.max(0, capacity - allocated).toFixed(2)} <small>kW</small></strong><p>Priority rule set · V1.2</p><div className="headroom-meter"><i style={{width:`${100-utilization}%`}}/></div><span className="aggregate-foot">{Math.max(0, demand - allocated).toFixed(2)} kW unmet demand</span></article>
          <article className="panel posture-card"><div className="posture-emblem"><Icon name="shield" size={19}/></div><div><strong>Telemetry-only prototype</strong><span>No physical control commands</span></div><i className="posture-dot"/></article>
        </aside>
      </div>
      <div className="overview-loads panel">
        <div className="section-title"><div><small>FLEET SNAPSHOT</small><h2>Priority allocation</h2></div><button type="button" className="panel-link" onClick={() => onNavigate("IoT Monitor")}>View all devices <Icon name="arrow" size={13}/></button></div>
        <div className="load-table-head"><span>DEVICE / ZONE</span><span>PRIORITY</span><span>ALLOCATION</span><span>SIM STATE</span><span>POWER</span></div>
        {loads.slice(0,3).map((load) => <LoadRow key={load.id} load={load} allocated={allocation[load.id] || 0} onToggle={onToggle}/>)}
      </div>
    </>
  );
}

function IoTPage({ loads, allocation, demand, capacity, onToggle }) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("All devices");
  const [telemetryDevices, setTelemetryDevices] = useState([]);
  const [telemetryLoading, setTelemetryLoading] = useState(true);
  const [telemetryError, setTelemetryError] = useState("");
  useEffect(() => {
    let disposed = false;
    async function refreshTelemetry() {
      try {
        const response = await fetch("/api/telemetry/latest", { credentials: "same-origin" });
        const payload = await response.json();
        if (!response.ok) throw new Error(payload.error || "Could not load real device readings.");
        if (!disposed) {
          setTelemetryDevices(payload.devices);
          setTelemetryError("");
          setTelemetryLoading(false);
        }
      } catch (error) {
        if (!disposed) {
          setTelemetryError(error instanceof Error ? error.message : "Could not load real device readings.");
          setTelemetryLoading(false);
        }
      }
    }
    refreshTelemetry();
    const intervalId = setInterval(refreshTelemetry, 5000);
    return () => {
      disposed = true;
      clearInterval(intervalId);
    };
  }, []);
  const visibleLoads = loads.filter((load) => {
    const matchesQuery = `${load.name} ${load.label}`.toLowerCase().includes(query.toLowerCase());
    const matchesFilter = filter === "All devices" || (filter === "Enabled (simulation)" ? load.enabled : !load.enabled);
    return matchesQuery && matchesFilter;
  });
  return (
    <>
      <PageHeading eyebrow="edge_plane // device_registry" title="IoT monitor" description="Inspect simulated gateway status alongside read-only sensor telemetry from registered devices." status={telemetryDevices.some((device) => device.reading) ? "REAL TELEMETRY ACTIVE" : "AWAITING DEVICE DATA"}/>
      <div className="metric-grid four"><Metric label="REGISTERED NODES" value={loads.length} detail="sample devices" icon="radar"/><Metric label="ENABLED LOADS" value={loads.filter((load) => load.enabled).length} detail="local simulation state" icon="check" tone="green"/><Metric label="REQUESTED LOAD" value={`${demand.toFixed(2)} kW`} detail="enabled devices" icon="bolt"/><Metric label="SITE CAPACITY" value={`${capacity.toFixed(1)} kW`} detail="scenario setting" icon="shield" tone="amber"/></div>
      <section className="panel data-panel telemetry-panel">
        <div className="data-toolbar"><div><small>READ-ONLY METER DATA</small><h2>Latest device telemetry</h2><p>MQTT measurements saved by the backend · refreshes every 5 seconds</p></div><span className={`live-tag ${telemetryDevices.some((device) => device.reading) ? "telemetry-live" : ""}`}><i/>{telemetryDevices.some((device) => device.reading) ? "REAL READINGS" : "NO LIVE DATA"}</span></div>
        {telemetryError && <p className="session-error" role="alert">{telemetryError}</p>}
        {telemetryLoading ? <div className="empty-state">Loading registered device readings…</div> : telemetryDevices.map((device) => (
          <article className="telemetry-reading-row" key={device.deviceId}>
            <strong>{device.deviceId}</strong>
            {device.reading ? <div><span>{device.reading.voltageV?.toFixed(1) ?? "—"} V · {device.reading.currentA?.toFixed(2) ?? "—"} A · {device.reading.powerKw.toFixed(3)} kW · {device.reading.energyKwh?.toFixed(2) ?? "—"} kWh</span><small>{device.reading.quality.toUpperCase()} · {new Date(device.reading.measuredAt).toLocaleString()}</small></div> : <span className="telemetry-waiting">Awaiting hardware / MQTT telemetry</span>}
          </article>
        ))}
      </section>
      <section className="panel data-panel">
        <div className="data-toolbar"><div><small>GATEWAY REGISTRY</small><h2>Device inventory</h2><p>Sample node records · switches change simulation state only</p></div><div className="table-controls"><label className="search-field"><Icon name="search" size={15}/><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search device or zone"/></label><select value={filter} onChange={(event) => setFilter(event.target.value)} aria-label="Filter simulation state"><option>All devices</option><option>Enabled (simulation)</option><option>Disabled (simulation)</option></select></div></div>
        <div className="load-table-head"><span>DEVICE / ZONE</span><span>PRIORITY</span><span>ALLOCATION</span><span>SIM STATE</span><span>POWER</span></div>
        {visibleLoads.length ? visibleLoads.map((load) => <LoadRow key={load.id} load={load} allocated={allocation[load.id] || 0} onToggle={onToggle}/>) : <div className="empty-state">No devices match this filter.</div>}
      </section>
      <div className="two-col lower-panels"><article className="panel"><div className="section-title"><div><small>LINK QUALITY</small><h2>Gateway signal health</h2></div><span className="soft-tag">SAMPLE VALUES</span></div>{loads.map((load) => <div className="health-line" key={load.id}><span>{load.name}</span><SignalBar value={load.signal}/><strong>{load.signal}%</strong></div>)}</article><article className="panel"><div className="section-title"><div><small>DEVICE POLICY</small><h2>Control boundary</h2></div><Icon name="shield" size={18}/></div><p className="body-copy">Power switches update this local simulation only. No relay command is sent to physical equipment.</p><div className="notice-box"><Icon name="check" size={15}/><span>Critical loads are considered before standard and flexible demand.</span></div></article></div>
    </>
  );
}

function AgentPage() {
  const [showRuns, setShowRuns] = useState(false);
  const [runs, setRuns] = useState([]);
  const [devices, setDevices] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const summary = useMemo(
    () => summarizeAgentActivity({ runs, devices }),
    [runs, devices],
  );

  useEffect(() => {
    let disposed = false;
    let refreshing = false;
    const controller = new AbortController();
    async function refresh() {
      if (refreshing) return;
      refreshing = true;
      try {
        const [runsResponse, telemetryResponse] = await Promise.all([
          fetch("/api/allocation-runs", { credentials: "same-origin", signal: controller.signal }),
          fetch("/api/telemetry/latest", { credentials: "same-origin", signal: controller.signal }),
        ]);
        const [runsPayload, telemetryPayload] = await Promise.all([
          runsResponse.json(),
          telemetryResponse.json(),
        ]);
        if (!runsResponse.ok) throw new Error(runsPayload.error || "Could not load allocation history.");
        if (!telemetryResponse.ok) throw new Error(telemetryPayload.error || "Could not load device telemetry.");
        if (!disposed) {
          setRuns(runsPayload.runs);
          setDevices(telemetryPayload.devices);
          setError("");
          setLoading(false);
        }
      } catch (requestError) {
        if (!disposed && requestError.name !== "AbortError") {
          setError(requestError instanceof Error ? requestError.message : "Could not load agent activity.");
          setLoading(false);
        }
      } finally {
        refreshing = false;
      }
    }

    refresh();
    const intervalId = setInterval(refresh, 15000);
    return () => {
      disposed = true;
      clearInterval(intervalId);
      controller.abort();
    };
  }, []);

  return (
    <>
      <PageHeading eyebrow="agent_fabric // decision_trace" title="Agent ledger" description="Live telemetry freshness, saved allocation cycles, and measured energy summaries." status={loading ? "CHECKING SERVICES" : summary.activeMeters ? "LIVE DATA AVAILABLE" : "NO LIVE DATA"}/>
      <div className="metric-grid three"><Metric label="LIVE METERS" value={`${summary.activeMeters} / ${summary.totalMeters}`} detail="read within the last 30 seconds" icon="radar"/><Metric label="RECENT SAVED CYCLES" value={runs.length} detail="latest 20 for this account" icon="ledger" tone="green"/><Metric label="LATEST POLICY" value={summary.latestRun?.policyVersion || "—"} detail={summary.latestRun ? `run #${summary.latestRun.id}` : "no saved run yet"} icon="shield" tone="amber"/></div>
      {error && <p className="session-error" role="alert">{error}</p>}
      <section className="section-title section-title-spaced"><div><small>IMPLEMENTED SOFTWARE ROLES</small><h2>Agent registry</h2></div><span className="soft-tag">RULE-BASED · READ-ONLY</span></section>
      {loading ? <div className="panel empty-state">Loading live agent inputs…</div> : <div className="agent-card-grid">{summary.agents.map((agent) => <article className="panel agent-card" key={agent.id}><div className="agent-card-top"><span className="agent-avatar"><Icon name={agent.icon} size={18}/></span><span className={`status-tag ${agent.status.toLowerCase()}`}><i/>{agent.status}</span></div><small>{agent.role}</small><h2>{agent.name}</h2><p>{agent.detail}</p><div className="agent-card-foot"><span>OBSERVED ACTIVITY</span><strong>{agent.runs}</strong></div></article>)}</div>}
      <section className="panel data-panel decision-panel"><div className="data-toolbar"><div><small>DATABASE-BACKED HISTORY</small><h2>Recent allocation cycles</h2><p>Saved runs for your account; refreshes every 15 seconds.</p></div><button className="outline-button" type="button" onClick={() => setShowRuns((value) => !value)}>{showRuns ? "Hide details" : "Show details"}</button></div>
        {loading ? <div className="empty-state">Loading saved cycles…</div> : runs.length === 0 ? <div className="empty-state">No allocation cycles saved for this account. Run one from Operational overview.</div> : runs.map((run, index) => <div className="decision-row" key={run.id}><span className="decision-number">{String(index + 1).padStart(2, "0")}</span><div><strong>Run #{run.id} · {Number(run.allocatedKw).toFixed(2)} kW allocated</strong><p>{Number(run.requestedKw).toFixed(2)} kW requested · {Number(run.curtailedKw).toFixed(2)} kW curtailed · {Number(run.capacityKw).toFixed(2)} kW capacity.</p>{showRuns && <small className="expanded-detail">{run.policyVersion} · saved {new Date(run.createdAt).toLocaleString()}</small>}</div><span className="decision-result">SAVED</span></div>)}
      </section>
      <section className="panel data-panel decision-panel"><div className="data-toolbar"><div><small>MEASURED INPUT SUMMARY</small><h2>Latest telemetry aggregates</h2><p>Only readings newer than 30 seconds are included; not an emissions or savings estimate.</p></div></div><div className="overview-kpis"><div><small>ACTIVE METERS</small><strong>{summary.activeMeters}</strong><span>fresh readings</span></div><div><small>MEASURED POWER</small><strong>{summary.livePowerKw.toFixed(3)}<em> kW</em></strong><span>sum of active meters</span></div><div><small>REPORTED ENERGY</small><strong>{summary.reportedEnergyKwh.toFixed(2)}<em> kWh</em></strong><span>sum of meter counters</span></div></div></section>
    </>
  );
}

function ClusterPage({ loads, capacity }) {
  const [scenario, setScenario] = useState("Peak demand");
  const [scenarioCapacity, setScenarioCapacity] = useState(capacity);
  const [result, setResult] = useState(null);
  const demandFactor = scenario === "Peak demand" ? 1.25 : scenario === "Low demand" ? 0.75 : 1;
  const scenarioLoads = loads.map((load) => ({ ...load, demandKw: load.demandKw * demandFactor, minimumKw: load.minimumKw * demandFactor }));
  const scenarioDemand = scenarioLoads.filter((load) => load.enabled).reduce((sum, load) => sum + load.demandKw, 0);
  function runSimulation() {
    const adjusted = scenario === "Reduced supply" ? Math.min(scenarioCapacity, 3) : scenarioCapacity;
    const allocations = allocatePower(scenarioLoads, adjusted);
    const total = Object.values(allocations).reduce((sum, value) => sum + value, 0);
    setResult({ allocations, total, curtailed: Math.max(0, scenarioDemand - total), capacity: adjusted });
  }
  const defaultCapacity = scenario === "Reduced supply" ? Math.min(scenarioCapacity, 3) : scenarioCapacity;
  const defaultAllocation = allocatePower(scenarioLoads, defaultCapacity);
  const activeResult = result || { allocations: defaultAllocation, total: Object.values(defaultAllocation).reduce((sum, value) => sum + value, 0), curtailed: Math.max(0, scenarioDemand - defaultCapacity), capacity: defaultCapacity };
  return (
    <>
      <PageHeading eyebrow="simulation_lab // scenario_engine" title="Cluster lab" description="Explore capacity and demand scenarios using the local priority-allocation model."/>
      <div className="cluster-grid">
        <section className="panel scenario-panel"><div className="section-title"><div><small>SCENARIO CONFIGURATION</small><h2>Simulation inputs</h2></div><span className="soft-tag">LOCAL ONLY</span></div><label className="form-field"><span>SCENARIO PRESET</span><select value={scenario} onChange={(event) => { setScenario(event.target.value); setResult(null); }}><option>Peak demand</option><option>Reduced supply</option><option>Low demand</option></select></label><label className="form-field"><span>SITE CAPACITY <strong>{scenarioCapacity.toFixed(1)} kW{scenario === "Reduced supply" ? ` · effective ${defaultCapacity.toFixed(1)} kW` : ""}</strong></span><input type="range" min="2.5" max="7.5" step="0.1" value={scenarioCapacity} onChange={(event) => { setScenarioCapacity(Number(event.target.value)); setResult(null); }}/></label><div className="scenario-facts"><div><span>ENABLED LOADS</span><strong>{scenarioLoads.filter((load) => load.enabled).length}</strong></div><div><span>REQUESTED DEMAND</span><strong>{scenarioDemand.toFixed(2)} kW</strong></div></div><button className="primary-button wide-button" type="button" onClick={runSimulation}><Icon name="lab" size={15}/>Run scenario simulation</button><p className="helper-text">This tool evaluates a demonstration policy and does not issue device commands.</p></section>
        <section className="panel results-panel"><div className="section-title"><div><small>SIMULATION OUTPUT</small><h2>{result ? "Scenario evaluated" : "Suggested allocation"}</h2></div><span className="status-tag nominal"><i/>{result ? "COMPLETE" : "PREVIEW"}</span></div><div className="result-summary"><div><small>ALLOCATED POWER</small><strong>{activeResult.total.toFixed(2)} <em>kW</em></strong></div><div><small>CURTAILED DEMAND</small><strong>{activeResult.curtailed.toFixed(2)} <em>kW</em></strong></div></div>{scenarioLoads.map((load) => { const amount = activeResult.allocations[load.id] || 0; const percent = load.demandKw ? amount / load.demandKw * 100 : 0; return <div className="scenario-result-row" key={load.id}><div><span>{load.name}</span><strong>{amount.toFixed(2)} / {load.demandKw.toFixed(2)} kW</strong></div><SignalBar value={percent}/></div>; })}<div className="notice-box"><Icon name="shield" size={15}/><span>Rule-based output only · validate with engineering controls before any real-world use.</span></div></section>
      </div>
      <section className="panel policy-summary"><div className="section-title"><div><small>POLICY MODEL</small><h2>Allocation sequence</h2></div></div><div className="sequence-grid"><div><b>01</b><strong>Critical</strong><span>Water & cold storage</span></div><div><b>02</b><strong>Standard</strong><span>HVAC & lighting</span></div><div><b>03</b><strong>Flexible</strong><span>EV charging</span></div></div></section>
    </>
  );
}

function VaultPage() {
  const [health, setHealth] = useState(null);
  const [devices, setDevices] = useState([]);
  const [runs, setRuns] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let disposed = false;
    const controller = new AbortController();
    async function loadReadiness() {
      try {
        const healthResponse = await fetch("/api/health", { signal: controller.signal });
        const healthPayload = await healthResponse.json();
        if (!disposed) setHealth(healthPayload);
        if (!healthResponse.ok) throw new Error("The API or database health check failed.");

        const [telemetryResponse, runsResponse] = await Promise.all([
          fetch("/api/telemetry/latest", { credentials: "same-origin", signal: controller.signal }),
          fetch("/api/allocation-runs", { credentials: "same-origin", signal: controller.signal }),
        ]);
        const [telemetryPayload, runsPayload] = await Promise.all([
          telemetryResponse.json(),
          runsResponse.json(),
        ]);
        if (!telemetryResponse.ok) throw new Error(telemetryPayload.error || "Could not check stored telemetry.");
        if (!runsResponse.ok) throw new Error(runsPayload.error || "Could not check the audit history.");
        if (!disposed) {
          setDevices(telemetryPayload.devices);
          setRuns(runsPayload.runs);
          setError("");
        }
      } catch (requestError) {
        if (!disposed && requestError.name !== "AbortError") {
          setError(requestError instanceof Error ? requestError.message : "Could not load system readiness.");
        }
      } finally {
        if (!disposed) setLoading(false);
      }
    }

    loadReadiness();
    return () => {
      disposed = true;
      controller.abort();
    };
  }, []);

  const storedReadings = devices.filter((device) => device.reading).length;
  const databaseConnected = health?.database === "connected";
  const checks = [
    ["Database service", "PostgreSQL connectivity probe", databaseConnected ? "Connected" : loading ? "Checking" : "Unavailable", databaseConnected ? "green" : "amber"],
    ["Operator authentication", "Session-backed sign-in and protected routes", health?.authentication === "implemented" ? "Implemented" : loading ? "Checking" : "Unavailable", health?.authentication === "implemented" ? "green" : "amber"],
    ["Telemetry ingestion", "Separate token-protected device endpoint", health?.telemetryIngestion === "configured" ? "Configured" : "Token required", health?.telemetryIngestion === "configured" ? "green" : "amber"],
    ["Password reset email", "SMTP delivery for one-time reset links", health?.passwordResetEmail === "configured" ? "Configured" : "Not configured", health?.passwordResetEmail === "configured" ? "green" : "amber"],
    ["Meter readings", "Latest stored readings across registered devices", `${storedReadings} / ${devices.length} devices`, storedReadings ? "green" : "amber"],
    ["Decision audit trail", "Persisted allocation history for this account", `${runs.length} recent saved cycles`, runs.length ? "green" : "amber"],
  ];
  const status = loading
    ? "CHECKING SERVICES"
    : databaseConnected
      ? "LIVE READINESS"
      : "DATABASE UNAVAILABLE";

  return (
    <>
      <PageHeading eyebrow="security_posture // data_layer" title="Vault health" description="Live service/configuration checks from the API; this is not a production security certification." status={status}/>
      <div className="metric-grid three"><Metric label="DATABASE SERVICE" value={loading ? "CHECKING" : databaseConnected ? "CONNECTED" : "OFFLINE"} detail="live PostgreSQL health check" icon="vault" tone="green"/><Metric label="API AUTHENTICATION" value={health?.authentication?.toUpperCase() || "CHECKING"} detail="session-backed route implementation" icon="shield"/><Metric label="TELEMETRY TOKEN" value={health?.telemetryIngestion?.toUpperCase() || "CHECKING"} detail="device ingestion configuration" icon="radar" tone="amber"/></div>
      {error && <p className="session-error" role="alert">{error}</p>}
      <section className="panel data-panel"><div className="data-toolbar"><div><small>LIVE READINESS CHECKS</small><h2>Storage & service posture</h2><p>Configuration and connectivity only · not a security certification</p></div><span className="soft-tag">REFRESH THE PAGE TO RECHECK</span></div><div className="vault-list">{checks.map(([name, detail, state, tone]) => <div className="vault-row" key={name}><span className={`vault-check ${tone}`}><Icon name={tone === "green" ? "check" : "clock"} size={14}/></span><div><strong>{name}</strong><small>{detail}</small></div><span className={`vault-state ${tone}`}>{state}</span></div>)}</div></section>
      <div className="two-col lower-panels"><article className="panel"><div className="section-title"><div><small>DATA LIFECYCLE</small><h2>Stored activity</h2></div><Icon name="vault" size={18}/></div><div className="storage-meter"><div><span>Registered meters with readings</span><strong>{storedReadings} / {devices.length}</strong></div><SignalBar value={devices.length ? storedReadings / devices.length * 100 : 0}/></div><div className="storage-meter"><div><span>Recent saved cycles</span><strong>{runs.length} / 20</strong></div><SignalBar value={Math.min(100, runs.length / 20 * 100)}/></div></article><article className="panel"><div className="section-title"><div><small>DEPLOYMENT CHECKLIST</small><h2>Before production</h2></div></div><ul className="check-list"><li>Move database, SMTP, and ingest credentials to managed secrets.</li><li>Use HTTPS and a TLS-enabled MQTT broker outside a trusted local network.</li><li>Physical control endpoints are not implemented; keep loads read-only.</li><li>Have an electrician commission mains-connected meters and verify readings.</li></ul></article></div>
    </>
  );
}

function ContactPage() {
  const [form, setForm] = useState({ name: "", email: "", message: "" });
  const [submitted, setSubmitted] = useState(false);
  const canSubmit = form.name.trim() && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email) && form.message.trim().length >= 10;
  const whatsappMessage = [
    "Hello MASEM support, I need help with the project.",
    form.name.trim() && `Name: ${form.name.trim()}`,
    form.email.trim() && `Email: ${form.email.trim()}`,
    form.message.trim() && `Request: ${form.message.trim()}`,
  ].filter(Boolean).join("\n");
  const whatsappUrl = `https://wa.me/${WHATSAPP_SUPPORT_NUMBER}?text=${encodeURIComponent(whatsappMessage)}`;

  function update(field, value) {
    setSubmitted(false);
    setForm((current) => ({ ...current, [field]: value }));
  }
  function submit(event) {
    event.preventDefault();
    if (!canSubmit) return;
    const supportWindow = window.open(whatsappUrl, "_blank");
    if (!supportWindow) {
      setSubmitted(false);
      return;
    }
    supportWindow.opener = null;
    setSubmitted(true);
  }
  return (
    <>
      <PageHeading eyebrow="edge_plane // operator_contact_channel" title="Contact desk" description="Prepare a support request and review it in WhatsApp before sending." status="USER-SENT WHATSAPP"/>
      <div className="contact-grid">
        <section className="panel credentials-panel"><div className="section-title"><div><small>OPERATOR PROFILE</small><h2>Contact information</h2></div><span className="contact-emblem"><Icon name="contact" size={18}/></span></div><p className="body-copy">Enter your details and request. MASEM does not store the form; WhatsApp opens only after you choose to continue.</p><label className="form-field"><span>FULL NAME</span><input value={form.name} onChange={(event) => update("name", event.target.value)} placeholder="Your name" autoComplete="name"/></label><label className="form-field"><span>OPERATOR EMAIL</span><input type="email" value={form.email} onChange={(event) => update("email", event.target.value)} placeholder="name@company.com" autoComplete="email"/></label><div className="contact-channels"><span>Enterprise support</span><span>Partner network</span><a href={whatsappUrl} target="_blank" rel="noopener noreferrer" aria-label="Open WhatsApp support chat"><Icon name="contact" size={12}/>WhatsApp support</a></div></section>
        <form className="panel message-panel" onSubmit={submit}><div className="section-title"><div><small>SUPPORT MESSAGE</small><h2>Contact support</h2></div><span className="contact-ready"><i/>WHATSAPP DRAFT</span></div><p className="body-copy">Describe the request. You can review and send the prefilled message in WhatsApp; nothing is sent by MASEM.</p><label className="form-field"><span>REPLY EMAIL</span><input type="email" value={form.email} onChange={(event) => update("email", event.target.value)} placeholder="name@company.com" required/></label><label className="form-field"><span>MESSAGE</span><textarea rows="7" value={form.message} onChange={(event) => update("message", event.target.value)} placeholder="Describe your deployment, fleet access, or support request..." minLength={10} required/></label><div className="form-bottom"><span className="helper-text">Minimum 10 characters · review and press send in WhatsApp.</span><button className="primary-button" type="submit" disabled={!canSubmit}><Icon name="contact" size={15}/>Open WhatsApp draft</button></div>{submitted && <div className="form-confirmation" role="status"><Icon name="check" size={15}/>WhatsApp opened. Review the prefilled message and send it there.</div>}{canSubmit && !submitted && <p className="helper-text" role="status">If a new window does not open, allow pop-ups or use the WhatsApp support link.</p>}</form>
      </div>
      <div className="contact-footnote"><Icon name="shield" size={15}/><span>Privacy note: MASEM does not save or send this form; sending is your choice in WhatsApp.</span></div>
    </>
  );
}

function AuthPage({ mode, onModeChange, onAuthenticated, serviceState, serviceMessage, onRetry }) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordVisible, setPasswordVisible] = useState(false);
  const [acknowledged, setAcknowledged] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState("");
  const [formStatus, setFormStatus] = useState("");
  const [resetUrl, setResetUrl] = useState("");
  const isSignup = mode === "signup";
  const isResetRequest = mode === "request-reset";
  const isResetPassword = mode === "reset-password";
  const needsPassword = isSignup || isResetPassword;
  const title = isSignup ? "Create account" : isResetRequest ? "Reset password" : isResetPassword ? "Choose a new password" : "Sign in";

  function changeMode(nextMode) {
    setFormError("");
    setFormStatus("");
    setResetUrl("");
    if (nextMode !== "reset-password" && new URLSearchParams(window.location.search).has("reset")) {
      window.history.replaceState(null, "", window.location.pathname);
    }
    onModeChange(nextMode);
  }

  async function submit(event) {
    event.preventDefault();
    setFormError("");
    setFormStatus("");
    setResetUrl("");
    if (isSignup && password !== confirmPassword) {
      setFormError("The passwords do not match.");
      return;
    }
    if (isResetPassword && password !== confirmPassword) {
      setFormError("The passwords do not match.");
      return;
    }
    if (isSignup && !acknowledged) {
      setFormError("Please confirm that this is a simulation dashboard.");
      return;
    }

    setSubmitting(true);
    try {
      const endpoint = isSignup
        ? "/api/auth/signup"
        : isResetRequest
          ? "/api/auth/password-reset/request"
          : isResetPassword
            ? "/api/auth/password-reset/confirm"
            : "/api/auth/login";
      const body = isResetRequest
        ? { email }
        : isResetPassword
          ? { token: new URLSearchParams(window.location.search).get("reset"), password }
          : { name, email, password, simulationAcknowledged: acknowledged };
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify(body),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "Authentication failed.");
      if (isResetRequest) {
        setFormStatus(payload.message);
        setResetUrl(payload.resetUrl || "");
      } else if (isResetPassword) {
        window.history.replaceState(null, "", window.location.pathname);
        setFormStatus(payload.message);
        onModeChange("login");
      } else {
        onAuthenticated(payload.user);
      }
    } catch (error) {
      setFormError(error instanceof Error ? error.message : "Could not reach the authentication service.");
    } finally {
      setSubmitting(false);
    }
  }

  const passwordLength = Array.from(password).length;
  const passwordBytes = new TextEncoder().encode(password).length;
  const passwordStrength = passwordBytes > 72
    ? "Password exceeds the byte limit"
    : passwordLength >= 12 ? "Strong enough" : `${12 - passwordLength} more characters required`;

  return (
    <main className="auth-page">
      <header className="auth-brand-row">
        <button className="brand" type="button" onClick={() => changeMode("login")} aria-label="MASEM sign in">
          <strong>MASEM</strong><span className="brand-gem"><Icon name="bolt" size={15}/></span>
        </button>
        <span className="auth-system-label"><i/>SECURE OPERATOR PORTAL</span>
      </header>
      <div className="auth-layout">
        <section className="auth-intro">
          <p>ENERGY OPERATIONS // ACCESS CONTROL</p>
          <h1>{isSignup ? "Create your operator account." : "Welcome back, operator."}</h1>
          <span className="auth-description">A clear view of energy allocation, gateway health, and explainable decisions—all in one workspace.</span>
          <div className="auth-feature-list">
            <div><span><Icon name="shield" size={16}/></span><div><strong>Private by design</strong><small>Passwords are hashed; browser sessions use HttpOnly cookies.</small></div></div>
            <div><span><Icon name="agents" size={16}/></span><div><strong>Explainable allocation</strong><small>Review priority rules and scenario outcomes before acting.</small></div></div>
            <div><span><Icon name="radar" size={16}/></span><div><strong>Prototype boundaries</strong><small>Dashboard samples are simulated; no physical devices are controlled.</small></div></div>
          </div>
          <div className="auth-security-note"><Icon name="shield" size={15}/><span>Connection protected · PostgreSQL-backed account session</span></div>
        </section>

        <section className="panel auth-card">
          <div className="auth-card-heading"><div><small>OPERATOR AUTHENTICATION</small><h2>{title}</h2><p>{isSignup ? "Set up an account to enter the MASEM workspace." : isResetRequest ? "Enter your account email to receive a secure reset link." : isResetPassword ? "Choose a new password for your MASEM account." : "Enter your credentials to continue to the workspace."}</p></div><span className="auth-card-emblem"><Icon name={isSignup ? "agents" : "shield"} size={19}/></span></div>
          <div className={`auth-service-state ${serviceState}`} role="status"><i/><span>{serviceState === "ready" ? "AUTH SERVICE READY" : serviceState === "checking" ? "CHECKING AUTH SERVICE" : "AUTH SERVICE UNAVAILABLE"}</span>{serviceState === "unavailable" && <button type="button" onClick={onRetry}>Retry</button>}</div>
          {serviceMessage && <p className="auth-service-message">{serviceMessage}</p>}
          <form className="auth-form" onSubmit={submit}>
            {isSignup && <label className="form-field"><span>FULL NAME</span><input autoComplete="name" value={name} onChange={(event) => setName(event.target.value)} placeholder="Your name" minLength={2} maxLength={80} required/></label>}
            {!isResetPassword && <label className="form-field"><span>EMAIL ADDRESS</span><input type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="you@company.com" maxLength={254} required/></label>}
            {!isResetRequest && <label className="form-field password-field"><span>{isResetPassword ? "NEW PASSWORD" : "PASSWORD"}</span><div className="password-input"><input type={passwordVisible ? "text" : "password"} autoComplete={isSignup || isResetPassword ? "new-password" : "current-password"} value={password} onChange={(event) => setPassword(event.target.value)} placeholder={needsPassword ? "At least 12 characters" : "Enter your password"} minLength={needsPassword ? 12 : undefined} required/><button type="button" onClick={() => setPasswordVisible((visible) => !visible)} aria-pressed={passwordVisible}>{passwordVisible ? "HIDE" : "SHOW"}</button></div></label>}
            {needsPassword && <><div className="password-hint"><span className={passwordLength >= 12 && passwordBytes <= 72 ? "valid" : ""}><i/>{passwordStrength}</span><small>12+ characters · max 72 UTF-8 bytes</small></div><label className="form-field"><span>CONFIRM PASSWORD</span><input type={passwordVisible ? "text" : "password"} autoComplete="new-password" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} placeholder="Enter your password again" required/></label></>}
            {isSignup && <label className="auth-consent"><input type="checkbox" checked={acknowledged} onChange={(event) => setAcknowledged(event.target.checked)}/><span>I understand this workspace is a simulation and cannot control real equipment.</span></label>}
            {!isSignup && !isResetRequest && !isResetPassword && <div className="auth-helper-row"><span><Icon name="clock" size={13}/> Stay signed in until you log out</span><button type="button" onClick={() => changeMode("request-reset")}>Forgot password?</button></div>}
            {formError && <p className="auth-error" role="alert">{formError}</p>}
            {formStatus && <p className="auth-success" role="status">{formStatus}</p>}
            {resetUrl && <a className="auth-reset-link" href={resetUrl}>Open password-reset link (local development)</a>}
            <button className="primary-button auth-submit" type="submit" disabled={submitting || serviceState === "checking"}>{submitting ? "Please wait..." : isSignup ? "Create secure account" : isResetRequest ? "Send reset link" : isResetPassword ? "Save new password" : "Sign in to MASEM"}<Icon name="arrow" size={15}/></button>
          </form>
          <div className="auth-switch">{isSignup ? "Already have an account?" : isResetRequest || isResetPassword ? "Remember your password?" : "New to MASEM?"}<button type="button" onClick={() => changeMode(isSignup || isResetRequest || isResetPassword ? "login" : "signup")}>{isSignup || isResetRequest || isResetPassword ? "Sign in" : "Create account"}</button></div>
          <div className="auth-card-footer"><span>MASEM AUTH · V1</span><span>Persistent session · no automatic expiry</span></div>
        </section>
      </div>
      <footer className="auth-footer"><span>MASEM · MULTI-AGENT SMART ENERGY MANAGER</span><span>Prototype authentication · No production safety guarantees</span></footer>
    </main>
  );
}

export default function App() {
  const [loads, setLoads] = useState(INITIAL_LOADS);
  const [capacity, setCapacity] = useState(4.2);
  const [activeNav, setActiveNav] = useState("Overview");
  const [noticeOpen, setNoticeOpen] = useState(false);
  const [authState, setAuthState] = useState("checking");
  const [authMode, setAuthMode] = useState(() => new URLSearchParams(window.location.search).has("reset") ? "reset-password" : "login");
  const [currentUser, setCurrentUser] = useState(null);
  const [serviceMessage, setServiceMessage] = useState("");
  const [sessionError, setSessionError] = useState("");
  const [sessionAttempt, setSessionAttempt] = useState(0);
  const allocation = useMemo(() => allocatePower(loads, capacity), [loads, capacity]);
  const allocated = loads.reduce((sum, load) => sum + (allocation[load.id] || 0), 0);
  const demand = loads.filter((load) => load.enabled).reduce((sum, load) => sum + load.demandKw, 0);
  const utilization = capacity ? Math.min(100, allocated / capacity * 100) : 0;

  useEffect(() => {
    const controller = new AbortController();
    async function restoreSession() {
      if (authMode === "reset-password") {
        setAuthState("signed-out");
        return;
      }
      setAuthState("checking");
      try {
        const response = await fetch("/api/auth/me", {
          credentials: "same-origin",
          signal: controller.signal,
        });
        if (response.status === 401) {
          setCurrentUser(null);
          setAuthState("signed-out");
          setServiceMessage("");
          return;
        }
        const payload = await response.json();
        if (!response.ok) throw new Error(payload.error || "Authentication service is unavailable.");
        setCurrentUser(payload.user);
        setAuthState("authenticated");
        setServiceMessage("");
      } catch (error) {
        if (error.name === "AbortError") return;
        setCurrentUser(null);
        setAuthState("unavailable");
        setServiceMessage(window.location.protocol === "file:"
          ? "Static file previews cannot reach the auth API. Start PostgreSQL, then run npm run dev:api and npm run dev in separate terminals; open http://127.0.0.1:8080."
          : "Auth API is unreachable. Start PostgreSQL, then run npm run dev:api and npm run dev in separate terminals. No local-only sign-in fallback is enabled.");
      }
    }
    restoreSession();
    return () => controller.abort();
  }, [sessionAttempt, authMode]);

  function toggleLoad(id) {
    setLoads((current) => current.map((load) => load.id === id ? { ...load, enabled: !load.enabled } : load));
  }

  function onAuthenticated(user) {
    setCurrentUser(user);
    setAuthState("authenticated");
    setServiceMessage("");
    setSessionError("");
    setActiveNav("Overview");
  }

  async function logout() {
    setSessionError("");
    try {
      const response = await fetch("/api/auth/logout", { method: "POST", credentials: "same-origin" });
      if (!response.ok) throw new Error("The server could not end this session. Try again.");
      setCurrentUser(null);
      setAuthState("signed-out");
      setAuthMode("login");
      setActiveNav("Overview");
    } catch (error) {
      setSessionError(error instanceof Error ? error.message : "Could not reach the authentication service.");
    }
  }

  function renderPage() {
    if (activeNav === "IoT Monitor") return <IoTPage loads={loads} allocation={allocation} demand={demand} capacity={capacity} onToggle={toggleLoad}/>;
    if (activeNav === "Agent Ledger") return <AgentPage/>;
    if (activeNav === "Cluster Lab") return <ClusterPage loads={loads} capacity={capacity}/>;
    if (activeNav === "Vault Health") return <VaultPage/>;
    if (activeNav === "Contact Desk") return <ContactPage/>;
    return <OverviewPage loads={loads} allocation={allocation} demand={demand} allocated={allocated} capacity={capacity} utilization={utilization} onToggle={toggleLoad} onNavigate={setActiveNav}/>;
  }

  if (authState !== "authenticated") {
    return <AuthPage
      mode={authMode}
      onModeChange={setAuthMode}
      onAuthenticated={onAuthenticated}
      serviceState={authState === "checking" ? "checking" : authState === "unavailable" ? "unavailable" : "ready"}
      serviceMessage={serviceMessage}
      onRetry={() => setSessionAttempt((attempt) => attempt + 1)}
    />;
  }

  const initials = currentUser.name
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0])
    .join("")
    .toUpperCase();

  return (
    <div className="masem-shell">
      <header className="top-nav">
        <button className="brand" type="button" onClick={() => setActiveNav("Overview")} aria-label="MASEM home"><strong>MASEM</strong><span className="brand-gem"><Icon name="bolt" size={15}/></span></button>
        <nav className="nav-tabs" aria-label="Primary navigation">{NAV_ITEMS.map(([label, icon]) => <button key={label} type="button" className={activeNav === label ? "active" : ""} onClick={() => setActiveNav(label)}><Icon name={icon} size={14}/>{label}</button>)}</nav>
        <div className="nav-actions">
          <div className="notification-wrap"><button type="button" className={`icon-button ${noticeOpen ? "selected" : ""}`} aria-label="Notifications" aria-expanded={noticeOpen} onClick={() => setNoticeOpen((open) => !open)}><Icon name="bell" size={17}/><i/></button>{noticeOpen && <div className="notification-popover"><strong>System notices</strong><p><i/>Telemetry is read-only</p><p><i/>Physical control commands are disabled</p></div>}</div>
          <div className="user-summary"><button type="button" className="avatar" aria-label={`${currentUser.name} account`}>{initials}</button><span><strong>{currentUser.name}</strong><small>{currentUser.email}</small></span></div>
          <button type="button" className="sign-out" onClick={logout}>Sign out</button>
        </div>
      </header>
      <main className="dashboard">{sessionError && <p className="session-error" role="alert">{sessionError}</p>}{renderPage()}      <footer className="old-footer"><span>MASEM · Multi-Agent Smart Energy Manager</span><span>Prototype · simulated controls · meter telemetry is read-only</span></footer></main>
    </div>
  );
}

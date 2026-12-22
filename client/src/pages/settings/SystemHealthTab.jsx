import React from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Activity,
  Users,
  Gauge,
  AlertTriangle,
  Clock,
  Cpu,
  Database,
  HardDrive,
  RefreshCw,
  CheckCircle2,
  XCircle,
} from 'lucide-react';
import { queryKeys } from '../../api/queryKeys';
import { fetchSystemHealth } from '../../api/systemHealthApi';
import './SystemHealthTab.css';

const formatUptime = (sec = 0) => {
  const s = Math.max(0, Math.floor(sec));
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (d > 0) return `${d}d ${h}h ${m}m`;
  if (h > 0) return `${h}h ${m}m`;
  return `${m}m ${s % 60}s`;
};

const formatTime = (iso) => {
  try {
    return new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  } catch {
    return '';
  }
};

const StatusPill = ({ ok, label }) => (
  <span className={`sh-pill ${ok ? 'sh-pill--ok' : 'sh-pill--bad'}`}>
    {ok ? <CheckCircle2 size={14} /> : <XCircle size={14} />}
    {label}
  </span>
);

const TrafficChart = ({ series = [] }) => {
  const maxReq = Math.max(1, ...series.map((p) => p.requests || 0));
  const barW = 100 / Math.max(1, series.length);

  return (
    <div className="sh-chart-wrap" aria-label="API requests per minute over the last 60 minutes">
      <svg className="sh-chart-svg" viewBox="0 0 100 32" preserveAspectRatio="none">
        {series.map((p, idx) => {
          const reqH = Math.max(p.requests > 0 ? 1.5 : 0.4, ((p.requests || 0) / maxReq) * 28);
          const errH = p.err5xx > 0 ? Math.max(1.5, ((p.err5xx || 0) / maxReq) * 28) : 0;
          const x = idx * barW + barW * 0.15;
          const w = Math.max(0.5, barW * 0.7);
          const tip = `${formatTime(p.minute)} — ${p.requests} req, ${p.err5xx} 5xx, ${p.slow} slow, avg ${p.avgMs} ms`;
          return (
            <g key={p.minute || idx}>
              <title>{tip}</title>
              <rect
                x={x}
                y={30 - reqH}
                width={w}
                height={reqH}
                rx="0.4"
                className={p.requests > 0 ? 'sh-bar' : 'sh-bar sh-bar--idle'}
              />
              {errH > 0 && (
                <rect x={x} y={30 - errH} width={w} height={errH} rx="0.4" className="sh-bar-err" />
              )}
            </g>
          );
        })}
      </svg>
      <div className="sh-chart-axis">
        <span>60 min ago</span>
        <span>Peak: {maxReq} req/min</span>
        <span>Now</span>
      </div>
    </div>
  );
};

export const SystemHealthTab = () => {
  const { data, isLoading, isFetching, isError, error, refetch } = useQuery({
    queryKey: queryKeys.systemHealth(),
    queryFn: fetchSystemHealth,
    refetchInterval: 15_000,
    staleTime: 10_000,
  });

  if (isLoading) {
    return (
      <div className="sh-root">
        <div className="sh-empty">Loading system health…</div>
      </div>
    );
  }

  if (isError || !data) {
    return (
      <div className="sh-root">
        <div className="sh-empty sh-empty--err">
          <p>{error?.response?.data?.message || 'Could not load system health.'}</p>
          <button type="button" className="sh-btn" onClick={() => refetch()}>
            <RefreshCw size={15} /> Retry
          </button>
        </div>
      </div>
    );
  }

  const { status, timestamp, release, dependencies, sockets, http, process: proc, host } = data;
  const dbOk = dependencies?.database?.status === 'ok';
  const redisStatus = dependencies?.redis?.status;
  const redisOk = redisStatus === 'ok' || redisStatus === 'disabled';
  const cache = dependencies?.cache || {};
  const last5m = http?.last5m || {};
  const last60m = http?.last60m || {};
  const recentEvents = http?.recentEvents || [];

  return (
    <div className="sh-root">
      {/* Top status bar */}
      <div className="sh-topbar">
        <div className="sh-topbar-left">
          <StatusPill ok={status === 'ok'} label={status === 'ok' ? 'All systems healthy' : 'Degraded'} />
          <span className="sh-meta">
            Uptime <strong>{formatUptime(proc?.uptimeSec)}</strong>
          </span>
          {release?.version && (
            <span className="sh-meta">
              {release.stage} · v{release.version}
            </span>
          )}
          <span className="sh-meta">Updated {formatTime(timestamp)} · Auto-refresh 15s</span>
        </div>
        <button
          type="button"
          className="sh-btn"
          onClick={() => refetch()}
          disabled={isFetching}
        >
          <RefreshCw size={15} className={isFetching ? 'sh-spin' : ''} />
          Refresh
        </button>
      </div>

      {/* Primary KPI cards */}
      <div className="sh-kpi-grid">
        <div className="sh-card">
          <div className="sh-card-head">
            <span>Active Users</span>
            <Users size={16} />
          </div>
          <div className="sh-card-value">{sockets?.activeUsers ?? 0}</div>
          <div className="sh-card-sub">
            {sockets?.connections ?? 0} sockets · {sockets?.examRooms ?? 0} active exam rooms
          </div>
        </div>

        <div className="sh-card">
          <div className="sh-card-head">
            <span>API Load (5m avg)</span>
            <Gauge size={16} />
          </div>
          <div className="sh-card-value">
            {last5m.rpm ?? 0} <small>req/min</small>
          </div>
          <div className="sh-card-sub">
            {last60m.requests ?? 0} in last 60m · avg {last5m.avgMs ?? 0} ms
          </div>
        </div>

        <div className="sh-card">
          <div className="sh-card-head">
            <span>Error Rate (60m)</span>
            <AlertTriangle size={16} />
          </div>
          <div className={`sh-card-value ${(last60m.err5xx || 0) > 0 ? 'sh-val--warn' : ''}`}>
            {last60m.errorRatePct ?? 0}%
          </div>
          <div className="sh-card-sub">
            {last60m.err5xx ?? 0} server (5xx) · {last60m.err4xx ?? 0} client (4xx)
          </div>
        </div>

        <div className="sh-card">
          <div className="sh-card-head">
            <span>Slow &amp; Event Loop</span>
            <Clock size={16} />
          </div>
          <div className="sh-card-value">
            {last60m.slow ?? 0} <small>slow</small>
          </div>
          <div className="sh-card-sub">
            &gt;{http?.slowThresholdMs ?? 1000} ms · loop lag {http?.eventLoopLagMs ?? 0} ms
          </div>
        </div>

        <div className="sh-card">
          <div className="sh-card-head">
            <span>Server Resources</span>
            <Cpu size={16} />
          </div>
          <div className="sh-card-value">
            {proc?.rssMb ?? 0} <small>MB RSS</small>
          </div>
          <div className="sh-card-sub">
            Heap {proc?.heapUsedMb ?? 0}/{proc?.heapTotalMb ?? 0} MB · Load {host?.loadAvg?.[0] ?? 0} ({host?.cpuCount ?? 1} CPU)
          </div>
        </div>
      </div>

      {/* 60-minute traffic chart */}
      <section className="sh-panel">
        <div className="sh-panel-head">
          <h3>
            <Activity size={16} /> API Traffic &amp; 5xx Errors (last 60 minutes)
          </h3>
          <span className="sh-meta">Source: {http?.source === 'redis' ? 'Redis (all instances)' : 'Local memory'}</span>
        </div>
        <TrafficChart series={http?.series} />
      </section>

      {/* Dependencies & Cache */}
      <div className="sh-split">
        <section className="sh-panel">
          <div className="sh-panel-head">
            <h3>
              <Database size={16} /> Dependencies
            </h3>
          </div>
          <div className="sh-dep-list">
            <div className="sh-dep-row">
              <div>
                <strong>MongoDB (MikroORM)</strong>
                <div className="sh-card-sub">Ping {dependencies?.database?.latencyMs ?? 0} ms</div>
              </div>
              <StatusPill ok={dbOk} label={dbOk ? 'Connected' : 'Down'} />
            </div>
            <div className="sh-dep-row">
              <div>
                <strong>Redis ({dependencies?.redis?.driver || 'none'})</strong>
                <div className="sh-card-sub">Cache &amp; multi-instance sockets</div>
              </div>
              <StatusPill
                ok={redisOk}
                label={redisStatus === 'ok' ? 'Connected' : redisStatus === 'disabled' ? 'Disabled' : 'Down'}
              />
            </div>
          </div>
        </section>

        <section className="sh-panel">
          <div className="sh-panel-head">
            <h3>
              <HardDrive size={16} /> Cache Stats (since restart)
            </h3>
            <span className="sh-meta">
              Hit rate: <strong>{cache.hitRatePct == null ? '—' : `${cache.hitRatePct}%`}</strong>
            </span>
          </div>
          <div className="sh-stat-grid">
            <div className="sh-stat">
              <span>Hits</span>
              <strong>{cache.hit ?? 0}</strong>
            </div>
            <div className="sh-stat">
              <span>Misses</span>
              <strong>{cache.miss ?? 0}</strong>
            </div>
            <div className="sh-stat">
              <span>Soft refresh</span>
              <strong>{cache.softRefresh ?? 0}</strong>
            </div>
            <div className="sh-stat">
              <span>Errors</span>
              <strong>{cache.errors ?? 0}</strong>
            </div>
          </div>
        </section>
      </div>

      {/* Recent 5xx & slow requests */}
      <section className="sh-panel">
        <div className="sh-panel-head">
          <h3>Recent 5xx &amp; Slow Requests (this instance)</h3>
          <span className="sh-meta">{recentEvents.length} recorded</span>
        </div>
        {recentEvents.length === 0 ? (
          <div className="sh-empty-inline">No 5xx errors or slow requests (&gt;{http?.slowThresholdMs ?? 1000} ms) since restart.</div>
        ) : (
          <div className="sh-table-wrap">
            <table className="sh-table">
              <thead>
                <tr>
                  <th>Time</th>
                  <th>Method</th>
                  <th>Path</th>
                  <th>Status</th>
                  <th>Duration</th>
                </tr>
              </thead>
              <tbody>
                {recentEvents.map((ev, i) => (
                  <tr key={`${ev.at}-${i}`}>
                    <td>{formatTime(ev.at)}</td>
                    <td><code>{ev.method}</code></td>
                    <td className="sh-path"><code>{ev.path}</code></td>
                    <td>
                      <span className={`sh-badge ${ev.status >= 500 ? 'sh-badge--err' : 'sh-badge--slow'}`}>
                        {ev.status}
                      </span>
                    </td>
                    <td>{ev.ms} ms</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};

export default SystemHealthTab;

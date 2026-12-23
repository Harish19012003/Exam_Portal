import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { Activity, AlertTriangle, Clock, Cpu, Gauge, RefreshCw, Users, XCircle } from 'lucide-react';
import { queryKeys } from '../../api/queryKeys';
import { fetchSystemHealth } from '../../api/systemHealthApi';
import { CpuSparkline, HealthSkeleton, KpiCard, Panel, StatusPill } from './systemHealth/HealthPrimitives';
import { TrafficChart } from './systemHealth/TrafficChart';
import {
  BackupPanel,
  CachePanel,
  DependenciesPanel,
  ExamActivityPanel,
  HostPanel,
  RecentEventsPanel,
} from './systemHealth/HealthPanels';
import { STATUS_LABELS, cpuLevel, formatTime, formatUptime, toneFor } from './systemHealth/healthFormat';
import './SystemHealthTab.css';

const STATUS_TONE = { ok: 'ok', warning: 'warn', degraded: 'err' };

const HealthHeader = ({ data, isFetching, onRefresh }) => {
  const { status, alerts = [], timestamp, release, process: proc } = data;
  const tone = STATUS_TONE[status] || 'err';
  const critical = alerts.filter((a) => a.level === 'critical').length;
  const summary =
    alerts.length === 0
      ? 'Every check is within normal limits.'
      : `${alerts.length} ${alerts.length === 1 ? 'issue needs' : 'issues need'} attention${critical ? ` (${critical} critical)` : ''}.`;

  return (
    <div className={`sh-header sh-header--${tone}`}>
      <div className="sh-header-main">
        <div className="sh-header-status">
          <StatusPill tone={tone} label={STATUS_LABELS[status] || STATUS_LABELS.degraded} />
          <span className="sh-header-summary">{summary}</span>
        </div>
        <button type="button" className="sh-btn" onClick={onRefresh} disabled={isFetching}>
          <RefreshCw size={15} className={isFetching ? 'sh-spin' : ''} aria-hidden="true" />
          {isFetching ? 'Refreshing…' : 'Refresh'}
        </button>
      </div>

      <div className="sh-chips">
        <span className="sh-chip">
          Uptime <strong>{formatUptime(proc?.uptimeSec)}</strong>
        </span>
        {release?.version && (
          <span className="sh-chip">
            {release.stage} · v{release.version}
          </span>
        )}
        {proc?.nodeVersion && <span className="sh-chip">Node {proc.nodeVersion}</span>}
        <span className="sh-chip">
          Updated {formatTime(timestamp)} · every 15s
        </span>
      </div>

      {alerts.length > 0 && (
        <ul className="sh-alerts" role="alert">
          {alerts.map((a, idx) => {
            const isCritical = a.level === 'critical';
            const Icon = isCritical ? XCircle : AlertTriangle;
            return (
              <li key={`${a.level}-${idx}`} className={`sh-alert-item sh-alert-item--${isCritical ? 'err' : 'warn'}`}>
                <Icon size={14} aria-hidden="true" />
                <span>{a.message}</span>
              </li>
            );
          })}
        </ul>
      )}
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

  if (isLoading) return <HealthSkeleton />;

  if (isError || !data) {
    return (
      <div className="sh-root">
        <div className="sh-empty sh-empty--err">
          <p>{error?.response?.data?.message || 'Could not load system health.'}</p>
          <button type="button" className="sh-btn" onClick={() => refetch()}>
            <RefreshCw size={15} aria-hidden="true" /> Retry
          </button>
        </div>
      </div>
    );
  }

  const { dependencies, sockets, http, examActivity, backup, process: proc, host } = data;
  const last1m = http?.last1m || {};
  const last5m = http?.last5m || {};
  const last60m = http?.last60m || {};
  const latency = http?.latency || {};
  const level = cpuLevel(proc?.cpuPct ?? 0);
  const p95 = latency.p95Ms ?? last5m.avgMs ?? 0;

  return (
    <div className="sh-root">
      <HealthHeader data={data} isFetching={isFetching} onRefresh={() => refetch()} />

      <div className="sh-kpi-grid">
        <KpiCard
          title="Active Users"
          hint="Distinct signed-in users with a live connection"
          icon={Users}
          value={sockets?.activeUsers ?? 0}
        >
          <div className="sh-card-sub">
            {sockets?.connections ?? 0} sockets · {sockets?.examRooms ?? 0} exam rooms
          </div>
        </KpiCard>

        <KpiCard
          title="API Load"
          hint="Average API requests per minute over the last 5 minutes"
          icon={Gauge}
          value={last5m.rpm ?? 0}
          unit="req/min"
        >
          <div className="sh-card-sub">
            Last minute {last1m.rpm ?? 0} · {last60m.requests ?? 0} in 60m
          </div>
        </KpiCard>

        <KpiCard
          title="Error Rate"
          hint="Share of API requests that failed with a server error (5xx) in the last 60 minutes"
          icon={AlertTriangle}
          tone={toneFor(last60m.errorRatePct, 1, 5)}
          value={`${last60m.errorRatePct ?? 0}%`}
        >
          <div className="sh-card-sub">
            {last60m.err5xx ?? 0} server (5xx) · {last60m.err4xx ?? 0} client (4xx)
          </div>
        </KpiCard>

        <KpiCard
          title="Latency (p95)"
          hint="95% of recent requests finished faster than this. p50 is the typical request, p99 the slowest 1%."
          icon={Clock}
          tone={toneFor(p95, 800, 1500)}
          value={p95}
          unit="ms"
        >
          <div className="sh-card-sub">
            p50 {latency.p50Ms ?? 0} ms · p99 {latency.p99Ms ?? 0} ms
          </div>
          <div className="sh-card-sub">
            {last60m.slow ?? 0} slow in 60m · loop lag {http?.eventLoopLagMs ?? 0} ms
          </div>
        </KpiCard>

        <KpiCard
          title="Server Process"
          hint="RSS is the total RAM this Node process uses. Heap is the part holding JavaScript objects (used / reserved)."
          icon={Cpu}
          tone={level.tone}
          value={proc?.rssMb ?? 0}
          unit="MB RAM"
        >
          <div className="sh-card-sub">
            Heap {proc?.heapUsedMb ?? 0}/{proc?.heapTotalMb ?? 0} MB · CPU {proc?.cpuPct ?? 0}%{' '}
            <span className={`sh-badge sh-badge--${level.tone}`}>{level.label}</span>
          </div>
          <CpuSparkline history={proc?.cpuHistory} level={level} />
        </KpiCard>
      </div>

      <Panel
        icon={Activity}
        title="API Traffic (last 60 minutes)"
        meta={
          <div className="sh-panel-meta-row">
            <span className="sh-legend">
              <i className="sh-dot sh-dot--req" /> Requests
            </span>
            <span className="sh-legend">
              <i className="sh-dot sh-dot--err" /> 5xx errors
            </span>
            <span className="sh-meta">{http?.source === 'redis' ? 'All instances (Redis)' : 'This instance'}</span>
          </div>
        }
      >
        <TrafficChart series={http?.series} totals={last60m} />
      </Panel>

      <div className="sh-split">
        <DependenciesPanel dependencies={dependencies} />
        <CachePanel cache={dependencies?.cache} />
      </div>

      <div className="sh-split">
        <ExamActivityPanel examActivity={examActivity} />
        <BackupPanel backup={backup} />
      </div>

      <HostPanel host={host} proc={proc} />

      <RecentEventsPanel events={http?.recentEvents} slowThresholdMs={http?.slowThresholdMs ?? 1000} />
    </div>
  );
};

export default SystemHealthTab;

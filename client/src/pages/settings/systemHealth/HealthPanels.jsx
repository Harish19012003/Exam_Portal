import React from 'react';
import { Archive, ClipboardList, Database, HardDrive, ListX, Server } from 'lucide-react';
import { InfoHint, Meter, Panel, StatTile, StatusPill } from './HealthPrimitives';

import {
  BACKUP_LABELS,
  clampPct,
  formatAgo,
  formatDateTime,
  formatNumber,
  formatTime,
  toneFor,
} from './healthFormat';

const DepRow = ({ name, tone, statusLabel, lines = [], storage = null }) => (
  <div className="sh-dep-row">
    <div className="sh-dep-head">
      <strong>{name}</strong>
      <StatusPill tone={tone} label={statusLabel} />
    </div>
    {lines.filter(Boolean).map((line, i) => (
      <div key={i} className="sh-card-sub">
        {line}
      </div>
    ))}
    {storage && (
      <div className="sh-dep-storage">
        <div className="sh-dep-storage-text">
          <span>
            {storage.label}
            {storage.hint && <InfoHint text={storage.hint} />}
          </span>
          <strong className={`sh-text--${storage.tone}`}>{storage.value}</strong>
        </div>
        {storage.pct != null && <Meter pct={storage.pct} tone={storage.tone} label={storage.meterLabel} />}
      </div>
    )}
  </div>
);

const mongoStorage = (details) => {
  if (!details) return null;
  if (details.diskFreeGb == null) {
    const usedMb = Number(((details.storageSizeMb || 0) + (details.indexSizeMb || 0)).toFixed(1));
    return {
      label: 'Storage used',
      value: `${usedMb} MB`,
      pct: null,
      tone: 'ok',
      meterLabel: 'MongoDB storage',
      hint: 'Atlas does not expose free disk to the app. Set MONGO_STORAGE_LIMIT_GB to your plan quota to show remaining storage.',
    };
  }
  const usedPct = 100 - (details.diskFreePct ?? 0);
  const isQuota = details.storageSource === 'quota';
  return {
    label: isQuota ? 'Plan storage free' : 'Disk free',
    value: `${details.diskFreeGb} GB / ${details.diskTotalGb} GB`,
    pct: usedPct,
    tone: toneFor(usedPct, 90, 95),
    meterLabel: isQuota ? 'MongoDB plan storage used' : 'MongoDB disk used',
    hint: isQuota ? 'Quota from MONGO_STORAGE_LIMIT_GB. Uses storage plus index size.' : null,
  };
};

const redisStorage = (memory) => {
  if (!memory) return null;
  const mb = (bytes) => Math.round((bytes || 0) / (1024 * 1024));
  if (memory.limitType === 'maxmemory' || memory.limitType === 'system-ram') {
    const isPlan = memory.limitType === 'maxmemory';
    return {
      label: isPlan ? 'Memory free' : 'Memory free',
      value: `${mb(memory.freeBytes)} MB / ${mb(memory.capacityBytes)} MB`,
      pct: memory.usedPct,
      tone: toneFor(memory.usedPct, 80, 95),
      meterLabel: 'Redis memory used',
      hint: isPlan ? null : 'Calculated against total system RAM (no maxmemory set).',
    };
  }
  return {
    label: 'Memory used',
    value: `${mb(memory.usedBytes)} MB`,
    pct: null,
    tone: 'ok',
    meterLabel: 'Redis memory',
    hint: 'Managed Redis hides the plan memory limit from the app. Check the limit in your Redis provider dashboard.',
  };
};

export const DependenciesPanel = ({ dependencies = {} }) => {
  const db = dependencies.database || {};
  const details = db.details;
  const redis = dependencies.redis || {};
  const dbOk = db.status === 'ok';
  const redisTone = redis.status === 'ok' ? 'ok' : redis.status === 'disabled' ? 'warn' : 'err';
  const redisLabel = redis.status === 'ok' ? 'Connected' : redis.status === 'disabled' ? 'Disabled' : 'Down';

  return (
    <Panel icon={Database} title="Dependencies">
      <div className="sh-dep-list">
        <DepRow
          name="MongoDB (MikroORM)"
          tone={dbOk ? toneFor(db.latencyMs, 150, 500) : 'err'}
          statusLabel={dbOk ? 'Connected' : 'Down'}
          lines={[
            `Ping ${db.latencyMs ?? 0} ms${details ? ` · ${details.collections} collections · ${formatNumber(details.objects)} docs` : ''}`,
            details &&
              `Data ${details.dataSizeMb} MB · Storage ${details.storageSizeMb} MB · Indexes ${details.indexSizeMb} MB`,
            !dbOk && db.error,
          ]}
          storage={mongoStorage(details)}
        />
        <DepRow
          name={`Redis (${redis.driver || 'none'})`}
          tone={redisTone}
          statusLabel={redisLabel}
          lines={[
            redis.status === 'ok' && redis.latencyMs != null ? `Ping ${redis.latencyMs} ms` : null,
            'Cache & multi-instance sockets',
          ]}
          storage={redisStorage(redis.memory)}
        />
      </div>
    </Panel>
  );
};

export const CachePanel = ({ cache = {} }) => {
  const hitTone = cache.hitRatePct == null ? undefined : cache.hitRatePct < 50 ? 'warn' : 'ok';
  return (
    <Panel
      icon={HardDrive}
      title="Cache (since restart)"
      meta={
        <span className="sh-meta">
          Hit rate{' '}
          <strong className={hitTone === 'warn' ? 'sh-text--warn' : 'sh-text--ok'}>
            {cache.hitRatePct == null ? '—' : `${cache.hitRatePct}%`}
          </strong>
        </span>
      }
    >
      <Meter pct={cache.hitRatePct ?? 0} tone={hitTone || 'ok'} label="Cache hit rate" />
      <div className="sh-stat-grid sh-stat-grid--3">
        <StatTile label="Hits" value={formatNumber(cache.hit)} />
        <StatTile label="Misses" value={formatNumber(cache.miss)} />
        <StatTile label="Soft refresh" value={formatNumber(cache.softRefresh)} hint="Stale entries served while refreshing in the background" />
        <StatTile label="Bypass" value={formatNumber(cache.bypass)} hint="Values too large to cache" />
        <StatTile label="L1 keys" value={formatNumber(cache.l1Size)} hint="Entries in this server's in-memory cache" />
        <StatTile label="Errors" value={formatNumber(cache.errors)} tone={(cache.errors || 0) > 0 ? 'err' : undefined} />
      </div>
    </Panel>
  );
};

export const ExamActivityPanel = ({ examActivity = {} }) => (
  <Panel icon={ClipboardList} title="Exam Activity" meta={<span className="sh-meta">Live portal overview</span>}>
    <div className="sh-stat-grid sh-stat-grid--3">
      <StatTile label="Active rooms" value={examActivity.activeExamRooms ?? 0} hint="Exam rooms with connected users right now" />
      <StatTile label="Total exams" value={formatNumber(examActivity.totalExams)} />
      <StatTile label="Exam rows" value={formatNumber(examActivity.totalExamRows)} />
      <StatTile label="Rows updated (24h)" value={formatNumber(examActivity.rowsUpdated24h)} />
      <StatTile label="Audit events (1h)" value={formatNumber(examActivity.auditEvents1h)} />
    </div>
  </Panel>
);

export const BackupPanel = ({ backup = {} }) => {
  const tone = backup.status === 'ok' ? 'ok' : backup.status === 'stale' ? 'err' : 'warn';
  const hint = backup.lastBackupAt
    ? 'Warns after 24h, marked stale after 48h.'
    : 'Have your backup job write SystemSetting "last_backup_at" or set env LAST_BACKUP_AT.';
  return (
    <Panel
      icon={Archive}
      title={
        <>
          Last Backup
          <InfoHint text={hint} />
        </>
      }
      meta={<StatusPill tone={tone} label={BACKUP_LABELS[backup.status] || BACKUP_LABELS.unconfigured} />}
    >
      <div className="sh-backup">
        <strong className="sh-backup-time">
          {backup.lastBackupAt ? formatDateTime(backup.lastBackupAt) : '—'}
        </strong>
        <span className="sh-card-sub">
          {backup.lastBackupAt ? formatAgo(backup.lastBackupAt) : 'No backup recorded'}
        </span>
      </div>
    </Panel>
  );
};

export const HostPanel = ({ host, proc }) => {
  if (!host) return null;
  const memPct = clampPct(host.memUsedPct);
  const storage = host.storage;
  const diskPct = clampPct(storage?.usedPct);
  const loadAvg = Array.isArray(host.loadAvg) ? host.loadAvg : [0, 0, 0];
  const cores = host.cpuCount || 1;
  const loadPct = ((loadAvg[0] || 0) / cores) * 100;

  return (
    <Panel
      icon={Server}
      title="Host & Runtime"
      meta={
        <span className="sh-meta">
          {host.hostname || 'host'} · {host.platform || 'os'}/{host.arch || 'arch'} · Node {proc?.nodeVersion || '—'}
        </span>
      }
    >
      <div className="sh-host-grid">
        <div className="sh-stat">
          <span>Memory · {memPct}%</span>
          <strong>
            {formatNumber(host.usedMemMb)} / {formatNumber(host.totalMemMb)} MB
          </strong>
          <Meter pct={memPct} tone={toneFor(memPct, 90, 95)} label="Host memory used" />
          <span className="sh-card-sub">{formatNumber(host.freeMemMb)} MB available</span>
        </div>
        {storage && (
          <div className="sh-stat">
            <span>Disk · {diskPct}%</span>
            <strong>
              {storage.usedGb} / {storage.totalGb} GB
            </strong>
            <Meter pct={diskPct} tone={toneFor(diskPct, 90, 95)} label="Disk used" />
            <span className="sh-card-sub">{storage.freeGb} GB free</span>
          </div>
        )}
        <div className="sh-stat">
          <span>CPU load (1m / 5m / 15m)</span>
          <strong>
            {loadAvg[0] ?? 0} / {loadAvg[1] ?? 0} / {loadAvg[2] ?? 0}
          </strong>
          <Meter pct={loadPct} tone={toneFor(loadPct, 80, 100)} label="CPU load relative to cores" />
          <span className="sh-card-sub">
            {cores} cores · {Math.round(loadPct)}% of capacity
          </span>
        </div>
      </div>
    </Panel>
  );
};

export const RecentEventsPanel = ({ events = [], slowThresholdMs = 1000 }) => (
  <Panel
    icon={ListX}
    title="Recent errors & slow requests"
    meta={<span className="sh-meta">This server · last {events.length}</span>}
  >
    {events.length === 0 ? (
      <div className="sh-empty-inline">
        No 5xx errors or slow requests (&gt;{slowThresholdMs} ms) since restart.
      </div>
    ) : (
      <div className="sh-table-wrap">
        <table className="sh-table">
          <thead>
            <tr>
              <th>Time</th>
              <th>Type</th>
              <th>Request</th>
              <th>Status</th>
              <th className="sh-num">Duration</th>
            </tr>
          </thead>
          <tbody>
            {events.map((ev, i) => {
              const isError = ev.status >= 500;
              return (
                <tr key={`${ev.at}-${i}`}>
                  <td title={formatTime(ev.at)}>{formatAgo(ev.at)}</td>
                  <td>
                    <span className={`sh-badge ${isError ? 'sh-badge--err' : 'sh-badge--warn'}`}>
                      {isError ? 'Error' : 'Slow'}
                    </span>
                  </td>
                  <td className="sh-path" title={ev.path}>
                    <code className="sh-method">{ev.method}</code> <code>{ev.path}</code>
                  </td>
                  <td>
                    <span className={`sh-badge ${isError ? 'sh-badge--err' : 'sh-badge--ok'}`}>{ev.status}</span>
                  </td>
                  <td className={`sh-num ${ev.ms >= slowThresholdMs * 3 ? 'sh-text--err' : ''}`}>
                    {formatNumber(ev.ms)} ms
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    )}
  </Panel>
);

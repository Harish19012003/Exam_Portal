import React, { useState } from 'react';
import { formatNumber, formatTime } from './healthFormat';

const CHART_H = 32;
const PLOT_H = 29;

export const TrafficChart = ({ series = [], totals = {} }) => {
  const [hoverIdx, setHoverIdx] = useState(null);
  const maxReq = Math.max(1, ...series.map((p) => p.requests || 0));
  const barW = 100 / Math.max(1, series.length);
  const hovered = hoverIdx != null ? series[hoverIdx] : null;

  return (
    <div className="sh-chart-wrap">
      <div className="sh-chart-readout" aria-live="polite">
        {hovered ? (
          <>
            <strong>{formatTime(hovered.minute)}</strong>
            <span>{formatNumber(hovered.requests)} req</span>
            <span className={hovered.err5xx > 0 ? 'sh-text--err' : ''}>{hovered.err5xx} 5xx</span>
            <span>{hovered.err4xx ?? 0} 4xx</span>
            <span className={hovered.slow > 0 ? 'sh-text--warn' : ''}>{hovered.slow} slow</span>
            <span>avg {hovered.avgMs} ms</span>
          </>
        ) : (
          <span className="sh-meta">Hover a bar to inspect that minute</span>
        )}
      </div>

      <div className="sh-chart-body">
        <div className="sh-chart-yaxis" aria-hidden="true">
          <span>{maxReq}</span>
          <span>{Math.round(maxReq / 2)}</span>
          <span>0</span>
        </div>
        <svg
          className="sh-chart-svg"
          viewBox={`0 0 100 ${CHART_H}`}
          preserveAspectRatio="none"
          role="img"
          aria-label="API requests per minute over the last 60 minutes"
          onMouseLeave={() => setHoverIdx(null)}
        >
          {[0, 0.5, 1].map((f) => (
            <line
              key={f}
              x1="0"
              x2="100"
              y1={PLOT_H - f * (PLOT_H - 1)}
              y2={PLOT_H - f * (PLOT_H - 1)}
              className="sh-grid-line"
              vectorEffect="non-scaling-stroke"
            />
          ))}
          {series.map((p, idx) => {
            const reqH = Math.max(p.requests > 0 ? 1.2 : 0.4, ((p.requests || 0) / maxReq) * (PLOT_H - 1));
            const errH = p.err5xx > 0 ? Math.max(1.2, ((p.err5xx || 0) / maxReq) * (PLOT_H - 1)) : 0;
            const x = idx * barW + barW * 0.15;
            const w = Math.max(0.5, barW * 0.7);
            const active = hoverIdx === idx;
            return (
              <g key={p.minute || idx} onMouseEnter={() => setHoverIdx(idx)}>
                <rect x={idx * barW} y="0" width={barW} height={CHART_H} className="sh-bar-hit" />
                <rect
                  x={x}
                  y={PLOT_H - reqH}
                  width={w}
                  height={reqH}
                  rx="0.4"
                  className={`sh-bar ${p.requests > 0 ? '' : 'sh-bar--idle'} ${active ? 'sh-bar--active' : ''}`}
                />
                {errH > 0 && <rect x={x} y={PLOT_H - errH} width={w} height={errH} rx="0.4" className="sh-bar-err" />}
              </g>
            );
          })}
        </svg>
      </div>

      <div className="sh-chart-axis">
        <span>60 min ago</span>
        <span>30 min</span>
        <span>Now</span>
      </div>

      <div className="sh-chart-totals">
        <div>
          <span>Requests</span>
          <strong>{formatNumber(totals.requests)}</strong>
        </div>
        <div>
          <span>Peak</span>
          <strong>{maxReq}/min</strong>
        </div>
        <div>
          <span>Avg latency</span>
          <strong>{totals.avgMs ?? 0} ms</strong>
        </div>
        <div>
          <span>5xx</span>
          <strong className={(totals.err5xx || 0) > 0 ? 'sh-text--err' : ''}>{totals.err5xx ?? 0}</strong>
        </div>
        <div>
          <span>4xx</span>
          <strong>{totals.err4xx ?? 0}</strong>
        </div>
        <div>
          <span>Slow</span>
          <strong className={(totals.slow || 0) > 0 ? 'sh-text--warn' : ''}>{totals.slow ?? 0}</strong>
        </div>
      </div>
    </div>
  );
};

export default TrafficChart;

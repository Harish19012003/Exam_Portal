import React from 'react';
import { Smartphone } from 'lucide-react';

/** Shown when the open exam has no Device Master of its own. Never paints another exam. */
export const DeviceMasterMissing = ({ examLabel, canCreate = false }) => (
  <div className="dm-tab-empty" role="status">
    <Smartphone size={22} aria-hidden="true" />
    <div>
      <h4 className="dm-tab-empty-title">Device Master is not created</h4>
      <p className="dm-tab-empty-hint">
        {examLabel
          ? `Device Master is not created for ${examLabel}.`
          : 'Open a Bio-Metric exam, then open Device Master for that exam.'}
        {canCreate ? ' Load shifts from the token to create it for this exam.' : ''}
      </p>
    </div>
  </div>
);

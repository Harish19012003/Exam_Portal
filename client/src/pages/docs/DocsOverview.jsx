import React from 'react';
import { ArrowRight } from 'lucide-react';
import { DOCS_OVERVIEW } from './docsContent';
import { scrollToFlow } from './docsHelpers';

/** "The big picture": how an exam is set up, as a row of icon steps. */
export const DocsBigPicture = () => (
  <section className="docs-panel" aria-labelledby="docs-big-picture">
    <h2 id="docs-big-picture" className="docs-panel-title">The big picture</h2>
    <p className="docs-panel-sub">How an exam is set up, from columns to exam day. Click a step to jump to it.</p>
    <ol className="docs-overview">
      {DOCS_OVERVIEW.map((step, index) => {
        const Icon = step.icon;
        return (
          <li key={step.flow}>
            <button type="button" className="docs-step" onClick={() => scrollToFlow(step.flow)}>
              <span className="docs-step-icon" aria-hidden="true">
                <Icon size={18} strokeWidth={2} />
              </span>
              <span className="docs-step-title">
                {index + 1}. {step.title}
              </span>
              <span className="docs-step-text">{step.text}</span>
            </button>
            {index < DOCS_OVERVIEW.length - 1 ? (
              <ArrowRight className="docs-arrow" size={16} aria-hidden="true" />
            ) : null}
          </li>
        );
      })}
    </ol>
  </section>
);

/** Icon tile for every flow (only the ones matching the current search / filter). */
export const DocsFlowMap = ({ flows }) => (
  <section className="docs-panel" aria-labelledby="docs-flow-map">
    <h2 id="docs-flow-map" className="docs-panel-title">All flows</h2>
    <p className="docs-panel-sub">{flows.length} flow{flows.length === 1 ? '' : 's'}. Click an icon to read how it works.</p>
    <ul className="docs-map">
      {flows.map((flow) => {
        const Icon = flow.icon;
        return (
          <li key={flow.id} data-cat={flow.category}>
            <button type="button" className="docs-tile" onClick={() => scrollToFlow(flow.id)} title={flow.title}>
              <span className="docs-tile-icon" aria-hidden="true">
                <Icon size={20} strokeWidth={2} />
              </span>
              <span className="docs-tile-label">{flow.title}</span>
            </button>
          </li>
        );
      })}
    </ul>
  </section>
);

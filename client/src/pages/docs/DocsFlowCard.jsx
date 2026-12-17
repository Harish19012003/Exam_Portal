import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';

/** One flow: icon, summary, optional chips / steps / notes and an "Open" link. */
export const DocsFlowCard = ({ flow, canOpen }) => {
  const Icon = flow.icon;
  return (
    <article id={`docs-${flow.id}`} className="docs-card" data-cat={flow.category}>
      <header className="docs-card-head">
        <span className="docs-card-icon" aria-hidden="true">
          <Icon size={20} strokeWidth={2} />
        </span>
        <h3 className="docs-card-title">{flow.title}</h3>
      </header>

      <p className="docs-card-summary">{flow.summary}</p>

      {flow.chips?.length ? (
        <ul className="docs-chips" aria-label={`${flow.title} pages`}>
          {flow.chips.map((chip) => {
            const ChipIcon = chip.icon;
            return (
              <li key={chip.label} className="docs-chip">
                {ChipIcon ? <ChipIcon size={13} strokeWidth={2} aria-hidden="true" /> : null}
                {chip.label}
              </li>
            );
          })}
        </ul>
      ) : null}

      {flow.steps?.length ? (
        <ol className="docs-steps">
          {flow.steps.map((step) => (
            <li key={step}>{step}</li>
          ))}
        </ol>
      ) : null}

      {flow.notes?.length ? (
        <ul className="docs-notes">
          {flow.notes.map((note) => (
            <li key={note}>{note}</li>
          ))}
        </ul>
      ) : null}

      {flow.link && canOpen ? (
        <Link className="docs-card-link" to={flow.link.to}>
          {flow.link.label}
          <ArrowRight size={14} aria-hidden="true" />
        </Link>
      ) : null}
    </article>
  );
};

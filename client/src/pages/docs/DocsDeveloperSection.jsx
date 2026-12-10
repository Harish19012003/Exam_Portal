import React from 'react';
import { SlidersHorizontal } from 'lucide-react';

const STANDARD_PAGES = [
  { label: 'Op/Guard List' },
  { label: 'Mock Day' },
  { label: 'Op/Guard Calling', collection: 'exam_calling_rows' },
  { label: 'Exam Day' },
];

const CollectionName = ({ name }) => (
  <code className="docs-dev-collection" title="MongoDB collection">
    {name}
  </code>
);

const ServicePages = ({ bio = false }) => (
  <ul className="docs-dev-sublist">
    {STANDARD_PAGES.map((page) => (
      <li key={page.label}>
        {page.label}
        {page.collection ? <CollectionName name={page.collection} /> : null}
      </li>
    ))}
    {bio ? (
      <li>
        Bio Address <span className="docs-dev-extra">extra for Bio</span>
      </li>
    ) : null}
  </ul>
);

/**
 * Developer perspective for Documentation.
 * Cards grow as you share how each piece should work from a build point of view.
 */
export const DocsDeveloperSection = () => (
  <div className="docs-developer">
    <section className="docs-panel" aria-labelledby="docs-dev-notes">
      <h2 id="docs-dev-notes" className="docs-panel-title">Your notes</h2>
      <p className="docs-panel-sub">Developer cards — how we build and maintain each piece.</p>

      <div className="docs-grid">
        <article className="docs-card docs-dev-card" id="docs-service-preset" data-cat="columns">
          <div className="docs-card-head">
            <span className="docs-card-icon" aria-hidden="true">
              <SlidersHorizontal size={20} strokeWidth={2} />
            </span>
            <h3 className="docs-card-title">
              Service preset <CollectionName name="exam_field_presets" />
            </h3>
          </div>
          <p className="docs-card-summary">
            First come into Services. Each service can have presets for Op/Guard List, Mock Day, Op/Guard Calling, and Exam Day.
            Service type Bio gets one extra: Bio Address. Shared page rows use{' '}
            <CollectionName name="exam_rows" />; only Op/Guard Calling uses its own collection.
          </p>
          <ol className="docs-steps">
            <li>
              Services <CollectionName name="exam_rows" />
              <ul className="docs-dev-sublist">
                <li>
                  Service 1 (type Bio)
                  <ServicePages bio />
                </li>
                <li>
                  Service 2
                  <ServicePages />
                </li>
                <li>
                  Service 3
                  <ServicePages />
                </li>
              </ul>
            </li>
          </ol>
          <ul className="docs-notes">
            <li>
              <strong>Shared collection pages</strong> (<CollectionName name="exam_rows" />
              — Op/Guard List, Mock Day, Exam Day, Bio Address): same row documents. A combined
              column on Mock Day can join Center list keys (e.g. center_name + center_address)
              from those shared values — no support columns required on Mock Day.
            </li>
            <li>
              <strong>Own-collection pages</strong> (Op/Guard Calling →{' '}
              <CollectionName name="exam_calling_rows" />
              ): keep their own rows for shape/expand, but must update when shared source data
              changes (import, edit, date shifts, hide/unhide). Never a stale fork of truth —
              sync from Center list / shared rows.
            </li>
          </ul>
        </article>
      </div>
    </section>
  </div>
);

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

          <h4 className="docs-dev-subtitle">How calculation works</h4>
          <p className="docs-card-summary">
            Two kinds of “calculation” live on a service preset. Neither invents new truth —
            both <em>read</em> values that already sit on the row documents above and paint a
            derived cell for display (or for Unique import rollups).
          </p>

          <ol className="docs-steps">
            <li>
              <strong>Combined column</strong> (join text on one row)
              <ul className="docs-dev-sublist">
                <li>
                  How to do it: preset editor → Bulk add → Import from preset → tick 2+ columns
                  → turn on <em>Combine into one column</em> → name it, pick separator / order →
                  Add combined column → Save.
                </li>
                <li>
                  How it works: the preset stores only the recipe —
                  <code className="docs-dev-collection">dataType: combined</code> plus
                  <code className="docs-dev-collection">combine.keys</code> and
                  <code className="docs-dev-collection">combine.separator</code>. The joined
                  string is <em>not</em> saved on the row. At display time the table reads the
                  part keys from the same row’s value bag and joins non-empty parts
                  (e.g. <code className="docs-dev-collection">center_name</code> +{' '}
                  <code className="docs-dev-collection">center_address</code> →
                  “ABC School, 12 MG Road”).
                </li>
                <li>
                  Shared pages (<CollectionName name="exam_rows" />): parts can live on Center
                  list only. Mock Day (and Op/Guard List / Exam Day / Bio Address) still see
                  them because they share the same documents — no support columns on Mock Day.
                </li>
                <li>
                  Op/Guard Calling (<CollectionName name="exam_calling_rows" />): its own rows,
                  so every part key must exist on that page (or stay in sync from Center list /
                  shared rows). Otherwise the join has nothing to read.
                </li>
              </ul>
            </li>
            <li>
              <strong>Unique import calculation</strong> (Count / Sum across a group)
              <ul className="docs-dev-sublist">
                <li>
                  How to do it: Bulk add → Import from preset → Unique import → pick the unique
                  key(s) → add a calculation: Count (optionally where a column matches) or Sum
                  of a source field → Write to a column on this page → Save.
                </li>
                <li>
                  How it works: Unique import collapses many center rows into one row per unique
                  key. For each group it either counts matching members or sums a source number
                  (including Max-all-day / date-shift formulas when that is the Sum-of source),
                  then writes the result into the Write-to column on the rolled-up row.
                </li>
                <li>
                  Same collection rule: on shared pages the source numbers come from{' '}
                  <CollectionName name="exam_rows" />; Calling must have those source columns
                  on its own rows (kept in sync).
                </li>
              </ul>
            </li>
          </ol>

          <ul className="docs-notes">
            <li>
              <strong>Not stored as a fork:</strong> combined cells are painted on read and
              stripped before persist. Editing a part on Center list updates every shared tab
              that joins it on the next load.
            </li>
            <li>
              <strong>Formula columns</strong> (Feature Builder type Formula / date-shift Max /
              All day) are a third, per-cell expression over{' '}
              <code className="docs-dev-collection">{'{column_key}'}</code> tokens — also
              computed at display time, not a separate Mongo collection.
            </li>
          </ul>
        </article>
      </div>
    </section>
  </div>
);

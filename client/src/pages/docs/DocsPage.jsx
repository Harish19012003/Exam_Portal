import React, { useEffect, useMemo, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { Search, X } from 'lucide-react';
import { PageHeading, PageShell } from '../../components/PageHeading';
import { useAccess } from '../../hooks/useAccess';
import { DOCS_CATEGORIES, DOCS_FLOWS } from './docsContent';
import { flowMatches, scrollToFlow } from './docsHelpers';
import { DocsBigPicture, DocsFlowMap } from './DocsOverview';
import { DocsFlowCard } from './DocsFlowCard';
import './DocsPage.css';

/**
 * Documentation: every flow in the portal with an icon, a short explanation and, where it
 * helps, the steps. Static content (docsContent.js) — no server data.
 */
export const DocsPage = () => {
  const { hash } = useLocation();
  const { ready, canPage } = useAccess();
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('all');

  const flows = useMemo(
    () => DOCS_FLOWS.filter((f) => (category === 'all' || f.category === category) && flowMatches(f, query)),
    [category, query],
  );
  const filtering = category !== 'all' || query.trim() !== '';

  // Deep link: /docs#combined jumps to that flow.
  useEffect(() => {
    const id = String(hash || '').replace(/^#/, '');
    if (id) window.setTimeout(() => scrollToFlow(id), 60);
  }, [hash]);

  const canOpen = (flow) => !flow.link?.page || !ready || canPage(flow.link.page);

  return (
    <PageShell className="docs-page">
      <PageHeading
        title="Documentation"
        subtitle="How the portal works. One card for every flow."
      />

      <div className="docs-toolbar">
        <label className="docs-search">
          <Search size={16} aria-hidden="true" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search flows, e.g. combined, preset, calling"
            aria-label="Search documentation"
          />
          {query ? (
            <button type="button" className="docs-search-clear" onClick={() => setQuery('')} aria-label="Clear search">
              <X size={14} />
            </button>
          ) : null}
        </label>

        <div className="docs-filters" role="group" aria-label="Filter by area">
          <button
            type="button"
            className={`docs-filter${category === 'all' ? ' is-on' : ''}`}
            aria-pressed={category === 'all'}
            onClick={() => setCategory('all')}
          >
            All
          </button>
          {DOCS_CATEGORIES.map((c) => {
            const Icon = c.icon;
            return (
              <button
                key={c.id}
                type="button"
                className={`docs-filter${category === c.id ? ' is-on' : ''}`}
                aria-pressed={category === c.id}
                onClick={() => setCategory(c.id)}
              >
                <Icon size={14} strokeWidth={2} aria-hidden="true" />
                {c.label}
              </button>
            );
          })}
        </div>
      </div>

      {!filtering ? <DocsBigPicture /> : null}

      {flows.length === 0 ? (
        <p className="docs-empty" role="status">
          No flows match “{query.trim()}”. Try another word, or clear the filter.
        </p>
      ) : (
        <>
          <DocsFlowMap flows={flows} />
          {DOCS_CATEGORIES.map((c) => {
            const inCategory = flows.filter((f) => f.category === c.id);
            if (!inCategory.length) return null;
            const Icon = c.icon;
            return (
              <section key={c.id} className="docs-section" data-cat={c.id} aria-labelledby={`docs-sec-${c.id}`}>
                <h2 id={`docs-sec-${c.id}`} className="docs-section-title">
                  <Icon size={18} strokeWidth={2} aria-hidden="true" />
                  {c.label}
                </h2>
                <div className="docs-grid">
                  {inCategory.map((flow) => (
                    <DocsFlowCard key={flow.id} flow={flow} canOpen={canOpen(flow)} />
                  ))}
                </div>
              </section>
            );
          })}
        </>
      )}
    </PageShell>
  );
};

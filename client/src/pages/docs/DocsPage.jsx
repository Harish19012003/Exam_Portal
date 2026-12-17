import React, { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { BookOpen, Code2 } from 'lucide-react';
import { PageHeading, PageShell } from '../../components/PageHeading';
import { scrollToFlow } from './docsHelpers';
import { DocsPortalGuide } from './DocsPortalGuide';
import { DocsDeveloperSection } from './DocsDeveloperSection';
import './DocsPage.css';

const SECTIONS = {
  portal: {
    id: 'portal',
    label: 'Portal guide',
    subtitle: 'How the portal works for operators. One card for every flow.',
    icon: BookOpen,
  },
  developer: {
    id: 'developer',
    label: 'Developer',
    subtitle: 'How we build and maintain the portal — your notes and decisions.',
    icon: Code2,
  },
};

/**
 * Documentation: two perspectives — Portal guide (operators) and Developer (build notes).
 * Portal content is static (docsContent.js). Developer notes grow as you share them in chat.
 */
export const DocsPage = () => {
  const { hash } = useLocation();
  const [section, setSection] = useState('portal');
  const active = SECTIONS[section] || SECTIONS.portal;

  // Deep link: /docs#combined jumps to that flow (portal guide).
  useEffect(() => {
    const id = String(hash || '').replace(/^#/, '');
    if (!id) return;
    setSection('portal');
    window.setTimeout(() => scrollToFlow(id), 60);
  }, [hash]);

  return (
    <PageShell className="docs-page">
      <PageHeading title="Documentation" subtitle={active.subtitle} />

      <div className="docs-sections" role="tablist" aria-label="Documentation perspective">
        {Object.values(SECTIONS).map((s) => {
          const Icon = s.icon;
          const on = section === s.id;
          return (
            <button
              key={s.id}
              type="button"
              role="tab"
              id={`docs-tab-${s.id}`}
              aria-selected={on}
              aria-controls={`docs-panel-${s.id}`}
              className={`docs-section-tab${on ? ' is-on' : ''}`}
              onClick={() => setSection(s.id)}
            >
              <Icon size={16} strokeWidth={2} aria-hidden="true" />
              {s.label}
            </button>
          );
        })}
      </div>

      <div
        id={`docs-panel-${active.id}`}
        role="tabpanel"
        aria-labelledby={`docs-tab-${active.id}`}
        className="docs-section-panel"
      >
        {section === 'portal' ? <DocsPortalGuide /> : <DocsDeveloperSection />}
      </div>
    </PageShell>
  );
};

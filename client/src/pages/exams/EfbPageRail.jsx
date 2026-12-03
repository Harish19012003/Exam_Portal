/**
 * EfbPageRail
 *
 * Page-mode left-side navigation rail extracted from ExamFieldBuilder.
 * Owns the import-preset drop-down menu state (open/close, positioning,
 * click-outside) so ExamFieldBuilder no longer needs those four
 * state variables and two layout effects.
 *
 * Returns null when variant !== 'page' (isPage === false).
 */
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Plus,
  Settings2,
  Link2,
  LayoutGrid,
  FileText,
  Sparkles,
  GitBranch,
  Phone,
  Database,
  List,
  Tags,
  Copy,
  Sigma,
  Layers,
  Rows3,
  Wand2,
  KeyRound,
  Asterisk,
} from 'lucide-react';
import { FIELD_GROUP_DETAILS } from './fieldGroups';
import {
  isDeviceMasterViewKey,
  deviceMasterViewLabel,
  examViewLabel,
} from '@exam-view/shared';

// ── group icon map (mirrors the original in ExamFieldBuilder) ────────────────
const GROUP_ICONS = {
  all: LayoutGrid,
  own: FileText,
  smartPick: Sparkles,
  source: Link2,
  dependency: GitBranch,
  phone: Phone,
  linked: Link2,
  table: Database,
  config: List,
  tags: Tags,
  exam: Copy,
  formula: Sigma,
  combined: Layers,
  summary: Rows3,
  same: Wand2,
  unique: KeyRound,
  required: Asterisk,
};

/**
 * @param {{
 *   isPage: boolean,
 *   groupSections: array,
 *   hasDetails: boolean,
 *   showDetails: boolean,
 *   activeItem: object|null,
 *   activeGroup: string,
 *   setActiveGroup: function,
 *   setFieldSearch: function,
 *   detailsLabel: string,
 *   detailsAlert: boolean,
 *   railExtra: React.ReactNode,
 *   presetSources: array|null,
 *   openImportFromPreset: function,
 * }} props
 */
export const EfbPageRail = ({
  isPage,
  groupSections,
  hasDetails,
  showDetails,
  activeItem,
  activeGroup,
  setActiveGroup,
  setFieldSearch,
  detailsLabel,
  detailsAlert,
  railExtra,
  presetSources,
  openImportFromPreset,
}) => {
  // ── import-preset drop-down (state owned here, not in parent) ────────────
  const [importMenuOpen, setImportMenuOpen] = useState(false);
  const [importMenuPos, setImportMenuPos] = useState(null);
  const importMenuRef = useRef(null);
  const importTriggerRef = useRef(null);

  // Position the floating drop-down below / above the trigger button.
  useLayoutEffect(() => {
    if (!importMenuOpen || !importTriggerRef.current) {
      setImportMenuPos(null);
      return undefined;
    }
    const place = () => {
      const r = importTriggerRef.current?.getBoundingClientRect();
      if (!r) return;
      const width = Math.min(340, Math.max(260, window.innerWidth - 24));
      const left = Math.max(12, Math.min(r.left, window.innerWidth - width - 12));
      const below = window.innerHeight - r.bottom - 12;
      const above = r.top - 12;
      const maxHeight = Math.max(160, Math.min(320, Math.max(below, above)));
      const openUp = below < 200 && above > below;
      setImportMenuPos(
        openUp
          ? { left, width, bottom: window.innerHeight - r.top + 6, maxHeight }
          : { left, width, top: r.bottom + 6, maxHeight },
      );
    };
    place();
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => {
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
    };
  }, [importMenuOpen]);

  // Close on outside click / Escape.
  useEffect(() => {
    if (!importMenuOpen) return undefined;
    const onPointer = (e) => {
      const t = e.target;
      if (importMenuRef.current?.contains(t) || importTriggerRef.current?.contains(t)) return;
      setImportMenuOpen(false);
    };
    const onKey = (e) => {
      if (e.key === 'Escape') setImportMenuOpen(false);
    };
    document.addEventListener('mousedown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [importMenuOpen]);

  // Page mode only.
  if (!isPage) return null;

  // ── derived ───────────────────────────────────────────────────────────────
  const groupIcon = (kind) => GROUP_ICONS[kind] || Layers;
  const canImportPreset = Array.isArray(presetSources) && presetSources.length > 0;

  // Inject an empty "Imported from" section header when presets exist but no
  // fields have been imported yet (keeps the rail consistent).
  const railSections =
    canImportPreset && !groupSections.some((sec) => sec.id === 'imported')
      ? [
          ...groupSections.slice(0, 1),
          { id: 'imported', title: 'Imported from', items: [] },
          ...groupSections.slice(1),
        ]
      : groupSections;

  // ── render ────────────────────────────────────────────────────────────────
  return (
    <nav className="efb-rail" aria-label="Field groups">
      {hasDetails && (
        <div className="efb-rail-section">
          <button
            type="button"
            className={`efb-rail-item${showDetails ? ' is-active' : ''}`}
            aria-current={showDetails ? 'page' : undefined}
            onClick={() => setActiveGroup(FIELD_GROUP_DETAILS)}
          >
            <Settings2 size={15} aria-hidden="true" />
            <span className="efb-rail-label">{detailsLabel}</span>
            {detailsAlert && (
              <span className="efb-rail-alert" title="Needs attention" aria-label="Needs attention">
                !
              </span>
            )}
          </button>
        </div>
      )}
      {railExtra}
      {railSections.map((sec) => (
        <div key={sec.id} className="efb-rail-section">
          <div className="efb-rail-title">{sec.title}</div>
          {sec.items.map((it) => {
            const Icon = groupIcon(it.kind);
            const active = !showDetails && activeItem?.id === it.id;
            return (
              <button
                key={it.id}
                type="button"
                className={`efb-rail-item${active ? ' is-active' : ''}${it.kind === 'source' ? ' is-source' : ''}`}
                aria-current={active ? 'page' : undefined}
                title={it.hint || it.label}
                onClick={() => {
                  setActiveGroup(it.id);
                  setFieldSearch('');
                }}
              >
                <Icon size={15} aria-hidden="true" />
                <span className="efb-rail-label">{it.label}</span>
                <span className="efb-rail-count">{it.ids.size}</span>
              </button>
            );
          })}
          {sec.id === 'imported' && canImportPreset && (
            <div className="efb-rail-import">
              <button
                ref={importTriggerRef}
                type="button"
                className={`efb-rail-item efb-rail-action${importMenuOpen ? ' is-open' : ''}`}
                onClick={() => setImportMenuOpen((v) => !v)}
                aria-haspopup="listbox"
                aria-expanded={importMenuOpen}
                title="Import shared fields from another field preset"
              >
                <Plus size={15} aria-hidden="true" />
                <span className="efb-rail-label">Import from preset</span>
              </button>
              {importMenuOpen &&
                importMenuPos &&
                createPortal(
                  <div
                    ref={importMenuRef}
                    className="efb-rail-import-menu"
                    role="listbox"
                    aria-label="Choose a preset to import"
                    style={{
                      left: importMenuPos.left,
                      width: importMenuPos.width,
                      maxHeight: importMenuPos.maxHeight,
                      ...(importMenuPos.top != null
                        ? { top: importMenuPos.top }
                        : { bottom: importMenuPos.bottom }),
                    }}
                  >
                    <div className="efb-rail-import-hint">Choose a preset</div>
                    {(presetSources || []).map((p) => {
                      const count = p.fieldCount ?? p.fields?.length ?? 0;
                      const page = isDeviceMasterViewKey(p.view)
                        ? deviceMasterViewLabel(p.view)
                        : examViewLabel(p.view);
                      const subParts = [p.serviceValue, page].filter(Boolean);
                      if (count) subParts.push(`${count} field${count === 1 ? '' : 's'}`);
                      const sub = subParts.join(' · ');
                      return (
                        <button
                          key={p.id}
                          type="button"
                          role="option"
                          className="efb-rail-import-option"
                          onClick={() => {
                            setImportMenuOpen(false);
                            openImportFromPreset(p.id);
                          }}
                          title={p.name}
                        >
                          <span className="efb-rail-import-name">{p.name || 'Untitled preset'}</span>
                          {sub ? <span className="efb-rail-import-meta">{sub}</span> : null}
                        </button>
                      );
                    })}
                  </div>,
                  document.body,
                )}
            </div>
          )}
        </div>
      ))}
    </nav>
  );
};

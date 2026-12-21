import React, { Suspense, lazy, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { useQuery } from '@tanstack/react-query';
import {
  AlertCircle,
  FileText,
  Mail,
  MessageCircle,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Trash2,
} from 'lucide-react';
import { useConfirm } from '../../feedback';
import { useToast } from '../../components/ui/Toast';
import { queryKeys } from '../../api/queryKeys';
import { listExamPresets } from '../exams/examPresetApi';
import { fetchExamTableConfig } from '../exams/examTableConfig';
import { useCommunicationTemplates } from './useCommunicationTemplates';
import { useUrlState } from '../../hooks/useUrlState';
import { useEmailAccountChoices } from './useEmailAccountChoices';
import { templateVariablesFromExamPresets } from './examTableTemplateVariables';
import './CommunicationTemplatesTab.css';

// The composer (editors, previews, device frames) is large — load it only when someone opens it.
const TemplateComposerModal = lazy(() =>
  import('../../components/communications/TemplateComposerModal').then((m) => ({ default: m.TemplateComposerModal })),
);

const CHANNELS = [
  { id: 'email', label: 'Email', Icon: Mail },
  { id: 'whatsapp', label: 'WhatsApp', Icon: MessageCircle },
];

const errorText = (err, fallback) => err?.response?.data?.message || err?.message || fallback;

const formatDate = (value) => {
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
};

const ChannelBadges = ({ channels }) =>
  channels.length === 0 ? (
    <span className="ctt-muted">Nothing switched on</span>
  ) : (
    <span className="ctt-badges">
      {CHANNELS.filter((c) => channels.includes(c.id)).map(({ id, label, Icon }) => (
        <span key={id} className={`ctt-badge ctt-badge--${id}`}>
          <Icon size={13} aria-hidden="true" />
          {label}
        </span>
      ))}
    </span>
  );

/** Settings → Communication Templates: create, edit, trash and restore reusable Email / WhatsApp messages. */
export const CommunicationTemplatesTab = ({ actionsSlot = null }) => {
  const confirm = useConfirm();
  const { addToast } = useToast();
  const { activeQuery, trashQuery, templates, trashed, save, archive, remove } = useCommunicationTemplates();

  const [view, setView] = useUrlState('templatesView', 'active', ['active', 'trash']);
  const [channel, setChannel] = useUrlState('channel', 'all', ['all', 'email', 'whatsapp']);
  const [search, setSearch] = useState('');
  const [composerOpen, setComposerOpen] = useState(false);
  const [editing, setEditing] = useState(null); // null → "New template"
  const [busyId, setBusyId] = useState('');

  const emailAccounts = useEmailAccountChoices(composerOpen);
  // Field presets + exam form headers → `{{center_code}}`, `{{cso_designation}}`, … in Variables.
  const presetsQuery = useQuery({
    queryKey: queryKeys.exams.presets(),
    queryFn: listExamPresets,
    enabled: composerOpen,
    staleTime: 5 * 60_000,
  });
  const examHeadersQuery = useQuery({
    queryKey: queryKeys.exams.config(),
    queryFn: fetchExamTableConfig,
    enabled: composerOpen,
    staleTime: 5 * 60_000,
  });
  const examTableVariables = useMemo(
    () =>
      templateVariablesFromExamPresets(
        presetsQuery.data || [],
        examHeadersQuery.data?.fields || [],
      ),
    [presetsQuery.data, examHeadersQuery.data],
  );

  const inTrash = view === 'trash';
  const source = inTrash ? trashed : templates;
  const activeQueryState = inTrash ? trashQuery : activeQuery;

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return source.filter(
      (t) =>
        (channel === 'all' || t.channels.includes(channel)) &&
        (!q || t.name.toLowerCase().includes(q) || (t.description || '').toLowerCase().includes(q)),
    );
  }, [source, channel, search]);

  const channelCount = (id) => (id === 'all' ? templates.length : templates.filter((t) => t.channels.includes(id)).length);

  const openComposer = (template = null) => {
    setEditing(template);
    setComposerOpen(true);
  };

  const handleSave = async (draft) => {
    try {
      await save({ id: editing?.id, draft });
      addToast(editing ? 'Template saved' : 'Template created', 'success');
      setComposerOpen(false);
    } catch (err) {
      // The composer stays open so nothing typed is lost.
      addToast(errorText(err, 'Could not save the template'), 'error');
    }
  };

  const run = async (id, task, failure) => {
    setBusyId(id);
    try {
      await task();
    } catch (err) {
      addToast(errorText(err, failure), 'error');
    } finally {
      setBusyId('');
    }
  };

  const handleTrash = (t) =>
    run(t.id, async () => {
      await archive({ id: t.id, archived: true });
      addToast('Moved to Trash', 'success');
    }, 'Could not move the template to Trash');

  const handleRestore = (t) =>
    run(t.id, async () => {
      await archive({ id: t.id, archived: false });
      addToast('Template restored', 'success');
    }, 'Could not restore the template');

  const handleDelete = async (t) => {
    const ok = await confirm({
      title: 'Delete template?',
      message: `"${t.name}" will be deleted for good.`,
      destructive: true,
    });
    if (!ok) {return;}
    await run(t.id, async () => {
      await remove(t.id);
      addToast('Template deleted', 'success');
    }, 'Could not delete the template');
  };

  const newButton = (
    <button type="button" className="config-add-btn primary" onClick={() => openComposer(null)} aria-label="New template">
      <Plus size={14} aria-hidden="true" />
      <span>New template</span>
    </button>
  );

  const isEmpty = !activeQueryState.isLoading && rows.length === 0;

  return (
    <div className="ctt">
      {actionsSlot ? createPortal(<div className="config-toolbar-actions">{newButton}</div>, actionsSlot) : <div className="ctt-head">{newButton}</div>}

      <div className="ctt-toolbar">
        <div className="ctt-chips" role="tablist" aria-label="Show">
          <button type="button" role="tab" aria-selected={!inTrash} className={`ctt-chip ${!inTrash ? 'is-on' : ''}`} onClick={() => setView('active')}>
            Templates <span className="ctt-chip-n">{templates.length}</span>
          </button>
          <button type="button" role="tab" aria-selected={inTrash} className={`ctt-chip ${inTrash ? 'is-on' : ''}`} onClick={() => setView('trash')}>
            <Trash2 size={13} aria-hidden="true" /> Trash <span className="ctt-chip-n">{trashed.length}</span>
          </button>
        </div>
        {!inTrash && (
          <div className="ctt-chips" role="group" aria-label="Channel">
            {[{ id: 'all', label: 'All channels' }, ...CHANNELS].map(({ id, label }) => (
              <button key={id} type="button" aria-pressed={channel === id} className={`ctt-chip ${channel === id ? 'is-on' : ''}`} onClick={() => setChannel(id)}>
                {label} <span className="ctt-chip-n">{channelCount(id)}</span>
              </button>
            ))}
          </div>
        )}
        <label className="ctt-search">
          <Search size={14} aria-hidden="true" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search templates"
            aria-label="Search templates"
          />
        </label>
      </div>

      {activeQueryState.isError ? (
        <div className="ctt-state" role="alert">
          <AlertCircle size={18} aria-hidden="true" />
          <span>{errorText(activeQueryState.error, 'Could not load the templates.')}</span>
          <button type="button" className="config-add-btn secondary" onClick={() => activeQueryState.refetch()}>Try again</button>
        </div>
      ) : activeQueryState.isLoading ? (
        <div className="ctt-skeleton" aria-busy="true">
          {Array.from({ length: 5 }).map((_, i) => <div key={i} className="ctt-skeleton-row" />)}
        </div>
      ) : isEmpty ? (
        <div className="ctt-state ctt-state--empty">
          <FileText size={28} aria-hidden="true" />
          <strong>{inTrash ? 'Trash is empty' : source.length ? 'No templates match' : 'No templates yet'}</strong>
          <span>
            {inTrash
              ? 'Templates you move to Trash show up here.'
              : source.length
                ? 'Try a different search or channel.'
                : 'Create a reusable Email or WhatsApp message with {{variables}} filled in when it is sent.'}
          </span>
          {!inTrash && !source.length && newButton}
        </div>
      ) : (
        <div className="ctt-table-wrap">
          <table className="ctt-table">
            <thead>
              <tr>
                <th scope="col">Template</th>
                <th scope="col">Channels</th>
                <th scope="col">Updated</th>
                <th scope="col" className="ctt-col-actions"><span className="ctt-sr">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              {rows.map((t) => (
                <tr key={t.id} className={busyId === t.id ? 'is-busy' : ''}>
                  <td data-label="Template">
                    <button type="button" className="ctt-name" onClick={() => !inTrash && openComposer(t)} disabled={inTrash} title={inTrash ? t.name : 'Edit template'}>
                      {t.name}
                    </button>
                    {t.description && <span className="ctt-desc">{t.description}</span>}
                  </td>
                  <td data-label="Channels"><ChannelBadges channels={t.channels} /></td>
                  <td data-label="Updated" className="ctt-muted">{formatDate(t.updatedAt)}</td>
                  <td className="ctt-col-actions">
                    {inTrash ? (
                      <>
                        <button type="button" className="ctt-icon-btn" onClick={() => handleRestore(t)} disabled={busyId === t.id} title="Restore" aria-label={`Restore ${t.name}`}>
                          <RotateCcw size={15} aria-hidden="true" />
                        </button>
                        <button type="button" className="ctt-icon-btn is-danger" onClick={() => handleDelete(t)} disabled={busyId === t.id} title="Delete for good" aria-label={`Delete ${t.name} for good`}>
                          <Trash2 size={15} aria-hidden="true" />
                        </button>
                      </>
                    ) : (
                      <>
                        <button type="button" className="ctt-icon-btn" onClick={() => openComposer(t)} title="Edit template" aria-label={`Edit ${t.name}`}>
                          <Pencil size={15} aria-hidden="true" />
                        </button>
                        <button type="button" className="ctt-icon-btn is-danger" onClick={() => handleTrash(t)} disabled={busyId === t.id} title="Move to Trash" aria-label={`Move ${t.name} to Trash`}>
                          <Trash2 size={15} aria-hidden="true" />
                        </button>
                      </>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {composerOpen && (
        <Suspense fallback={null}>
          <TemplateComposerModal
            open={composerOpen}
            mode={editing ? 'edit' : 'create'}
            initial={editing ?? undefined}
            emailAccounts={emailAccounts}
            extraVariables={examTableVariables}
            extraVariablesLabel="From exam tables"
            onClose={() => setComposerOpen(false)}
            onSave={handleSave}
          />
        </Suspense>
      )}
    </div>
  );
};

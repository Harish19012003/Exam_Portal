/**
 * usersImportHandler.js
 * Pure async function that handles all bulk-import modes (add / update / upsert / replace).
 * No React — it is wrapped in a useCallback in useUsersPageState.
 *
 * Returns the success message string on completion, throws on hard failure.
 */
import { apiClient } from '../../api/client';

/**
 * @param {any[]}  csvRows   – rows from the ImportDataModal
 * @param {object} handlers  – { mode, matchKey, onProgress }
 * @param {object} ctx       – runtime dependencies injected by the hook
 */
export async function importUsersRows(csvRows, handlers, ctx) {
  const {
    activeTab,
    tags,
    groups,
    processedUsers,
    currentUser,
    tagIdByName,
    importScope,
    fetchGroups,
    invalidateUsersList,
  } = ctx;

  const mode = handlers?.mode || 'add';
  const matchKey = String(handlers?.matchKey || 'email').trim() || 'email';
  const norm = (v) => String(v ?? '').trim().toLowerCase();

  const scopeTag =
    activeTab.startsWith('tag:')
      ? tags.find((t) => String(t.id) === activeTab.slice(4))
      : null;
  const scopeRole = activeTab.startsWith('role:') ? activeTab.slice(5) : null;
  const scopeGroup =
    activeTab.startsWith('group:')
      ? groups.find((g) => String(g.id) === activeTab.slice(6))
      : null;
  // Match / replace only against the filtered tab list.
  const scopeUsers = processedUsers || [];

  const prepared = (Array.isArray(csvRows) ? csvRows : [])
    .map((row) => {
      const email = String(row.email || '').trim().toLowerCase();
      const first_name = String(row.first_name || '').trim();
      if (!email && !first_name) return null;
      const tagsRaw = row.tags ?? row.Tags ?? '';
      const tagNames = Array.isArray(tagsRaw)
        ? tagsRaw.map((t) => String(t || '').trim()).filter(Boolean)
        : String(tagsRaw || '')
            .split(/[,;|]/)
            .map((t) => t.trim())
            .filter(Boolean);
      // When importing inside a tag tab, ensure that tag is applied.
      if (scopeTag?.name && !tagNames.some((n) => norm(n) === norm(scopeTag.name))) {
        tagNames.push(scopeTag.name);
      }
      const roleRaw = String(row.role || '').trim();
      const role = roleRaw
        ? roleRaw.toLowerCase().replace(/\s+/g, '_')
        : scopeRole || 'user';
      const passwordRaw = String(row.password || '').trim();
      return {
        first_name,
        last_name: String(row.last_name || '').trim(),
        email,
        phone_number: String(row.phone_number || '').trim(),
        user_code: String(row.user_code || '').trim(),
        tags: tagNames,
        role,
        status: String(row.status || 'active').trim().toLowerCase() || 'active',
        timezone: String(row.timezone || 'UTC').trim() || 'UTC',
        password: passwordRaw,
      };
    })
    .filter(Boolean);

  if (!prepared.length) {
    throw new Error('No user rows to import. Include at least first_name and email.');
  }

  const resolveTagIds = (names) => {
    const ids = [];
    const unknown = [];
    names.forEach((name) => {
      const id = tagIdByName.get(norm(name));
      if (!id) unknown.push(name);
      else if (!ids.includes(id)) ids.push(id);
    });
    return { ids, unknown };
  };

  // Dynamically import chunk helper (kept dynamic so it only loads when actually needed).
  const { importRowsInChunks } = await import('../../components/DynamicTable/export/parseImportInWorker');

  let created = 0;
  let updated = 0;
  const errors = [];
  const createdIds = [];

  const createBatches = async (rowsToCreate) => {
    if (!rowsToCreate.length) return;
    const payload = rowsToCreate.map((u) => ({
      ...u,
      password: u.password || 'Password@123',
    }));
    await importRowsInChunks(
      payload,
      async (batch) => {
        const response = await apiClient.post('/users/bulk', { users: batch });
        const result = response.data?.data || {};
        created += result.successCount || 0;
        if (Array.isArray(result.errors)) errors.push(...result.errors);
        (result.createdUsers || []).forEach((u) => {
          if (u?.id) createdIds.push(String(u.id));
        });
      },
      {
        chunkSize: 250,
        // `done` is already cumulative rows sent — do not add `created` again.
        onProgress: (done, total) =>
          handlers?.onProgress?.(Math.min(done + updated, prepared.length), prepared.length || total),
      },
    );
  };

  /** After create inside a custom group, attach new members to that group. */
  const attachCreatedToGroup = async () => {
    if (!scopeGroup?.id || !createdIds.length) return;
    const nextIds = [...new Set([...(scopeGroup.userIds || []).map(String), ...createdIds])];
    await apiClient.put(`/users/groups/${encodeURIComponent(scopeGroup.id)}`, {
      name: scopeGroup.name,
      userIds: nextIds,
      permissions: scopeGroup.permissions || undefined,
    });
    await fetchGroups();
  };

  // ── Replace all ───────────────────────────────────────────────────────────
  if (mode === 'replace') {
    const toDelete = scopeUsers.filter((u) => {
      if (!u?.id) return false;
      if (u.is_primary) return false;
      if (currentUser?.id && String(u.id) === String(currentUser.id)) return false;
      return true;
    });
    let deleted = 0;
    handlers?.onProgress?.(0, prepared.length);
    const DELETE_CONCURRENCY = 6;
    for (let i = 0; i < toDelete.length; i += DELETE_CONCURRENCY) {
      const slice = toDelete.slice(i, i + DELETE_CONCURRENCY);
      await Promise.all(
        slice.map(async (u) => {
          try {
            await apiClient.delete(`/users/${encodeURIComponent(u.id)}`);
            deleted += 1;
          } catch (err) {
            errors.push({
              email: u.email || 'N/A',
              reason: err.response?.data?.message || err.message || 'Delete failed',
            });
          }
        }),
      );
    }
    await createBatches(prepared);
    try {
      await attachCreatedToGroup();
    } catch (err) {
      errors.push({
        email: 'N/A',
        reason: err.response?.data?.message || err.message || 'Could not update group members',
      });
    }
    await invalidateUsersList();
    const failHint = errors.length ? ` (${errors.length} row(s) failed)` : '';
    const scopeBit = importScope.label ? ` in "${importScope.label}"` : '';
    if (created === 0 && errors.length) {
      throw new Error(errors[0]?.reason || errors[0]?.error || 'No users were created.');
    }
    return `Replace all${scopeBit} — removed ${deleted}, created ${created} user${created === 1 ? '' : 's'}${failHint}.`;
  }

  // ── Add only ──────────────────────────────────────────────────────────────
  if (mode === 'add' || !matchKey) {
    await createBatches(prepared);
    try {
      await attachCreatedToGroup();
    } catch (err) {
      errors.push({
        email: 'N/A',
        reason: err.response?.data?.message || err.message || 'Could not update group members',
      });
    }
    await invalidateUsersList();
    const failHint = errors.length ? ` (${errors.length} row(s) failed)` : '';
    const scopeBit = importScope.label ? ` in "${importScope.label}"` : '';
    if (created === 0 && errors.length) {
      throw new Error(errors[0]?.reason || errors[0]?.error || 'No users were created.');
    }
    return `Bulk import finished${scopeBit} — created ${created} user${created === 1 ? '' : 's'}${failHint}.`;
  }

  // ── Update / Upsert ───────────────────────────────────────────────────────
  const lookup = new Map();
  scopeUsers.forEach((u) => {
    const v = norm(u?.[matchKey]);
    if (!v || lookup.has(v)) return;
    lookup.set(v, String(u.id));
  });

  const toUpdate = [];
  const toCreate = [];
  prepared.forEach((row) => {
    const v = norm(row[matchKey]);
    if (!v) return;
    const id = lookup.get(v);
    if (id) toUpdate.push({ id, row });
    else if (mode === 'upsert') toCreate.push(row);
  });

  if (mode === 'update' && !toUpdate.length) {
    throw new Error(`No existing users matched on "${matchKey}". Nothing was updated.`);
  }

  const totalWork = Math.max(toUpdate.length + toCreate.length, 1);

  if (toUpdate.length) {
    const updatePayload = toUpdate
      .map(({ id, row }) => {
        const item = {
          id,
          first_name: row.first_name,
          last_name: row.last_name || null,
          phone_number: row.phone_number || null,
          user_code: row.user_code || null,
          email: row.email,
          role: row.role,
          status: row.status,
          timezone: row.timezone || 'UTC',
        };
        if (row.password) item.password = row.password;
        if (row.tags?.length) {
          const { ids, unknown } = resolveTagIds(row.tags);
          if (unknown.length) {
            errors.push({
              email: row.email || 'N/A',
              reason: `Unknown tag(s): ${unknown.join(', ')}`,
            });
            return null;
          }
          item.tag_ids = ids;
        }
        return item;
      })
      .filter(Boolean);

    await importRowsInChunks(
      updatePayload,
      async (batch) => {
        const response = await apiClient.post('/users/bulk-update', { users: batch });
        const result = response.data?.data || {};
        updated += result.successCount || 0;
        if (Array.isArray(result.errors)) errors.push(...result.errors);
      },
      {
        chunkSize: 250,
        onProgress: (done) =>
          handlers?.onProgress?.(Math.min(done, totalWork), prepared.length || totalWork),
      },
    );
  }

  if (toCreate.length) {
    await createBatches(toCreate);
    try {
      await attachCreatedToGroup();
    } catch (err) {
      errors.push({
        email: 'N/A',
        reason: err.response?.data?.message || err.message || 'Could not update group members',
      });
    }
  }

  await invalidateUsersList();
  const failHint = errors.length ? ` (${errors.length} row(s) failed)` : '';
  const parts = [];
  if (updated) parts.push(`updated ${updated}`);
  if (created) parts.push(`created ${created}`);
  const scopeBit = importScope.label ? ` in "${importScope.label}"` : '';
  if (!updated && !created && errors.length) {
    throw new Error(errors[0]?.reason || errors[0]?.error || 'No users were imported.');
  }
  return `Bulk import finished${scopeBit} — ${parts.join(', ') || 'no changes'}${failHint}.`;
}

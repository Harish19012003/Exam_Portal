import { z } from 'zod';
import { ERROR_CODES } from '@exam-view/shared';
import { AppError } from '../../../core/errors.js';
import { communicationTemplateRepository as repo } from './communication-template.repository.js';
import { sanitizeEmailHtml } from './communication-template.html.js';

export const TEMPLATE_CHANNELS = ['email', 'whatsapp'];

const channel = z.enum(TEMPLATE_CHANNELS);

const customTag = z.object({
  id: z.string().min(1).max(64),
  name: z.string().regex(/^[a-z][a-z0-9_]*$/, 'Tag names use lowercase letters, numbers and underscores').max(60),
  value: z.string().min(1).max(2000),
});

/** Body of create / update — the whole template content (an update replaces it). */
const templateSchema = z.object({
  name: z.string().trim().min(1, 'Give the template a name').max(120),
  description: z.string().max(500).default(''),
  email: z
    .object({
      accountKey: z.string().max(64).default(''),
      fromEmail: z.string().max(254).default(''),
      senderName: z.string().max(120).default(''),
      to: z.string().max(500).default(''),
      cc: z.string().max(500).default(''),
      bcc: z.string().max(500).default(''),
      subject: z.string().max(300).default(''),
      body: z.string().max(200_000).default(''),
    })
    .default({}),
  whatsapp: z.object({ body: z.string().max(4096).default('') }).default({}),
  disabledChannels: z.array(channel).max(TEMPLATE_CHANNELS.length).default([]),
  customTags: z.array(customTag).max(50).default([]),
});

const hasText = (s) => typeof s === 'string' && s.trim() !== '';
const stripHtml = (s) => String(s || '').replace(/<[^>]*>/g, '').trim();

/** Channels that are switched on and actually have something to send. */
const activeChannels = ({ email, whatsapp, disabledChannels }) => {
  const content = {
    email: hasText(email?.subject) || stripHtml(email?.body) !== '',
    whatsapp: hasText(whatsapp?.body),
  };
  return TEMPLATE_CHANNELS.filter((c) => content[c] && !(disabledChannels || []).includes(c));
};

const invalid = (message) => new AppError(message, 400, ERROR_CODES.VALIDATION_ERROR);
const notFound = () => new AppError('Template not found', 404, ERROR_CODES.NOT_FOUND);

const parseInput = (body) => {
  const result = templateSchema.safeParse(body || {});
  if (!result.success) {throw invalid(result.error.issues[0]?.message || 'Invalid template');}
  const dto = result.data;
  dto.email.body = sanitizeEmailHtml(dto.email.body);
  const duplicate = dto.customTags.find((t, i) => dto.customTags.findIndex((o) => o.name === t.name) !== i);
  if (duplicate) {throw invalid(`The custom tag "${duplicate.name}" is used twice`);}
  if (activeChannels(dto).length === 0) {throw invalid('Add a message to at least one channel that is switched on');}
  return dto;
};

const toApi = (row) => {
  const email = { accountKey: '', fromEmail: '', senderName: '', to: '', cc: '', bcc: '', subject: '', body: '', ...row.email };
  const whatsapp = { body: '', ...row.whatsapp };
  const disabledChannels = row.disabled_channels || [];
  return {
    id: String(row._id ?? row.id),
    name: row.name,
    description: row.description || '',
    email,
    whatsapp,
    disabledChannels,
    customTags: row.custom_tags || [],
    archived: Boolean(row.archived),
    channels: activeChannels({ email, whatsapp, disabledChannels }),
    createdBy: row.created_by || null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
};

const toColumns = (dto) => ({
  name: dto.name,
  description: dto.description,
  email: dto.email,
  whatsapp: dto.whatsapp,
  disabled_channels: dto.disabledChannels,
  custom_tags: dto.customTags,
});

const findOrThrow = async (id) => {
  const row = await repo.findEntity(id);
  if (!row) {throw notFound();}
  return row;
};

export const listTemplates = async ({ archived, search } = {}) => {
  const rows = await repo.list({
    archived: archived === true || archived === 'true',
    search: typeof search === 'string' ? search.trim().slice(0, 200) : '',
  });
  return rows.map(toApi);
};

export const getTemplate = async (id) => toApi(await findOrThrow(id));

export const createTemplate = async (body, userId) => {
  const dto = parseInput(body);
  const row = await repo.createEntity({
    ...toColumns(dto),
    archived: false,
    created_by: userId ? String(userId) : null,
    updated_by: userId ? String(userId) : null,
  });
  return toApi(row);
};

export const updateTemplate = async (id, body, userId) => {
  const row = await findOrThrow(id);
  const dto = parseInput(body);
  await repo.updateEntity(row, { ...toColumns(dto), updated_by: userId ? String(userId) : null });
  return toApi(row);
};

/** Soft delete (move to Trash) / restore. */
export const setTemplateArchived = async (id, archived, userId) => {
  const row = await findOrThrow(id);
  await repo.updateEntity(row, { archived: Boolean(archived), updated_by: userId ? String(userId) : null });
  return toApi(row);
};

/** Permanent delete — only from the Trash. */
export const deleteTemplate = async (id) => {
  const row = await findOrThrow(id);
  if (!row.archived) {throw invalid('Move the template to Trash before deleting it for good');}
  await repo.removeEntity(row);
  return { success: true };
};

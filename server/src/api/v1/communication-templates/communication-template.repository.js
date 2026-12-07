import { ObjectId } from '@mikro-orm/mongodb';
import { BaseRepository } from '../../../database/base.repository.js';
import { CommunicationTemplate } from '../../../database/entities/index.js';

const OBJECT_ID = /^[a-f0-9]{24}$/i;
const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export class CommunicationTemplateRepository extends BaseRepository {
  constructor() {
    super(CommunicationTemplate, { idField: 'id' });
  }

  /** Newest first. `archived` filters the soft-deleted set; `search` matches name / description. */
  async list({ archived = false, search = '' } = {}) {
    const where = archived ? { archived: true } : { archived: { $ne: true } };
    if (search) {
      const pattern = new RegExp(escapeRegex(search), 'i');
      where.$or = [{ name: pattern }, { description: pattern }];
    }
    return this.em().find(CommunicationTemplate, where, { orderBy: { updated_at: 'DESC' }, limit: 500 });
  }

  /** Entity (managed) or null for an unknown / malformed id. */
  async findEntity(id) {
    if (!OBJECT_ID.test(String(id || ''))) {return null;}
    return this.em().findOne(CommunicationTemplate, { _id: new ObjectId(String(id)) });
  }

  async createEntity(data) {
    const em = this.em();
    const entity = em.create(CommunicationTemplate, data);
    await em.persist(entity).flush();
    return entity;
  }

  async updateEntity(entity, data) {
    const em = this.em();
    em.assign(entity, data);
    await em.flush();
    return entity;
  }

  async removeEntity(entity) {
    await this.em().remove(entity).flush();
  }
}

export const communicationTemplateRepository = new CommunicationTemplateRepository();

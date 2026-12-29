import request = require('supertest');
import { faker } from '@faker-js/faker';
import { useEnterpriseLicense } from './_utils/enterprise';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { manualJournalTemplateEvents as events } from '@/modules/EE/ManualJournalTemplates/ManualJournalTemplates.events';
import { authHeaders } from './_utils/gl';
import { app } from './init-app-test';

const templatesPath = '/manual-journal-templates';

useEnterpriseLicense();

describe('Manual Journal Templates (e2e)', () => {
  const createdIds: number[] = [];

  const createTemplate = async () => {
    const { body } = await request(app.getHttpServer())
      .post(templatesPath)
      .set(authHeaders())
      .send({
        name: faker.string.uuid(),
        description: 'Journal template bulk deletion fixture',
        enter_amount: false,
        entries: [
          { account_id: 1003, side: 'debit' },
          { account_id: 1004, side: 'credit' },
        ],
      })
      .expect(201);

    createdIds.push(body.id);
    return body.id as number;
  };

  const getTemplate = (id: number) =>
    request(app.getHttpServer())
      .get(`${templatesPath}/${id}`)
      .set(authHeaders());

  const bulkDeleteTemplates = (ids: number[]) =>
    request(app.getHttpServer())
      .post(`${templatesPath}/bulk-delete`)
      .set(authHeaders())
      .send({ ids });

  afterEach(async () => {
    await Promise.all(
      createdIds
        .splice(0)
        .map((id) =>
          request(app.getHttpServer())
            .delete(`${templatesPath}/${id}`)
            .set(authHeaders()),
        ),
    );
  });

  it('lists template summaries and returns the saved entry amounts on detail reads', async () => {
    const id = await createTemplate();
    const { body: template } = await getTemplate(id).expect(200);
    const { name, description, currency_code: currencyCode } = template;
    const entries = [
      { account_id: 1003, side: 'debit', amount: 25 },
      { account_id: 1004, side: 'credit', amount: 25 },
    ];
    const update = (enterAmount: boolean) =>
      request(app.getHttpServer())
        .put(`${templatesPath}/${id}`)
        .set(authHeaders())
        .send({ name, description, enter_amount: enterAmount, entries });

    await update(true).expect(204);
    const { body: templates } = await request(app.getHttpServer())
      .get(templatesPath)
      .set(authHeaders())
      .expect(200);
    expect(templates).toContainEqual({
      id,
      name,
      basis: null,
      currency_code: currencyCode,
      enter_amount: true,
    });
    await getTemplate(id)
      .expect(200)
      .expect(({ body }) => {
        expect(body.entries).toEqual(entries);
      });

    await update(false).expect(204);
    await getTemplate(id)
      .expect(200)
      .expect(({ body }) => {
        expect(body.entries).toEqual([
          { account_id: 1003, side: 'debit' },
          { account_id: 1004, side: 'credit' },
        ]);
      });
  });

  it('deletes only the selected templates and accepts retries', async () => {
    const [first, second, unselected] = await Promise.all([
      createTemplate(),
      createTemplate(),
      createTemplate(),
    ]);
    const ids = [first, second, first];

    await bulkDeleteTemplates(ids).expect(204);
    await bulkDeleteTemplates(ids).expect(204);

    await getTemplate(first).expect(404);
    await getTemplate(second).expect(404);
    await getTemplate(unselected).expect(200);
  });

  it('rejects empty and invalid selections before deleting any template', async () => {
    const id = await createTemplate();

    await bulkDeleteTemplates([]).expect(400);
    await bulkDeleteTemplates([id, 0]).expect(400);
    await bulkDeleteTemplates([id, 1.5]).expect(400);

    await getTemplate(id).expect(200);
  });

  it('publishes each write lifecycle and skips bulk-delete events on a retry', async () => {
    const emit = jest.spyOn(app.get(EventEmitter2), 'emitAsync');
    try {
      const id = await createTemplate();
      const { body: template } = await getTemplate(id).expect(200);
      const name = faker.string.uuid();
      await request(app.getHttpServer())
        .put(`${templatesPath}/${id}`)
        .set(authHeaders())
        .send({
          name,
          description: template.description,
          enter_amount: false,
          entries: template.entries,
        })
        .expect(204);
      await request(app.getHttpServer())
        .delete(`${templatesPath}/${id}`)
        .set(authHeaders())
        .expect(204);

      const bulkId = await createTemplate();
      await bulkDeleteTemplates([bulkId, bulkId]).expect(204);
      await bulkDeleteTemplates([bulkId]).expect(204);

      const eventNames = new Set<string>(Object.values(events));
      const emitted = emit.mock.calls.filter(
        ([event]) => typeof event === 'string' && eventNames.has(event),
      );
      expect(emitted.map(([event]) => event)).toEqual([
        events.onCreating,
        events.onCreated,
        events.onEditing,
        events.onEdited,
        events.onDeleting,
        events.onDeleted,
        events.onCreating,
        events.onCreated,
        events.onBulkDeleting,
        events.onBulkDeleted,
      ]);
      expect(emit).toHaveBeenCalledWith(
        events.onEdited,
        expect.objectContaining({
          templateId: id,
          oldTemplate: expect.objectContaining({ name: template.name }),
          template: expect.objectContaining({ name }),
        }),
      );
      expect(emit).toHaveBeenCalledWith(
        events.onBulkDeleted,
        expect.objectContaining({ templateIds: [bulkId] }),
      );
    } finally {
      emit.mockRestore();
    }
  });

  it('rolls back deletion if a listener rejects the lifecycle event', async () => {
    const id = await createTemplate();
    const emitter = app.get(EventEmitter2);
    const listener = () => {
      throw new Error('Template deletion listener failed');
    };
    emitter.once(events.onDeleted, listener);

    try {
      await request(app.getHttpServer())
        .delete(`${templatesPath}/${id}`)
        .set(authHeaders())
        .expect(500);
      await getTemplate(id).expect(200);
    } finally {
      emitter.off(events.onDeleted, listener);
    }
  });
});

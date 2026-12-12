import { GetAuditLogListTransformer } from './GetAuditLogList.transformer';

describe('Audit log actor', () => {
  const transformer = new GetAuditLogListTransformer();
  const createdAt = '2026-01-01T12:00:00Z';
  transformer.setContext({ i18n: { t: (key: string) => key } });

  it('labels automated activity as system activity', () => {
    const row = transformer.work({
      createdAt,
      userId: null,
      subject: 'PlaidTransactions',
    });
    expect(row.userName).toBe('audit_log.actor.system');
    expect(row.userEmail).toBeNull();
  });

  it('keeps the user who linked the bank and does not relabel deleted users', () => {
    const [linked, deleted] = transformer.work([
      {
        createdAt,
        userId: 1,
        subject: 'PlaidItem',
        tenantUser: { fullName: 'Alex Lee' },
      },
      { createdAt, userId: 2, subject: 'PlaidItem', tenantUser: null },
    ]);
    expect(linked.userName).toBe('Alex Lee');
    expect(deleted.userName).toBeNull();
  });
});

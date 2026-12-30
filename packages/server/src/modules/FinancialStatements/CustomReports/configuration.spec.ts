import { Ability } from '@casl/ability';
import { BadRequestException } from '@nestjs/common';
import { AbilitySubject } from '@/modules/Roles/Roles.types';
import { ReportsAction } from '../types/Report.types';
import { accessibleTypes } from './CustomReports.service';
import { reportActions, validateConfiguration } from './configuration';

describe('custom report settings' /** Check that only supported configurations and report permissions are reusable. */, () => {
  it('limits a viewer to the underlying statement permission' /** Sharing a report must not grant new report permissions. */, () => {
    const ability = new Ability([
      {
        action: ReportsAction.READ_BALANCE_SHEET,
        subject: AbilitySubject.Report,
      },
    ]);
    expect(accessibleTypes(ability)).toEqual(['balance-sheet']);
    expect(accessibleTypes(new Ability([]))).toEqual([]);
    expect(
      accessibleTypes(new Ability([{ action: 'manage', subject: 'all' }])),
    ).toEqual(Object.keys(reportActions));
  });
  it('accepts relative periods, comparisons, dimensions and formatting' /** Cover a representative applied query. */, () => {
    validateConfiguration({
      dateRange: 'last_quarter',
      previousYear: true,
      branchesIds: [1, 2],
      numberFormat: { precision: 3, showInRed: true },
    });
  });
  it.each([
    { fromDate: '2025-02-30' },
    { dateRange: 'not_a_preset' },
    { branchesIds: [0] },
    { numberFormat: { precision: -1 } },
    { numberFormat: { unexpected: true } },
    { createdBy: 9 },
    { previousYear: 'false' },
  ])(
    'rejects invalid settings %j',
    /** Reject malformed settings before they reach a saved URL. */
    (config) => {
      expect(
        /** Validate the supplied settings. */
        () => validateConfiguration(config),
      ).toThrow(BadRequestException);
    },
  );
});

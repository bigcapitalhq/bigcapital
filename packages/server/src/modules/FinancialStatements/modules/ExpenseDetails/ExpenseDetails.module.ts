import { Module } from '@nestjs/common';
import { TenancyModule } from '@/modules/Tenancy/Tenancy.module';
import { FinancialSheetCommonModule } from '../../common/FinancialSheetCommon.module';
import { ExpenseDetailsController } from './ExpenseDetails.controller';
import { ExpenseDetailsService } from './ExpenseDetails.service';
import { ExpenseDetailsRepository } from './ExpenseDetailsRepository';
import { ExpenseDetailsTableInjectable } from './ExpenseDetailsTableInjectable';
import { ExpenseDetailsCsvInjectable } from './ExpenseDetailsCsvInjectable';
import { ExpenseDetailsXlsxInjectable } from './ExpenseDetailsXlsxInjectable';
import { ExpenseDetailsPdfInjectable } from './ExpenseDetailsPdfInjectable';

@Module({
  imports: [TenancyModule, FinancialSheetCommonModule],
  controllers: [ExpenseDetailsController],
  providers: [
    ExpenseDetailsRepository,
    ExpenseDetailsService,
    ExpenseDetailsTableInjectable,
    ExpenseDetailsCsvInjectable,
    ExpenseDetailsXlsxInjectable,
    ExpenseDetailsPdfInjectable,
  ],
})
export class ExpenseDetailsModule {}

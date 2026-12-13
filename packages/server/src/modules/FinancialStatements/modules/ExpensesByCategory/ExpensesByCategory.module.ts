import { Module } from '@nestjs/common';
import { TenancyModule } from '@/modules/Tenancy/Tenancy.module';
import { FinancialSheetCommonModule } from '../../common/FinancialSheetCommon.module';
import { ExpensesByCategoryController } from './ExpensesByCategory.controller';
import { ExpensesByCategoryService } from './ExpensesByCategory.service';
import { ExpensesByCategoryExportInjectable } from './ExpensesByCategoryExportInjectable';
import { ExpensesByCategoryRepository } from './ExpensesByCategoryRepository';
import { ExpensesByCategoryTableInjectable } from './ExpensesByCategoryTableInjectable';

@Module({
  imports: [TenancyModule, FinancialSheetCommonModule],
  controllers: [ExpensesByCategoryController],
  providers: [
    ExpensesByCategoryRepository,
    ExpensesByCategoryService,
    ExpensesByCategoryTableInjectable,
    ExpensesByCategoryExportInjectable,
  ],
})
export class ExpensesByCategoryModule {}

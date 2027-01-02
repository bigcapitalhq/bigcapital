import { Module } from '@nestjs/common';
import { RegisterTenancyModel } from '@/modules/Tenancy/TenancyModels/Tenancy.module';
import { CustomReport } from './CustomReport.model';
import { CustomReportsController } from './CustomReports.controller';
import { CustomReportsService } from './CustomReports.service';

@Module({
  imports: [RegisterTenancyModel(CustomReport)],
  controllers: [CustomReportsController],
  providers: [CustomReportsService],
})
export class CustomReportsModule {}

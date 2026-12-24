import { Module } from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { ReportExportInterceptor } from './ReportExport.interceptor';
import { PurchasesByItemsModule } from './modules/PurchasesByItems/PurchasesByItems.module';
import { ExpenseDetailsModule } from './modules/ExpenseDetails/ExpenseDetails.module';
import { CustomerBalanceSummaryModule } from './modules/CustomerBalanceSummary/CustomerBalanceSummary.module';
import { SalesByItemsModule } from './modules/SalesByItems/SalesByItems.module';
import { GeneralLedgerModule } from './modules/GeneralLedger/GeneralLedger.module';
import { TrialBalanceSheetModule } from './modules/TrialBalanceSheet/TrialBalanceSheet.module';
import { TransactionsByVendorModule } from './modules/TransactionsByVendor/TransactionsByVendor.module';
import { TransactionsByCustomerModule } from './modules/TransactionsByCustomer/TransactionsByCustomer.module';
import { TransactionsByReferenceModule } from './modules/TransactionsByReference/TransactionByReference.module';
import { ARAgingSummaryModule } from './modules/ARAgingSummary/ARAgingSummary.module';
import { APAgingSummaryModule } from './modules/APAgingSummary/APAgingSummary.module';
import { InventoryItemDetailsModule } from './modules/InventoryItemDetails/InventoryItemDetails.module';
import { InventoryValuationSheetModule } from './modules/InventoryValuationSheet/InventoryValuationSheet.module';
import { InventorySummaryModule } from './modules/InventorySummary/InventorySummary.module';
import { SalesTaxLiabilityModule } from './modules/SalesTaxLiabilitySummary/SalesTaxLiability.module';
import { JournalSheetModule } from './modules/JournalSheet/JournalSheet.module';
import { ProfitLossSheetModule } from './modules/ProfitLossSheet/ProfitLossSheet.module';
import { CashflowStatementModule } from './modules/CashFlowStatement/CashflowStatement.module';
import { VendorBalanceSummaryModule } from './modules/VendorBalanceSummary/VendorBalanceSummary.module';
import { BalanceSheetModule } from './modules/BalanceSheet/BalanceSheet.module';
import { ReconciliationStatusModule } from './modules/ReconciliationStatus/ReconciliationStatus.module';

@Module({
  providers: [{ provide: APP_INTERCEPTOR, useClass: ReportExportInterceptor }],
  imports: [
    BalanceSheetModule,
    PurchasesByItemsModule,
    ExpenseDetailsModule,
    CustomerBalanceSummaryModule,
    VendorBalanceSummaryModule,
    SalesByItemsModule,
    GeneralLedgerModule,
    ReconciliationStatusModule,
    TrialBalanceSheetModule,
    TransactionsByVendorModule,
    TransactionsByCustomerModule,
    TransactionsByReferenceModule,
    ARAgingSummaryModule,
    APAgingSummaryModule,
    InventoryItemDetailsModule,
    InventoryValuationSheetModule,
    InventorySummaryModule,
    SalesTaxLiabilityModule,
    JournalSheetModule,
    ProfitLossSheetModule,
    CashflowStatementModule,
  ],
})
export class FinancialStatementsModule {}

import { Module } from '@nestjs/common';
import { SaleInvoiceEventsTracker } from './events/SaleInvoicesEventsTracker';
import { SaleEstimateEventsTracker } from './events/SaleEstimateEventsTracker';
import { PaymentMadeEventsTracker } from './events/PaymentMadeEventsTracker';
import { PaymentReceivedEventsTracker } from './events/PaymentReceivedEventsTracker';
import { BillEventsTracker } from './events/BillEventsTracker';
import { AccountEventsTracker } from './events/AccountEventsTracker';
import { ExpenseEventsTracker } from './events/ExpenseEventsTracker';
import { AuthenticationEventsTracker } from './events/AuthenticationEventsTracker';
import { OrganizationEventsTracker } from './events/OrganizationEventsTracker';
import { ItemEventsTracker } from './events/ItemEventsTracker';
import { BankTransactionEventsTracker } from './events/BankTransactionEventsTracker';
import { CustomerEventsTracker } from './events/CustomerEventsTracker';
import { VendorEventsTracker } from './events/VendorEventsTracker';
import { ManualJournalEventsTracker } from './events/ManualJournalEventsTracker';
import { BankRuleEventsTracker } from './events/BankRuleEventsTracker';
import { PdfTemplateEventsTracker } from './events/PdfTemplateEventsTracker';
import { PaymentMethodEventsTracker } from './events/PaymentMethodEventsTracker';
import { PaymentLinkEventsTracker } from './events/PaymentLinkEventsTracker';
import { StripeIntegrationEventsTracker } from './events/StripeIntegrationEventsTracker';
import { PostHogModule } from './postHog.module';
import { ReportsEventsTracker } from './events/ReportsEventsTracker';
import { SubscriptionEventsTracker } from './events/SubscriptionEventsTracker';
import { TransactionsLockingEventsTracker } from './events/TransactionsLockingEventsTracker';
import { ImportEventsTracker } from './events/ImportEventsTracker';
import { WorkflowEventsTracker } from './events/WorkflowEventsTracker';
import { BankingEventsTracker } from './events/BankingEventsTracker';
import { FeatureAdoptionEventsTracker } from './events/FeatureAdoptionEventsTracker';
import { InteractionController } from './Interaction.controller';

@Module({
  imports: [PostHogModule],
  controllers: [InteractionController],
  providers: [
    SaleInvoiceEventsTracker,
    SaleEstimateEventsTracker,
    PaymentMadeEventsTracker,
    PaymentReceivedEventsTracker,
    BillEventsTracker,
    AccountEventsTracker,
    ExpenseEventsTracker,
    AuthenticationEventsTracker,
    OrganizationEventsTracker,
    ItemEventsTracker,
    BankTransactionEventsTracker,
    CustomerEventsTracker,
    VendorEventsTracker,
    ManualJournalEventsTracker,
    BankRuleEventsTracker,
    PdfTemplateEventsTracker,
    PaymentMethodEventsTracker,
    PaymentLinkEventsTracker,
    StripeIntegrationEventsTracker,
    ReportsEventsTracker,
    SubscriptionEventsTracker,
    TransactionsLockingEventsTracker,
    ImportEventsTracker,
    FeatureAdoptionEventsTracker,
    BankingEventsTracker,
    WorkflowEventsTracker,
  ],
})
export class EventTrackerModule {}

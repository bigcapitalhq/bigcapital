import { DiscountType } from '@/common/types/Discount';
import { SaleInvoice } from './SaleInvoice';

const buildInvoice = (attrs: Partial<SaleInvoice> = {}): SaleInvoice => {
  return Object.assign(new SaleInvoice(), {
    balance: 1000,
    discount: 0,
    discountType: DiscountType.Amount,
    adjustment: 0,
    isInclusiveTax: false,
    taxAmountWithheld: 0,
    paymentAmount: 0,
    writtenoffAmount: 0,
    creditedAmount: 0,
    exchangeRate: 1,
    ...attrs,
  });
};

describe('SaleInvoice amounts', () => {
  describe('total', () => {
    it('equals the lines subtotal when there is no discount, adjustment or tax', () => {
      expect(buildInvoice().total).toBe(1000);
    });

    it('subtracts an amount discount', () => {
      const invoice = buildInvoice({
        discount: 150,
        discountType: DiscountType.Amount,
      });
      expect(invoice.discountAmount).toBe(150);
      expect(invoice.discountPercentage).toBeNull();
      expect(invoice.total).toBe(850);
    });

    it('subtracts a percentage discount of the subtotal', () => {
      const invoice = buildInvoice({
        discount: 10,
        discountType: DiscountType.Percentage,
      });
      expect(invoice.discountAmount).toBe(100);
      expect(invoice.discountPercentage).toBe(10);
      expect(invoice.total).toBe(900);
    });

    it('adds a positive adjustment and subtracts a negative one', () => {
      expect(buildInvoice({ adjustment: 25 }).total).toBe(1025);
      expect(buildInvoice({ adjustment: -25 }).total).toBe(975);
    });

    it('treats a missing adjustment as zero', () => {
      expect(buildInvoice({ adjustment: null }).total).toBe(1000);
    });

    it('adds the tax on top when the tax is exclusive', () => {
      const invoice = buildInvoice({
        isInclusiveTax: false,
        taxAmountWithheld: 150,
      });
      expect(invoice.subtotalExludingTax).toBe(1000);
      expect(invoice.total).toBe(1150);
    });

    it('does not add the tax again when the tax is inclusive', () => {
      const invoice = buildInvoice({
        isInclusiveTax: true,
        taxAmountWithheld: 150,
      });
      expect(invoice.subtotalExludingTax).toBe(850);
      expect(invoice.total).toBe(1000);
    });

    it('combines the discount, adjustment and exclusive tax', () => {
      const invoice = buildInvoice({
        discount: 10,
        discountType: DiscountType.Percentage,
        adjustment: 5,
        taxAmountWithheld: 90,
      });
      // 1000 - 100 + 5 + 90
      expect(invoice.total).toBe(995);
    });
  });

  describe('local currency amounts', () => {
    it('converts the total, subtotal and discount by the exchange rate', () => {
      const invoice = buildInvoice({
        discount: 100,
        discountType: DiscountType.Amount,
        taxAmountWithheld: 50,
        exchangeRate: 1.5,
      });
      expect(invoice.subtotalLocal).toBe(1500);
      expect(invoice.discountAmountLocal).toBe(150);
      expect(invoice.taxAmountWithheldLocal).toBe(75);
      expect(invoice.totalLocal).toBe(1425);
    });

    it('returns null local discount and adjustment when there are none', () => {
      const invoice = buildInvoice({ exchangeRate: 2 });
      expect(invoice.discountAmountLocal).toBeNull();
      expect(invoice.adjustmentLocal).toBeNull();
    });
  });

  describe('due amount and payment status', () => {
    it('is fully due and unpaid when nothing has been settled', () => {
      const invoice = buildInvoice({ taxAmountWithheld: 100 });
      expect(invoice.dueAmount).toBe(1100);
      expect(invoice.isPartiallyPaid).toBe(false);
      expect(invoice.isFullyPaid).toBe(false);
      expect(invoice.isPaid).toBe(false);
    });

    it('keeps the exclusive tax due after the subtotal is paid', () => {
      const invoice = buildInvoice({
        taxAmountWithheld: 100,
        paymentAmount: 1000,
      });
      expect(invoice.dueAmount).toBe(100);
      expect(invoice.isPartiallyPaid).toBe(true);
      expect(invoice.isFullyPaid).toBe(false);
    });

    it('subtracts payments, write-offs and applied credits', () => {
      const invoice = buildInvoice({
        paymentAmount: 400,
        writtenoffAmount: 100,
        creditedAmount: 250,
      });
      expect(invoice.balanceAmount).toBe(750);
      expect(invoice.dueAmount).toBe(250);
      expect(invoice.isPartiallyPaid).toBe(true);
      expect(invoice.isPaid).toBe(true);
    });

    it('is fully paid once a discounted total is settled', () => {
      const invoice = buildInvoice({
        discount: 10,
        discountType: DiscountType.Percentage,
        paymentAmount: 900,
      });
      expect(invoice.dueAmount).toBe(0);
      expect(invoice.isFullyPaid).toBe(true);
      expect(invoice.isPartiallyPaid).toBe(false);
      expect(invoice.isPaid).toBe(true);
    });

    it('never reports a negative due amount', () => {
      const invoice = buildInvoice({ paymentAmount: 1200 });
      expect(invoice.dueAmount).toBe(0);
      expect(invoice.isFullyPaid).toBe(true);
    });

    it('converts the due amount by the exchange rate', () => {
      const invoice = buildInvoice({ paymentAmount: 600, exchangeRate: 3 });
      expect(invoice.dueAmountLocal).toBe(1200);
    });
  });
});

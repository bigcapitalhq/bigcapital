import { Injectable } from '@nestjs/common';
import * as R from 'ramda';
import { omit } from 'lodash';
import { resolvePaymentAmount } from '@/utils/payment-allocation-amount';
import { ERRORS } from '../constants';
import { formatDateFields } from '@/utils/format-date-fields';
import { assocItemEntriesDefaultIndex } from '@/utils/associate-item-entries-index';
import { BranchTransactionDTOTransformer } from '@/modules/Branches/integrations/BranchTransactionDTOTransform';
import { Vendor } from '@/modules/Vendors/models/Vendor';
import { BillPayment } from '../models/BillPayment';
import {
  CreateBillPaymentDto,
  EditBillPaymentDto,
} from '../dtos/BillPayment.dto';

@Injectable()
export class CommandBillPaymentDTOTransformer {
  constructor(
    private readonly branchDTOTransform: BranchTransactionDTOTransformer,
  ) {}

  /**
   * Transforms create/edit DTO to model.
   * @param {number} tenantId
   * @param {IBillPaymentDTO} billPaymentDTO - Bill payment.
   * @param {IBillPayment} oldBillPayment - Old bill payment.
   * @return {Promise<IBillPayment>}
   */
  public async transformDTOToModel(
    billPaymentDTO: CreateBillPaymentDto | EditBillPaymentDto,
    vendor: Vendor,
    _oldBillPayment?: BillPayment,
  ): Promise<BillPayment> {
    const amount = resolvePaymentAmount(
      billPaymentDTO.entries,
      billPaymentDTO.amount,
      ERRORS.INVALID_BILL_PAYMENT_AMOUNT,
    );

    // Associate the default index to each item entry.
    const entries = R.compose(
      // Associate the default index to payment entries.
      assocItemEntriesDefaultIndex,
    )(billPaymentDTO.entries);

    const initialDTO = {
      ...formatDateFields(omit(billPaymentDTO, ['attachments']), [
        'paymentDate',
      ]),
      amount,
      currencyCode: vendor.currencyCode,
      exchangeRate: billPaymentDTO.exchangeRate || 1,
      entries,
    };
    return R.compose(this.branchDTOTransform.transformDTO<BillPayment>)(
      initialDTO,
    );
  }
}

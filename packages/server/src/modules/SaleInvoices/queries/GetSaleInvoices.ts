import * as R from 'ramda';
import { Inject, Injectable } from '@nestjs/common';
import { SaleInvoiceTransformer } from './SaleInvoice.transformer';
import { attachInvoiceSalesChannels } from './attachInvoiceSalesChannels';
import { TransformerInjectable } from '@/modules/Transformer/TransformerInjectable.service';
import { DynamicListService } from '@/modules/DynamicListing/DynamicList.service';
import { IFilterMeta, IPaginationMeta } from '@/interfaces/Model';
import { SaleInvoice } from '../models/SaleInvoice';
import { GetSaleInvoicesQueryDto } from '../dtos/GetSaleInvoicesQuery.dto';
import { SalesChannelRecord } from '@/modules/SalesChannels/models/SalesChannelRecord';
import { TenantModelProxy } from '@/modules/System/models/TenantBaseModel';

@Injectable()
export class GetSaleInvoicesService {
  /**
   * Loads invoice pages and their posting channels for the active tenant.
   */
  constructor(
    private readonly dynamicListService: DynamicListService,
    private readonly transformer: TransformerInjectable,

    @Inject(SaleInvoice.name)
    private readonly saleInvoiceModel: TenantModelProxy<typeof SaleInvoice>,

    @Inject(SalesChannelRecord.name)
    private readonly salesChannelRecordModel: TenantModelProxy<
      typeof SalesChannelRecord
    >,
  ) {}

  /**
   * Retrieve sales invoices filterable and paginated list.
   * @param {GetSaleInvoicesQueryDto} filterDTO -
   * @returns {Promise<{ data: SaleInvoice[]; pagination: IPaginationMeta; filterMeta: IFilterMeta; }>}
   */
  public async getSaleInvoices(filterDTO: GetSaleInvoicesQueryDto): Promise<{
    data: SaleInvoice[];
    pagination: IPaginationMeta;
    filterMeta: IFilterMeta;
  }> {
    const _filterDto = {
      sortOrder: 'desc',
      columnSortBy: 'created_at',
      page: 1,
      pageSize: 12,
      ...filterDTO,
    };
    // Parses stringified filter roles.
    const filter = this.parseListFilterDTO(_filterDto);

    // Dynamic list service.
    const dynamicFilter = await this.dynamicListService.dynamicList(
      SaleInvoice,
      filter,
    );
    const { results, pagination } = await this.saleInvoiceModel()
      .query()
      .onBuild((builder) => {
        builder.withGraphFetched('entries.item');
        builder.withGraphFetched('customer');

        dynamicFilter.buildQuery()(builder);
        _filterDto?.filterQuery?.(builder as any);
      })
      .pagination(filter.page - 1, filter.pageSize);

    // Retrieves the transformed sale invoices.
    const data = await this.transformer.transform(
      results,
      new SaleInvoiceTransformer(),
    );
    await attachInvoiceSalesChannels(this.salesChannelRecordModel, data);

    return {
      data,
      pagination,
      filterMeta: dynamicFilter.getResponseMeta(),
    };
  }

  /**
   * Parses the sale invoice list filter DTO.
   * @param filterDTO
   * @returns
   */
  private parseListFilterDTO(filterDTO) {
    return R.compose(this.dynamicListService.parseStringifiedFilter)(filterDTO);
  }
}

import { Inject, Injectable } from '@nestjs/common';
import { IAccountsStructureType } from './Accounts.types';
import { DynamicListService } from '../DynamicListing/DynamicList.service';
import { AccountTransformer } from './Account.transformer';
import { TransformerInjectable } from '../Transformer/TransformerInjectable.service';
import { Account } from './models/Account.model';
import { AccountRepository } from './repositories/Account.repository';
import { IFilterMeta } from '@/interfaces/Model';
import { TenantModelProxy } from '../System/models/TenantBaseModel';
import { GetAccountsQueryDto } from './dtos/GetAccountsQuery.dto';

@Injectable()
export class GetAccountsService {
  /**
   * Connects the tenant's account queries and hierarchy to the list transformer.
   */
  constructor(
    private readonly dynamicListService: DynamicListService,
    private readonly transformerService: TransformerInjectable,
    private readonly accountRepository: AccountRepository,

    @Inject(Account.name)
    private readonly accountModel: TenantModelProxy<typeof Account>,
  ) {}

  /**
   * Applies the chart filters to select matches, then restores their parent
   * paths before formatting the results as a tree or a flat list.
   */
  public async getAccountsList(
    filterDto: Partial<GetAccountsQueryDto>,
  ): Promise<{ accounts: Account[]; filterMeta: IFilterMeta }> {
    const parsedFilterDto = {
      sortOrder: 'desc',
      columnSortBy: 'created_at',
      onlyInactive: false,
      structure: IAccountsStructureType.Tree,
      ...filterDto,
    };
    const filter = this.parseListFilterDTO(parsedFilterDto);
    const dynamicList = await this.dynamicListService.dynamicList(
      this.accountModel(),
      filter,
    );
    const matches = await this.accountModel()
      .query()
      .onBuild((builder) => {
        dynamicList.buildQuery()(builder);
        builder.modify('inactiveMode', filter.onlyInactive);
      });
    const accountsGraph = await this.accountRepository.getDependencyGraph();
    // Inactive mode is applied by the account model outside the dynamic filters.
    const accounts =
      dynamicList.isFilterActive() || filter.onlyInactive
        ? this.includeAncestors(matches, accountsGraph)
        : matches;

    const transformedAccounts = await this.transformerService.transform(
      accounts,
      new AccountTransformer(),
      { accountsGraph, structure: parsedFilterDto.structure },
    );
    return {
      accounts: transformedAccounts,
      filterMeta: dynamicList.getResponseMeta(),
    };
  }

  /**
   * Adds each match's parents up to the root using the tenant's existing
   * account graph. Shared parents appear once and siblings must match separately.
   */
  private includeAncestors(
    matches: Account[],
    accountsGraph: ReturnType<typeof Account.toDependencyGraph>,
  ) {
    const matchIds = matches.map(({ id }) => id);
    const ancestorIds = matchIds.flatMap((id) =>
      accountsGraph.dependantsOf(id),
    );
    const ids = new Set([...matchIds, ...ancestorIds]);
    return Array.from(ids, (id) => accountsGraph.getNodeData(id));
  }

  /**
   * Decodes the chart's serialized conditions while preserving filter roles
   * already supplied as an array by API callers.
   */
  private parseListFilterDTO(filterDTO) {
    return filterDTO.stringifiedFilterRoles
      ? this.dynamicListService.parseStringifiedFilter(filterDTO)
      : filterDTO;
  }
}

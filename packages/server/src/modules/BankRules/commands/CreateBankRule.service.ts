import { ModelObject } from 'objection';
import { Knex } from 'knex';
import { Inject, Injectable } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import {
  IBankRuleEventCreatedPayload,
  IBankRuleEventCreatingPayload,
} from '../types';
import { UnitOfWork } from '../../Tenancy/TenancyDB/UnitOfWork.service';
import { events } from '@/common/events/events';
import { BankRule } from '../models/BankRule';
import { CreateBankRuleDto } from '../dtos/BankRule.dto';
import { TenantModelProxy } from '@/modules/System/models/TenantBaseModel';

@Injectable()
export class CreateBankRuleService {
  constructor(
    private readonly uow: UnitOfWork,
    private readonly eventPublisher: EventEmitter2,

    @Inject(BankRule.name)
    private readonly bankRuleModel: TenantModelProxy<typeof BankRule>,
  ) {}

  /**
   * Transforms the DTO to model.
   * @param {ICreateBankRuleDTO} createDTO
   */
  private transformDTO(createDTO: CreateBankRuleDto): ModelObject<BankRule> {
    return {
      ...createDTO,
    } as ModelObject<BankRule>;
  }

  /**
   * Creates a new bank rule.
   * @param {ICreateBankRuleDTO} createRuleDTO
   * @returns {Promise<BankRule>}
   */
  public async createBankRule(
    createRuleDTO: CreateBankRuleDto,
  ): Promise<BankRule> {
    const transformDTO = this.transformDTO(createRuleDTO);

    return this.uow.withTransaction(async (trx: Knex.Transaction) => {
      // Triggers `onBankRuleCreating` event.
      await this.eventPublisher.emitAsync(events.bankRules.onCreating, {
        createRuleDTO,
        trx,
      } as IBankRuleEventCreatingPayload);

      const bankRules = this.bankRuleModel();
      const lastRule =
        transformDTO.order == null
          ? await bankRules
              .query(trx)
              .select('order')
              .orderBy('order', 'desc')
              .first()
              .forUpdate()
          : undefined;
      const bankRule = await bankRules.query(trx).upsertGraphAndFetch({
        ...transformDTO,
        order: transformDTO.order ?? (lastRule?.order ?? -1) + 1,
      });
      // Triggers `onBankRuleCreated` event.
      await this.eventPublisher.emitAsync(events.bankRules.onCreated, {
        createRuleDTO,
        bankRule,
        trx,
      } as IBankRuleEventCreatedPayload);

      return bankRule;
    });
  }
}

import { Knex } from 'knex';
import type { PaginatedResponseDto } from '@/common/dtos/PaginatedResults.dto';
import type { GetAccountTransactionResponseDto } from './dtos/GetAccountTransactionResponse.dto';
import { Account } from './models/Account.model';
// import { IDynamicListFilterDTO } from '@/interfaces/DynamicFilter';

export enum AccountNormal {
  DEBIT = 'debit',
  CREDIT = 'credit',
}

export interface IAccountsTransactionsFilter {
  accountId?: number;
  page?: number;
  pageSize?: number;
}

export type AccountTransactionsResponse =
  PaginatedResponseDto<GetAccountTransactionResponseDto>;

export enum IAccountsStructureType {
  Tree = 'tree',
  Flat = 'flat',
}

// export interface IAccountsFilter extends IDynamicListFilterDTO {
// }
export interface IAccountsFilter {
  onlyInactive: boolean;
  structure?: IAccountsStructureType;
}
export interface IAccountType {
  label: string;
  key: string;
  normal: string;
  rootType: string;
  childType: string;
  balanceSheet: boolean;
  incomeSheet: boolean;
}

export interface IAccountsTypesService {
  getAccountsTypes(): Promise<IAccountType>;
}

export interface IAccountEventCreatingPayload {
  accountDTO: any;
  trx: Knex.Transaction;
}

export interface IAccountEventCreatedPayload {
  account: Account;
  accountId: number;
  trx: Knex.Transaction;
}

export interface IAccountEventEditedPayload {
  account: Account;
  oldAccount: Account;
  trx: Knex.Transaction;
}

export interface IAccountEventDeletedPayload {
  accountId: number;
  oldAccount: Account;
  trx: Knex.Transaction;
}

export interface IAccountEventDeletePayload {
  trx: Knex.Transaction;
  oldAccount: Account;
}

export interface IAccountEventActivatedPayload {
  accountId: number;
  activate: boolean;
  account: Account;
  trx: Knex.Transaction;
}

export enum AccountAction {
  CREATE = 'Create',
  EDIT = 'Edit',
  DELETE = 'Delete',
  VIEW = 'View',
  TransactionsLocking = 'TransactionsLocking',
}

export enum TaxRateAction {
  CREATE = 'Create',
  EDIT = 'Edit',
  DELETE = 'Delete',
  VIEW = 'View',
}

export interface CreateAccountParams {
  ignoreUniqueName: boolean;
  ignoreAccountCode?: boolean;
}

export type IGetAccountTransactionPOJO = object;

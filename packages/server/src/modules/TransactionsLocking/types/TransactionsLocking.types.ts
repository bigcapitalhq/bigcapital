export interface ITransactionsLockingAllDTO {
  lockToDate: Date;
  reason: string;
}
export type ITransactionsLockingCashflowDTO = object;
export type ITransactionsLockingSalesDTO = object;
export type ITransactionsLockingPurchasesDTO = object;

export enum TransactionsLockingGroup {
  All = 'all',
  Sales = 'sales',
  Purchases = 'purchases',
  Financial = 'financial',
}

export enum TransactionsLockingType {
  Partial = 'partial',
  All = 'all',
}

export interface ITransactionsLocked {
  module: TransactionsLockingGroup;
  transactionLockingDTO: ITransactionsLockingAllDTO;
}

export interface ITransactionsLockingCanceled {
  module: TransactionsLockingGroup;
  cancelLockingDTO: ICancelTransactionsLockingDTO;
}

export interface ITransactionsLockingPartialUnlocked {
  module: TransactionsLockingGroup;
  partialTransactionLockingDTO: ITransactionLockingPartiallyDTO;
}

export interface ITransactionsLockingPartialUnlockCanceled {
  module: TransactionsLockingGroup;
}

export type TransactionsLockingChange =
  | ITransactionsLocked
  | ITransactionsLockingCanceled
  | ITransactionsLockingPartialUnlocked
  | ITransactionsLockingPartialUnlockCanceled;

export interface ITransactionLockingPartiallyDTO {
  unlockFromDate: Date;
  unlockToDate: Date;
  reason: string;
}
export interface ICancelTransactionsLockingDTO {
  reason: string;
}
export interface ITransactionMeta {
  isEnabled: boolean;
  isPartialUnlock: boolean;
  lockToDate: Date;
  unlockFromDate: string;
  unlockToDate: string;
  lockReason: string;
  unlockReason: string;
  partialUnlockReason: string;
}

export interface ITransactionLockingMetaPOJO {
  module: string;
  formattedModule: string;
  description: string;

  formattedLockToDate: Date;
  formattedUnlockFromDate: string;
  formattedunlockToDate: string;
}
export interface ITransactionsLockingListPOJO {
  lockingType: string;
  all: ITransactionLockingMetaPOJO;
  modules: ITransactionLockingMetaPOJO[];
}

export interface ITransactionsLockingSchema {
  module: TransactionsLockingGroup;
  formattedModule: string;
  description: string;
}

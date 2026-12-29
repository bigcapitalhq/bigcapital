import { Knex } from 'knex';
import { Ability, RawRuleOf, ForcedSubject } from '@casl/ability';
import { CreateRoleDto, EditRoleDto } from './dtos/Role.dto';
import { Role } from './models/Role.model';

export const actions = [
  'manage',
  'create',
  'read',
  'update',
  'delete',
] as const;
export const subjects = ['Article', 'all'] as const;

export type Abilities = [
  (typeof actions)[number],
  (
    | (typeof subjects)[number]
    | ForcedSubject<Exclude<(typeof subjects)[number], 'all'>>
  ),
];

export type AppAbility = Ability<Abilities>;

export const createAbility = (rules: RawRuleOf<AppAbility>[]) =>
  new Ability<Abilities>(rules);

export enum RoleAction {
  View = 'View',
  Create = 'Create',
  Edit = 'Edit',
  Delete = 'Delete',
}

export enum RecurringJournalAction {
  View = 'View',
  Create = 'Create',
  Edit = 'Edit',
  Delete = 'Delete',
}

export interface ISubjectAbilitySchema {
  key: string;
  label: string;
  default?: boolean;
  /**
   * Feature flag that has to be enabled for the ability to be exposed.
   */
  feature?: string;
}

export interface ISubjectAbilitiesSchema {
  subject: string;
  subjectLabel: string;
  description?: string;
  abilities?: ISubjectAbilitySchema[];
  extraAbilities?: ISubjectAbilitySchema[];
  /**
   * Feature flag that has to be enabled for the subject to be exposed.
   */
  feature?: string;
}

export enum AbilitySubject {
  Item = 'Item',
  InventoryAdjustment = 'InventoryAdjustment',
  Report = 'Report',
  Account = 'Account',
  SaleInvoice = 'SaleInvoice',
  RecurringInvoice = 'RecurringInvoice',
  RecurringJournal = 'RecurringJournal',
  SaleEstimate = 'SaleEstimate',
  SaleReceipt = 'SaleReceipt',
  PaymentReceive = 'PaymentReceive',
  Bill = 'Bill',
  PaymentMade = 'PaymentMade',
  Expense = 'Expense',
  Customer = 'Customer',
  Vendor = 'Vendor',
  Cashflow = 'Cashflow',
  BankRule = 'BankRule',
  ManualJournal = 'ManualJournal',
  Preferences = 'Preferences',
  CreditNote = 'CreditNote',
  VendorCredit = 'VendorCredit',
  Project = 'Project',
  TaxRate = 'TaxRate',
  Webhook = 'Webhook',
  AuditLog = 'AuditLog',
  Role = 'Role',
  Warehouse = 'Warehouse',
  Branch = 'Branch',
  Attachment = 'Attachment',
  Budget = 'Budget',
}

export interface IRoleCreatedPayload {
  createRoleDTO: CreateRoleDto;
  role: Role;
  trx: Knex.Transaction;
}

export interface IRoleEditedPayload {
  editRoleDTO: EditRoleDto;
  oldRole: Role;
  role: Role;
  trx: Knex.Transaction;
}

export interface IRoleDeletedPayload {
  oldRole: Role;
  roleId: number;
  trx: Knex.Transaction;
}

import { ALL_PERMISSIONS, PERMISSIONS, type Permission } from './permissions.js';

/** The owner role always holds every permission, including ones added later. */
export const OWNER_ROLE_KEY = 'owner';

export interface SystemRole {
  key: string;
  name: string;
  permissions: readonly Permission[];
  /** Holders are asked to set up two-factor sign-in at sign-in (they may skip it). */
  requiresMfa: boolean;
  /**
   * The discount limit a new installation starts with, if the role may give
   * discounts. The owner can change it later; the seed never overwrites it.
   */
  discountLimit?: { percent: string | null; amount: string | null };
}

/**
 * Roles every installation starts with. The seed creates them and keeps their
 * permissions in step with this list; the owner can add custom roles besides.
 * Each milestone extends these as it introduces new permissions.
 */
export const SYSTEM_ROLES: readonly SystemRole[] = [
  { key: OWNER_ROLE_KEY, name: 'Owner', permissions: ALL_PERMISSIONS, requiresMfa: true },
  {
    key: 'ho_manager',
    name: 'Head Office Manager',
    requiresMfa: true,
    discountLimit: { percent: null, amount: null },
    permissions: [
      PERMISSIONS.USER_VIEW,
      PERMISSIONS.AUDIT_VIEW,
      PERMISSIONS.SYSTEM_VIEW,
      PERMISSIONS.CATALOG_VIEW,
      PERMISSIONS.CATALOG_MANAGE,
      PERMISSIONS.PRICE_UPDATE,
      PERMISSIONS.COST_VIEW,
      PERMISSIONS.STOCK_VIEW,
      PERMISSIONS.STOCK_ADJUST,
      PERMISSIONS.STOCK_APPROVE,
      PERMISSIONS.STOCK_OPENING,
      PERMISSIONS.PURCHASE_VIEW,
      PERMISSIONS.PURCHASE_ORDER,
      PERMISSIONS.PURCHASE_RECEIVE,
      PERMISSIONS.PURCHASE_VOID,
      PERMISSIONS.SUPPLIER_PAY,
      PERMISSIONS.PRODUCTION_RECEIVE,
      PERMISSIONS.TRANSFER_VIEW,
      PERMISSIONS.TRANSFER_REQUEST,
      PERMISSIONS.TRANSFER_SEND,
      PERMISSIONS.TRANSFER_RECEIVE,
      PERMISSIONS.TRANSFER_APPROVE,
      PERMISSIONS.PROMOTION_MANAGE,
      PERMISSIONS.SMS_MANAGE,
      PERMISSIONS.SALE_CREATE,
      PERMISSIONS.SALE_VIEW,
      PERMISSIONS.DISCOUNT_GIVE,
      PERMISSIONS.CUSTOMER_VIEW,
      PERMISSIONS.CUSTOMER_MANAGE,
      PERMISSIONS.CREDIT_GIVE,
      PERMISSIONS.CUSTOMER_COLLECT,
      PERMISSIONS.SALE_RETURN,
      PERMISSIONS.SALE_RETURN_LATE,
      PERMISSIONS.SALE_VOID,
      PERMISSIONS.CUSTOMER_PAYMENT_VOID,
      PERMISSIONS.CUSTOMER_MERGE,
      PERMISSIONS.SALE_PRICE_OVERRIDE,
      PERMISSIONS.CREDIT_LIMIT,
      PERMISSIONS.CREDIT_OVER_LIMIT,
    ],
  },
  {
    key: 'store_manager',
    name: 'Store Manager',
    requiresMfa: true,
    discountLimit: { percent: '15', amount: '2000' },
    permissions: [
      PERMISSIONS.USER_VIEW,
      PERMISSIONS.CATALOG_VIEW,
      PERMISSIONS.STOCK_VIEW,
      PERMISSIONS.STOCK_ADJUST,
      PERMISSIONS.STOCK_APPROVE,
      PERMISSIONS.PURCHASE_VIEW,
      PERMISSIONS.PURCHASE_RECEIVE,
      PERMISSIONS.TRANSFER_VIEW,
      PERMISSIONS.TRANSFER_REQUEST,
      PERMISSIONS.TRANSFER_SEND,
      PERMISSIONS.TRANSFER_RECEIVE,
      PERMISSIONS.SALE_CREATE,
      PERMISSIONS.SALE_VIEW,
      PERMISSIONS.DISCOUNT_GIVE,
      PERMISSIONS.CUSTOMER_VIEW,
      PERMISSIONS.CUSTOMER_MANAGE,
      PERMISSIONS.CREDIT_GIVE,
      PERMISSIONS.CUSTOMER_COLLECT,
      PERMISSIONS.SALE_RETURN,
      PERMISSIONS.SALE_RETURN_LATE,
      PERMISSIONS.SALE_VOID,
      PERMISSIONS.CUSTOMER_PAYMENT_VOID,
      PERMISSIONS.SALE_PRICE_OVERRIDE,
      PERMISSIONS.CREDIT_OVER_LIMIT,
    ],
  },
  {
    key: 'cashier',
    name: 'Cashier / Salesman',
    requiresMfa: false,
    discountLimit: { percent: '5', amount: '200' },
    // Sees every store's stock: a customer's bag may be in the shop next door,
    // asks for it, and hands over what the next store asks for.
    permissions: [
      PERMISSIONS.CATALOG_VIEW,
      PERMISSIONS.STOCK_VIEW,
      PERMISSIONS.TRANSFER_VIEW,
      PERMISSIONS.TRANSFER_REQUEST,
      PERMISSIONS.TRANSFER_SEND,
      PERMISSIONS.TRANSFER_RECEIVE,
      PERMISSIONS.SALE_CREATE,
      PERMISSIONS.SALE_VIEW,
      PERMISSIONS.DISCOUNT_GIVE,
      PERMISSIONS.CUSTOMER_VIEW,
      PERMISSIONS.CUSTOMER_MANAGE,
      PERMISSIONS.CREDIT_GIVE,
      PERMISSIONS.CUSTOMER_COLLECT,
      PERMISSIONS.SALE_RETURN,
    ],
  },
  {
    key: 'warehouse_keeper',
    name: 'Warehouse Keeper',
    requiresMfa: false,
    // Receives goods against an order: counts what came, never sees what it cost.
    permissions: [
      PERMISSIONS.CATALOG_VIEW,
      PERMISSIONS.STOCK_VIEW,
      PERMISSIONS.STOCK_ADJUST,
      PERMISSIONS.PURCHASE_VIEW,
      PERMISSIONS.PURCHASE_RECEIVE,
      PERMISSIONS.PRODUCTION_RECEIVE,
      PERMISSIONS.TRANSFER_VIEW,
      PERMISSIONS.TRANSFER_REQUEST,
      PERMISSIONS.TRANSFER_SEND,
      PERMISSIONS.TRANSFER_RECEIVE,
    ],
  },
  {
    key: 'production_manager',
    name: 'Production Manager',
    requiresMfa: false,
    permissions: [
      PERMISSIONS.CATALOG_VIEW,
      PERMISSIONS.STOCK_VIEW,
      PERMISSIONS.PRODUCTION_RECEIVE,
      PERMISSIONS.TRANSFER_VIEW,
      PERMISSIONS.TRANSFER_REQUEST,
      PERMISSIONS.TRANSFER_SEND,
      PERMISSIONS.TRANSFER_RECEIVE,
    ],
  },
  {
    key: 'accountant',
    name: 'Accountant',
    requiresMfa: true,
    permissions: [
      PERMISSIONS.AUDIT_VIEW,
      PERMISSIONS.CATALOG_VIEW,
      PERMISSIONS.COST_VIEW,
      PERMISSIONS.STOCK_VIEW,
      PERMISSIONS.PURCHASE_VIEW,
      PERMISSIONS.SUPPLIER_PAY,
      PERMISSIONS.TRANSFER_VIEW,
      PERMISSIONS.SALE_VIEW,
      PERMISSIONS.CUSTOMER_VIEW,
      PERMISSIONS.CUSTOMER_COLLECT,
      PERMISSIONS.CUSTOMER_PAYMENT_VOID,
    ],
  },
];

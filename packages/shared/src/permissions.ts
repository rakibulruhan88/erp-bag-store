/**
 * Every permission the system knows, named `module.action`. Roles are sets of
 * these. The list grows with each milestone; a permission is added here first,
 * then enforced by a guard in the API and used to hide UI in the web app.
 */
export const PERMISSIONS = {
  USER_VIEW: 'user.view',
  USER_MANAGE: 'user.manage',
  ROLE_MANAGE: 'role.manage',
  /** End another user's sessions. */
  SESSION_MANAGE: 'session.manage',
  AUDIT_VIEW: 'audit.view',
  SYSTEM_VIEW: 'system.view',
  /** See products, variants and selling prices. */
  CATALOG_VIEW: 'catalog.view',
  /** Create and edit products, categories, brands and options. */
  CATALOG_MANAGE: 'catalog.manage',
  /** Change the selling price of a product. */
  PRICE_UPDATE: 'price.update',
  /** Cost price and profit are hidden from anyone without this. */
  COST_VIEW: 'cost.view',
  /** See stock: quantities at every location, and the history where held. */
  STOCK_VIEW: 'stock.view',
  /** Ask for a stock adjustment at a location, and set its low-stock levels. */
  STOCK_ADJUST: 'stock.adjust',
  /** Approve or reject someone else's stock adjustment. */
  STOCK_APPROVE: 'stock.approve',
  /** Enter the stock a location starts with, with its cost. */
  STOCK_OPENING: 'stock.opening',
  /** Change the business's details and rules (name, receipt text, limits). */
  SETTINGS_MANAGE: 'settings.manage',
  /** See suppliers, purchase orders and goods received; prices only with `cost.view`. */
  PURCHASE_VIEW: 'purchase.view',
  /** Add and change suppliers, and place purchase orders. */
  PURCHASE_ORDER: 'purchase.order',
  /** Receive goods into a location, against an order or directly. */
  PURCHASE_RECEIVE: 'purchase.receive',
  /** Void a goods receipt, taking its stock and bill back. */
  PURCHASE_VOID: 'purchase.void',
  /** Record and void payments to suppliers. */
  SUPPLIER_PAY: 'supplier.pay',
  /** Put finished bags from the factory into stock. */
  PRODUCTION_RECEIVE: 'production.receive',
  /** See transfers to or from a location. */
  TRANSFER_VIEW: 'transfer.view',
  /** Ask for goods to move between two places (instant: from the asking store). */
  TRANSFER_REQUEST: 'transfer.request',
  /** Approve a standard transfer out of a location. */
  TRANSFER_APPROVE: 'transfer.approve',
  /** Hand goods over from a location: they leave its stock and are on the way. */
  TRANSFER_SEND: 'transfer.send',
  /** Count goods in at a location; anything short becomes a discrepancy. */
  TRANSFER_RECEIVE: 'transfer.receive',
  /** Sell at a store's counter, opening and closing one's own shift. */
  SALE_CREATE: 'sale.create',
  /** See the sales made at a location. */
  SALE_VIEW: 'sale.view',
  /** Give a discount at the counter, up to the role's limit. */
  DISCOUNT_GIVE: 'discount.give',
  /** Run promotions: a share off products or categories for a while. */
  PROMOTION_MANAGE: 'promotion.manage',
  /** See customers, what they bought and what they owe. */
  CUSTOMER_VIEW: 'customer.view',
  /** Add and change customers. */
  CUSTOMER_MANAGE: 'customer.manage',
  /** Sell on credit at a store, and record what a customer owed before. */
  CREDIT_GIVE: 'credit.give',
  /** Take a customer's payment toward what they owe, at a store. */
  CUSTOMER_COLLECT: 'customer.collect',
  /** Take goods back from a sale, within the days allowed, at a store. */
  SALE_RETURN: 'sale.return',
  /** Take goods back after the days allowed, and approve it for others. */
  SALE_RETURN_LATE: 'sale.return_late',
  /** Void a sale made by someone else while its shift is open, and approve it for others. */
  SALE_VOID: 'sale.void',
  /** Void a customer's payment taken by someone else at a store. */
  CUSTOMER_PAYMENT_VOID: 'customer.payment_void',
  /** Merge two records of the same customer. */
  CUSTOMER_MERGE: 'customer.merge',
  /** Type a price by hand on a wholesale sale at a location. */
  SALE_PRICE_OVERRIDE: 'sale.price_override',
  /** Set how much a customer may owe and how many days they have to pay. */
  CREDIT_LIMIT: 'credit.limit',
  /** Sell on credit past a customer's limit, and approve it for others. */
  CREDIT_OVER_LIMIT: 'credit.over_limit',
  /** Set up SMS: the gateway, its key, the sender ID and the message texts; see every SMS sent. */
  SMS_MANAGE: 'sms.manage',
} as const;

export type Permission = (typeof PERMISSIONS)[keyof typeof PERMISSIONS];

export const ALL_PERMISSIONS: readonly Permission[] = Object.values(PERMISSIONS);

export function isPermission(value: unknown): value is Permission {
  return typeof value === 'string' && (ALL_PERMISSIONS as readonly string[]).includes(value);
}

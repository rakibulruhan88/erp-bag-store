import { HttpStatus, Injectable } from '@nestjs/common';
import {
  type ApprovalNeed,
  type AuthUser,
  belowMinimum,
  bestPromotion,
  compareMoney,
  type CreateSaleInput,
  daysSince,
  discountWithinLimit,
  hasGlobalPermission,
  hasPermission,
  isLateReturn,
  lineShares,
  listPriceFor,
  locationsWithPermission,
  overCreditLimit,
  PERMISSIONS,
  type PriceList,
  priceSale,
  promoDiscountFor,
  type Sale,
  type SalePage,
  type SaleQuery,
  type SaleSummary,
  toOffset,
  toPage,
  variantLabel,
  type VoidSaleInput,
} from '@bag-erp/shared';
import { FieldCipher } from '../../common/crypto/field-cipher.js';
import { rejection } from '../../common/errors/reject.js';
import { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AuditService } from '../audit/audit.service.js';
import { CountersService } from '../catalog/counters.service.js';
import { CustomerLedger } from '../customers/customer-ledger.js';
import { SettingsService } from '../settings/settings.service.js';
import { saleFingerprint } from './approval-fingerprint.js';
import { SmsService } from '../sms/sms.service.js';
import { InventoryService } from '../inventory/inventory.service.js';
import { assertAt } from '../inventory/stock-scope.js';
import { PromotionsService } from '../promotions/promotions.service.js';
import { ApprovalsService, type RemoteContext } from './approvals.service.js';
import { SaleReturnsService } from './sale-returns.service.js';
import { discountLimitAt } from './discount-limits.js';
import { ShiftsService } from './shifts.service.js';

const OPTION = { select: { name: true } } as const;
const PLACE = { select: { id: true, code: true, name: true } } as const;
const REFERENCE = 'sale';
const ZERO = new Prisma.Decimal(0);
const money = (value: Prisma.Decimal) => value.toFixed(2);
/** The shop's own day, for "from" and "to" dates. */
const DAY_ZONE = '+06:00';

const SUMMARY_SELECT = {
  id: true,
  number: true,
  status: true,
  cashierId: true,
  total: true,
  priceList: true,
  createdAt: true,
  location: PLACE,
  lines: {
    select: { quantity: true, variant: { select: { product: { select: { name: true } } } } },
    orderBy: { id: 'asc' },
  },
  payments: { select: { method: true } },
  customer: { select: { id: true, code: true, name: true } },
} satisfies Prisma.SaleSelect;
type SummaryRow = Prisma.SaleGetPayload<{ select: typeof SUMMARY_SELECT }>;

const notFound = () => rejection(HttpStatus.NOT_FOUND, 'SALE_NOT_FOUND', 'No such sale');

/**
 * A sale at a store's counter. The prices come from the catalogue, never
 * from the screen; the discount is held to the seller's limit; the payments
 * must add up to the total; the goods leave the store's stock in the same
 * transaction. The same request sent twice records one sale.
 */
@Injectable()
export class SalesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly counters: CountersService,
    private readonly inventory: InventoryService,
    private readonly shifts: ShiftsService,
    private readonly approvals: ApprovalsService,
    private readonly promotions: PromotionsService,
    private readonly customers: CustomerLedger,
    private readonly sms: SmsService,
    private readonly settings: SettingsService,
    private readonly returns: SaleReturnsService,
    private readonly cipher: FieldCipher,
  ) {}

  async list(actor: AuthUser, query: SaleQuery): Promise<SalePage> {
    const places = locationsWithPermission(actor, PERMISSIONS.SALE_VIEW);
    const where: Prisma.SaleWhereInput = {
      AND: [
        places === 'all' ? {} : { locationId: { in: places } },
        query.locationId ? { locationId: query.locationId } : {},
        query.from ? { createdAt: { gte: new Date(`${query.from}T00:00:00${DAY_ZONE}`) } } : {},
        query.to ? { createdAt: { lte: new Date(`${query.to}T23:59:59.999${DAY_ZONE}`) } } : {},
        query.search ? { number: { contains: query.search.toUpperCase() } } : {},
        query.customerId ? { customerId: query.customerId } : {},
      ],
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.sale.findMany({
        where,
        select: SUMMARY_SELECT,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        ...toOffset(query),
      }),
      this.prisma.sale.count({ where }),
    ]);
    const people = await this.people(rows.map((row) => row.cashierId));
    return toPage(
      rows.map((row) => this.summary(row, people)),
      total,
      query,
    );
  }

  async get(actor: AuthUser, id: string): Promise<Sale> {
    const row = await this.prisma.sale.findUnique({
      where: { id },
      select: {
        ...SUMMARY_SELECT,
        locationId: true,
        gross: true,
        promoDiscount: true,
        lineDiscount: true,
        billDiscount: true,
        cashTendered: true,
        change: true,
        customerDueBefore: true,
        note: true,
        approvedById: true,
        voidedAt: true,
        voidReason: true,
        voidedById: true,
        voidApprovedById: true,
        session: { select: { number: true, status: true } },
        customer: {
          select: { id: true, code: true, name: true, phoneEncrypted: true, address: true },
        },
        returns: {
          select: { id: true, number: true, value: true, createdAt: true },
          orderBy: { createdAt: 'asc' },
        },
        lines: {
          select: {
            id: true,
            returned: { select: { quantity: true, value: true } },
            variantId: true,
            quantity: true,
            unitPrice: true,
            listPrice: true,
            discount: true,
            promoDiscount: true,
            promotion: { select: { name: true } },
            total: true,
            unitCost: true,
            variant: {
              select: {
                sku: true,
                color: OPTION,
                size: OPTION,
                material: OPTION,
                product: { select: { name: true } },
              },
            },
          },
          orderBy: { id: 'asc' },
        },
        payments: {
          select: {
            method: true,
            amount: true,
            reference: true,
            return: { select: { number: true } },
          },
          orderBy: { id: 'asc' },
        },
      },
    });
    if (
      !row ||
      (row.cashierId !== actor.id && !hasPermission(actor, PERMISSIONS.SALE_VIEW, row.locationId))
    ) {
      throw notFound();
    }
    const people = await this.people([
      row.cashierId,
      ...(row.approvedById ? [row.approvedById] : []),
      ...(row.voidedById ? [row.voidedById] : []),
      ...(row.voidApprovedById ? [row.voidApprovedById] : []),
    ]);
    const shares = lineShares(
      row.lines.map((line) => money(line.total)),
      money(row.total),
    );
    const { returnDays } = await this.settings.salesSettings();
    const now = new Date();
    const seesCost = hasGlobalPermission(actor, PERMISSIONS.COST_VIEW);
    const costKnown = row.lines.every((line) => line.unitCost !== null);
    const cost = row.lines.reduce(
      (sum, line) => sum.plus((line.unitCost ?? ZERO).times(line.quantity)),
      ZERO,
    );
    return {
      ...this.summary(
        {
          ...row,
          customer: row.customer && {
            id: row.customer.id,
            code: row.customer.code,
            name: row.customer.name,
          },
          lines: row.lines.map((line) => ({ quantity: line.quantity, variant: line.variant })),
        },
        people,
      ),
      shiftNumber: row.session.number,
      approvedBy: (row.approvedById && people.get(row.approvedById)) || null,
      lines: row.lines.map((line, index) => ({
        variantId: line.variantId,
        productName: line.variant.product.name,
        variantLabel: variantLabel(line.variant),
        sku: line.variant.sku,
        quantity: line.quantity,
        unitPrice: money(line.unitPrice),
        listPrice: money(line.listPrice),
        discount: money(line.discount),
        promoDiscount: money(line.promoDiscount),
        promotion: line.promotion?.name ?? null,
        total: money(line.total),
        ...(seesCost ? { unitCost: line.unitCost?.toFixed(4) ?? null } : {}),
        saleLineId: line.id,
        share: shares[index] ?? '0.00',
        returned: {
          quantity: line.returned.reduce((sum, back) => sum + back.quantity, 0),
          value: money(line.returned.reduce((sum, back) => sum.plus(back.value), ZERO)),
        },
      })),
      customerContact:
        row.customer && hasPermission(actor, PERMISSIONS.CUSTOMER_VIEW)
          ? {
              phone: this.cipher.decrypt(row.customer.phoneEncrypted),
              address: row.customer.address,
            }
          : null,
      returns: row.returns.map((back) => ({
        id: back.id,
        number: back.number,
        value: money(back.value),
        createdAt: back.createdAt.toISOString(),
      })),
      voided:
        row.voidedAt && row.voidReason
          ? {
              at: row.voidedAt.toISOString(),
              reason: row.voidReason,
              by: (row.voidedById && people.get(row.voidedById)) || null,
              approvedBy: (row.voidApprovedById && people.get(row.voidApprovedById)) || null,
            }
          : null,
      age: {
        days: daysSince(row.createdAt, now),
        lateForReturn: isLateReturn(row.createdAt, now, returnDays),
      },
      shiftOpen: row.session.status === 'OPEN',
      gross: money(row.gross),
      promoDiscount: money(row.promoDiscount),
      lineDiscount: money(row.lineDiscount),
      billDiscount: money(row.billDiscount),
      payments: row.payments.map((payment) => ({
        method: payment.method,
        amount: money(payment.amount),
        reference: payment.reference,
        returnNumber: payment.return?.number ?? null,
      })),
      cashTendered: row.cashTendered ? money(row.cashTendered) : null,
      change: money(row.change),
      customerDue: dueAround(row.customerDueBefore, row.payments),
      note: row.note,
      ...(seesCost ? { profit: costKnown ? money(row.total.minus(cost)) : null } : {}),
    };
  }

  async create(actor: AuthUser, input: CreateSaleInput): Promise<Sale> {
    return this.run(actor, input, null);
  }

  /**
   * What this cart needs a manager to approve, with its figures, for a
   * request sent to a manager elsewhere. Runs every check a sale does, and
   * stops before anything is saved.
   */
  async assess(actor: AuthUser, input: CreateSaleInput): Promise<SaleAssessment> {
    const assessment: SaleAssessment = {
      needs: [],
      figures: null,
      unitPrices: [],
      credit: null,
      creditLimit: null,
      owed: null,
    };
    await this.run(actor, input, assessment);
    return assessment;
  }

  private run(actor: AuthUser, input: CreateSaleInput, assessment: null): Promise<Sale>;
  private run(actor: AuthUser, input: CreateSaleInput, assessment: SaleAssessment): Promise<null>;
  private async run(
    actor: AuthUser,
    input: CreateSaleInput,
    assessment: SaleAssessment | null,
  ): Promise<Sale | null> {
    assertAt(actor, PERMISSIONS.SALE_CREATE, input.locationId);
    if (!assessment) {
      const repeated = await this.findByKey(actor, input.idempotencyKey);
      if (repeated) {
        return this.get(actor, repeated);
      }
    }
    const remote: RemoteContext = {
      actorId: actor.id,
      locationId: input.locationId,
      kind: 'SALE',
      fingerprint: saleFingerprint(input),
    };

    const customerId = input.customerId ?? null;
    const buyer = customerId
      ? await this.prisma.customer.findUnique({
          where: { id: customerId },
          select: { kind: true, creditLimit: true },
        })
      : null;
    if (customerId && !buyer) {
      throw rejection(HttpStatus.NOT_FOUND, 'CUSTOMER_NOT_FOUND', 'No such customer');
    }
    // A wholesale customer buys at wholesale prices; everyone else at retail.
    const priceList: PriceList = buyer?.kind === 'WHOLESALE' ? 'WHOLESALE' : 'RETAIL';

    const variants = await this.prisma.productVariant.findMany({
      where: { id: { in: input.lines.map((line) => line.variantId) } },
      select: {
        id: true,
        sku: true,
        retailPrice: true,
        wholesalePrice: true,
        priceTiers: { select: { minQuantity: true, price: true } },
        minPrice: true,
        avgCost: true,
        isActive: true,
        product: {
          select: { id: true, categoryId: true, category: { select: { parentId: true } } },
        },
      },
    });
    const byId = new Map(variants.map((variant) => [variant.id, variant]));
    if (variants.length !== input.lines.length) {
      throw rejection(HttpStatus.BAD_REQUEST, 'VARIANT_NOT_FOUND', 'A chosen item does not exist');
    }
    const unpriced = variants.filter((variant) => !variant.isActive);
    if (unpriced.length > 0) {
      throw rejection(
        HttpStatus.CONFLICT,
        'NOT_FOR_SALE',
        'An item is not sold any more',
        unpriced.map((variant) => variant.sku),
      );
    }
    // The list's price for each line's quantity, then any price typed by hand.
    const listOf = input.lines.map((line) => {
      const variant = byId.get(line.variantId);
      return variant
        ? listPriceFor(
            {
              retailPrice: money(variant.retailPrice),
              wholesalePrice: variant.wholesalePrice && money(variant.wholesalePrice),
              tiers: variant.priceTiers.map((tier) => ({
                minQuantity: tier.minQuantity,
                price: money(tier.price),
              })),
            },
            priceList,
            line.quantity,
          )
        : '0.00';
    });
    const typed = input.lines.flatMap((line, index) =>
      line.unitPrice && compareMoney(line.unitPrice, listOf[index] ?? '0') !== 0 ? [index] : [],
    );
    if (typed.length > 0) {
      if (priceList !== 'WHOLESALE') {
        throw rejection(
          HttpStatus.BAD_REQUEST,
          'PRICE_TYPED_RETAIL',
          'A price can be typed by hand only on a wholesale sale',
        );
      }
      if (!hasPermission(actor, PERMISSIONS.SALE_PRICE_OVERRIDE, input.locationId)) {
        throw rejection(
          HttpStatus.FORBIDDEN,
          'PRICE_OVERRIDE_NOT_ALLOWED',
          'You may not change prices on a sale here',
        );
      }
    }
    const unitPrices = input.lines.map((line, index) =>
      typed.includes(index) && line.unitPrice
        ? new Prisma.Decimal(line.unitPrice).toFixed(2)
        : (listOf[index] ?? '0.00'),
    );
    // Promotions are retail offers: the best one running today at this
    // store, per line. A wholesale sale has its own prices instead.
    const running = priceList === 'RETAIL' ? await this.promotions.activeAt(input.locationId) : [];
    const promoOf = input.lines.map((line, index) => {
      const product = byId.get(line.variantId)?.product;
      const promotion = product
        ? bestPromotion(running, {
            id: product.id,
            categoryIds: [
              product.categoryId,
              ...(product.category.parentId ? [product.category.parentId] : []),
            ],
          })
        : null;
      return promotion
        ? {
            id: promotion.id,
            amount: promoDiscountFor(unitPrices[index] ?? '0', line.quantity, promotion.percent),
          }
        : null;
    });
    const priced = priceSale(
      input.lines.map((line, index) => ({
        unitPrice: unitPrices[index] ?? '0',
        quantity: line.quantity,
        promoDiscount: promoOf[index]?.amount ?? '0',
        discount: line.discount,
      })),
      input.billDiscount,
    );
    if (!priced.ok) {
      throw rejection(
        HttpStatus.BAD_REQUEST,
        priced.problem,
        'A discount is larger than what it applies to',
      );
    }
    const sale = priced.sale;
    if (compareMoney(sale.total, input.expectedTotal) !== 0) {
      throw rejection(
        HttpStatus.CONFLICT,
        'PRICE_CHANGED',
        'A price changed while the sale was being made; check the new total',
        [sale.total],
      );
    }
    const limit = await discountLimitAt(this.prisma, actor, input.locationId);
    let approvedById: string | null = null;
    const withinLimit = discountWithinLimit(sale.afterPromo, sale.discount, limit);
    const below = belowMinimum(
      input.lines.map((line, index) => ({
        minPrice: byId.get(line.variantId)?.minPrice?.toFixed(2) ?? null,
        quantity: line.quantity,
        // Held against the list price: a price typed lower counts as the seller's.
        unitPrice: listOf[index] ?? '0',
        promoDiscount: promoOf[index]?.amount ?? '0',
      })),
      sale,
    );
    if (assessment && (!withinLimit || below.length > 0)) {
      if (below.length > 0) {
        assessment.needs.push('BELOW_FLOOR');
      }
      if (!withinLimit) {
        assessment.needs.push('DISCOUNT');
      }
    } else if (!withinLimit || below.length > 0) {
      if (!input.approval) {
        if (below.length > 0) {
          throw rejection(
            HttpStatus.FORBIDDEN,
            'BELOW_MIN_PRICE',
            'An item would be sold below its lowest price',
            below.map((index) => byId.get(input.lines[index]?.variantId ?? '')?.sku ?? ''),
          );
        }
        throw rejection(
          HttpStatus.FORBIDDEN,
          limit.allowed ? 'DISCOUNT_OVER_LIMIT' : 'DISCOUNT_NOT_ALLOWED',
          'The discount is more than you may give',
        );
      }
      approvedById = await this.approvals.approveDiscount(
        actor,
        input.locationId,
        input.approval,
        sale.afterPromo,
        sale.discount,
        remote,
      );
    }
    const paid = input.payments.reduce(
      (sum, payment) => sum.plus(new Prisma.Decimal(payment.amount)),
      ZERO,
    );
    if (!paid.equals(new Prisma.Decimal(sale.total))) {
      throw rejection(
        HttpStatus.BAD_REQUEST,
        'PAYMENT_MISMATCH',
        'The payments must add up to the total',
      );
    }
    const cash = input.payments.find((payment) => payment.method === 'CASH');
    const tendered = input.cashTendered === null ? null : new Prisma.Decimal(input.cashTendered);
    if (cash && tendered && tendered.lessThan(new Prisma.Decimal(cash.amount))) {
      throw rejection(
        HttpStatus.BAD_REQUEST,
        'CASH_SHORT',
        'The cash handed over is less than the cash part of the total',
      );
    }
    const change = cash && tendered ? tendered.minus(new Prisma.Decimal(cash.amount)) : ZERO;
    const credit = input.payments.find((payment) => payment.method === 'CREDIT');
    if (credit && !hasPermission(actor, PERMISSIONS.CREDIT_GIVE, input.locationId)) {
      throw rejection(
        HttpStatus.FORBIDDEN,
        'CREDIT_NOT_ALLOWED',
        'You may not sell on credit at this store',
      );
    }
    // Past the customer's credit limit only with `credit.over_limit` or a
    // manager's PIN. Checked here to ask for the PIN, and again under the
    // customer's lock, where it counts.
    const creditCap = buyer?.creditLimit ? money(buyer.creditLimit) : null;
    const mayGoOver = hasPermission(actor, PERMISSIONS.CREDIT_OVER_LIMIT, input.locationId);
    let overApprovedById: string | null = null;
    let wentOver = false;
    const overLimit = (balance: Prisma.Decimal) =>
      Boolean(credit && customerId) &&
      overCreditLimit(money(balance), credit?.amount ?? '0', creditCap);
    const limitExceeded = (balance: Prisma.Decimal) =>
      rejection(
        HttpStatus.FORBIDDEN,
        'CREDIT_LIMIT_EXCEEDED',
        'This would take the customer past their credit limit',
        [creditCap ?? '0.00', money(balance)],
      );
    if (customerId && credit && creditCap !== null && !mayGoOver) {
      const owed = await this.prisma.customerLedgerEntry.aggregate({
        where: { customerId },
        _sum: { amount: true },
      });
      const balance = owed._sum.amount ?? ZERO;
      if (overLimit(balance) && assessment) {
        assessment.needs.push('CREDIT_OVER_LIMIT');
        assessment.creditLimit = creditCap;
        assessment.owed = money(balance);
      } else if (overLimit(balance)) {
        if (!input.approval) {
          throw limitExceeded(balance);
        }
        overApprovedById = await this.approvals.approveAction(
          input.locationId,
          input.approval,
          PERMISSIONS.CREDIT_OVER_LIMIT,
          [actor.id],
          remote,
        );
      }
    }

    if (assessment) {
      assessment.figures = {
        gross: sale.gross,
        afterPromo: sale.afterPromo,
        discount: sale.discount,
        total: sale.total,
      };
      assessment.unitPrices = unitPrices;
      assessment.credit = credit ? money(new Prisma.Decimal(credit.amount)) : null;
      return null;
    }

    try {
      // Read under the customer's lock inside the transaction; kept on the sale.
      let dueBefore: Prisma.Decimal | null = null;
      const id = await this.prisma.$transaction(
        async (tx) => {
          const shift = await this.shifts.openAt(tx, actor, input.locationId);
          // An approval given from elsewhere is used up with this sale, once.
          await this.approvals.consume(tx, input.approval);
          const slips = input.payments.filter((payment) => payment.method === 'EXCHANGE');
          if (slips.length > 0) {
            const left = await this.returns.lockSlips(
              tx,
              slips.map((slip) => slip.returnId ?? ''),
              customerId ?? null,
            );
            const short = slips.find((slip) =>
              new Prisma.Decimal(slip.amount).greaterThan(left.get(slip.returnId ?? '') ?? ZERO),
            );
            if (short) {
              throw rejection(
                HttpStatus.CONFLICT,
                'EXCHANGE_SLIP_SHORT',
                'The exchange slip has less left than that',
                [money(left.get(short.returnId ?? '') ?? ZERO)],
              );
            }
          }
          if (customerId) {
            // Locked so the balance it adds to is read by one counter at a time.
            const customer = await this.customers.lock(tx, customerId);
            if (!customer.isActive) {
              throw rejection(
                HttpStatus.CONFLICT,
                'CUSTOMER_INACTIVE',
                'This customer is switched off; switch them on to sell to them',
              );
            }
            wentOver = overLimit(customer.balance);
            if (wentOver && !mayGoOver && !overApprovedById) {
              throw limitExceeded(customer.balance);
            }
            dueBefore = customer.balance;
          }
          const number = `INV-${String(await this.counters.next('sale', tx)).padStart(5, '0')}`;
          const created = await tx.sale.create({
            data: {
              number,
              locationId: input.locationId,
              sessionId: shift.id,
              cashierId: actor.id,
              idempotencyKey: input.idempotencyKey,
              approvedById: approvedById ?? overApprovedById,
              customerId,
              priceList,
              gross: new Prisma.Decimal(sale.gross),
              promoDiscount: new Prisma.Decimal(sale.promoDiscount),
              lineDiscount: new Prisma.Decimal(sale.lineDiscount),
              billDiscount: new Prisma.Decimal(sale.billDiscount),
              total: new Prisma.Decimal(sale.total),
              cashTendered: tendered,
              change,
              customerDueBefore: dueBefore,
              note: input.note,
              lines: {
                create: input.lines.map((line, index) => ({
                  variantId: line.variantId,
                  quantity: line.quantity,
                  unitPrice: new Prisma.Decimal(unitPrices[index] ?? '0'),
                  listPrice: new Prisma.Decimal(listOf[index] ?? '0'),
                  discount: new Prisma.Decimal(line.discount),
                  promoDiscount: new Prisma.Decimal(promoOf[index]?.amount ?? '0'),
                  promotionId: promoOf[index]?.id ?? null,
                  total: new Prisma.Decimal(sale.lineTotals[index] ?? '0'),
                  unitCost: byId.get(line.variantId)?.avgCost ?? null,
                })),
              },
              payments: {
                create: input.payments.map((payment) => ({
                  method: payment.method,
                  amount: new Prisma.Decimal(payment.amount),
                  reference: payment.reference,
                  returnId: payment.returnId ?? null,
                })),
              },
            },
            select: { id: true },
          });
          await this.inventory.post(tx, {
            kind: 'SALE',
            lines: input.lines.map((line) => ({
              locationId: input.locationId,
              variantId: line.variantId,
              quantity: -line.quantity,
            })),
            reference: { type: REFERENCE, id: created.id },
            actorId: actor.id,
          });
          if (customerId && credit) {
            await this.customers.post(tx, {
              customerId,
              kind: 'SALE',
              amount: new Prisma.Decimal(credit.amount),
              saleId: created.id,
              locationId: input.locationId,
              actorId: actor.id,
            });
          }
          await this.audit.record(
            {
              action: 'sale.create',
              actorUserId: actor.id,
              entityType: REFERENCE,
              entityId: created.id,
              locationId: input.locationId,
              after: {
                number,
                total: sale.total,
                discount: sale.discount,
                promoDiscount: sale.promoDiscount,
                approvedBy: approvedById,
                customerId,
                priceList,
                typedPrices: typed.map((index) => ({
                  variantId: input.lines[index]?.variantId,
                  list: listOf[index],
                  sold: unitPrices[index],
                })),
                overLimit: wentOver ? creditCap : null,
                overLimitApprovedBy: overApprovedById,
                credit: credit ? money(new Prisma.Decimal(credit.amount)) : null,
                exchange: slips.map((slip) => ({ returnId: slip.returnId, amount: slip.amount })),
                units: input.lines.reduce((sum, line) => sum + line.quantity, 0),
              },
            },
            tx,
          );
          return created.id;
        },
        { timeout: 30_000 },
      );
      // After the sale is in: an SMS never holds it up or undoes it.
      if (customerId) {
        await this.sms.afterSale(id);
      }
      return this.get(actor, id);
    } catch (error) {
      // The same sale sent twice at once: the second finds the first.
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        const existing = await this.findByKey(actor, input.idempotencyKey);
        if (existing) {
          return this.get(actor, existing);
        }
      }
      throw error;
    }
  }

  /**
   * Undoes a sale made by mistake, while its shift is still open: the goods
   * go back on the shelf, the cash leaves the drawer count, anything left on
   * the customer's account comes off. Someone with `sale.void` other than the
   * seller does it, or approves it with their PIN. A sale with returns is
   * not voided: return the rest instead.
   */
  async void(actor: AuthUser, id: string, input: VoidSaleInput): Promise<Sale> {
    const sale = await this.prisma.sale.findUnique({
      where: { id },
      select: {
        id: true,
        number: true,
        status: true,
        locationId: true,
        cashierId: true,
        sessionId: true,
        customerId: true,
        total: true,
        lines: { select: { variantId: true, quantity: true } },
        payments: { select: { method: true, amount: true } },
      },
    });
    if (
      !sale ||
      (sale.cashierId !== actor.id && !hasPermission(actor, PERMISSIONS.SALE_VIEW, sale.locationId))
    ) {
      throw notFound();
    }
    // The owner running the office alone may void a sale they made themselves.
    const selfApproved = sale.cashierId === actor.id && (await this.settings.maySelfApprove(actor));
    const mayVoid =
      hasPermission(actor, PERMISSIONS.SALE_VOID, sale.locationId) &&
      (actor.id !== sale.cashierId || selfApproved);
    if (!mayVoid && !hasPermission(actor, PERMISSIONS.SALE_CREATE, sale.locationId)) {
      throw rejection(HttpStatus.FORBIDDEN, 'FORBIDDEN', 'You may not void sales here');
    }
    let approvedById: string | null = null;
    if (!mayVoid) {
      if (!input.approval) {
        throw rejection(
          HttpStatus.FORBIDDEN,
          'VOID_NEEDS_APPROVAL',
          'A manager other than the seller must approve the void',
        );
      }
      approvedById = await this.approvals.approveAction(
        sale.locationId,
        input.approval,
        PERMISSIONS.SALE_VOID,
        [sale.cashierId, actor.id],
      );
    }
    const cash = sale.payments
      .filter((payment) => payment.method === 'CASH')
      .reduce((sum, payment) => sum.plus(payment.amount), ZERO);
    const credit = sale.payments
      .filter((payment) => payment.method === 'CREDIT')
      .reduce((sum, payment) => sum.plus(payment.amount), ZERO);

    await this.prisma.$transaction(
      async (tx) => {
        const locked = await tx.$queryRaw<Array<{ status: string }>>`
          SELECT status::text FROM sales WHERE id = ${sale.id}::uuid FOR UPDATE`;
        if (locked[0]?.status !== 'POSTED') {
          throw rejection(
            HttpStatus.CONFLICT,
            'SALE_ALREADY_VOIDED',
            'This sale is already voided',
          );
        }
        if ((await tx.saleReturn.count({ where: { saleId: sale.id } })) > 0) {
          throw rejection(
            HttpStatus.CONFLICT,
            'SALE_HAS_RETURNS',
            'Goods were already returned from this sale; return the rest instead',
          );
        }
        const shift = await tx.$queryRaw<Array<{ status: string }>>`
          SELECT status::text FROM register_sessions WHERE id = ${sale.sessionId}::uuid FOR SHARE`;
        if (shift[0]?.status !== 'OPEN') {
          throw rejection(
            HttpStatus.CONFLICT,
            'SALE_SHIFT_CLOSED',
            'The shift of this sale is closed; take the goods back as a return',
          );
        }
        if (cash.greaterThan(ZERO)) {
          const inDrawer = await this.shifts.expectedCashOf(tx, sale.sessionId);
          if (cash.greaterThan(inDrawer)) {
            throw rejection(
              HttpStatus.CONFLICT,
              'NOT_ENOUGH_CASH',
              'The drawer does not hold that much cash',
              [money(inDrawer)],
            );
          }
        }
        if (sale.customerId && credit.greaterThan(ZERO)) {
          const customer = await this.customers.lock(tx, sale.customerId);
          if (credit.greaterThan(customer.balance)) {
            throw rejection(
              HttpStatus.CONFLICT,
              'VOID_CREDIT_PAID',
              'The customer has already paid off this sale; take the goods back as a return',
            );
          }
          await this.customers.post(tx, {
            customerId: sale.customerId,
            kind: 'SALE_VOID',
            amount: credit.negated(),
            saleId: sale.id,
            locationId: sale.locationId,
            actorId: actor.id,
          });
        }
        await tx.sale.update({
          where: { id: sale.id },
          data: {
            status: 'VOIDED',
            voidedAt: new Date(),
            voidedById: actor.id,
            voidReason: input.reason,
            voidApprovedById: approvedById,
          },
        });
        await this.inventory.post(tx, {
          kind: 'SALE_VOID',
          lines: sale.lines.map((line) => ({
            locationId: sale.locationId,
            variantId: line.variantId,
            quantity: line.quantity,
          })),
          reference: { type: REFERENCE, id: sale.id },
          actorId: actor.id,
        });
        await this.audit.record(
          {
            action: 'sale.void',
            actorUserId: actor.id,
            entityType: REFERENCE,
            entityId: sale.id,
            locationId: sale.locationId,
            before: { status: 'POSTED' },
            after: {
              status: 'VOIDED',
              number: sale.number,
              total: money(sale.total),
              reason: input.reason,
              approvedBy: approvedById,
              selfApproved,
            },
          },
          tx,
        );
      },
      { timeout: 30_000 },
    );
    return this.get(actor, sale.id);
  }

  private async findByKey(actor: AuthUser, key: string): Promise<string | null> {
    const row = await this.prisma.sale.findUnique({
      where: { cashierId_idempotencyKey: { cashierId: actor.id, idempotencyKey: key } },
      select: { id: true },
    });
    return row?.id ?? null;
  }

  private summary(
    row: Pick<
      SummaryRow,
      | 'id'
      | 'number'
      | 'status'
      | 'cashierId'
      | 'total'
      | 'priceList'
      | 'createdAt'
      | 'location'
      | 'payments'
      | 'customer'
    > & {
      lines: Array<{ quantity: number; variant: { product: { name: string } } }>;
    },
    people: Map<string, { id: string; fullName: string }>,
  ): SaleSummary {
    return {
      id: row.id,
      number: row.number,
      location: row.location,
      status: row.status,
      cashier: people.get(row.cashierId) ?? null,
      units: row.lines.reduce((sum, line) => sum + line.quantity, 0),
      firstItem: row.lines[0]?.variant.product.name ?? '',
      lineCount: row.lines.length,
      total: money(row.total),
      methods: [...new Set(row.payments.map((payment) => payment.method))],
      customer: row.customer,
      priceList: row.priceList,
      createdAt: row.createdAt.toISOString(),
    };
  }

  private async people(ids: string[]) {
    const unique = [...new Set(ids)];
    if (unique.length === 0) {
      return new Map<string, { id: string; fullName: string }>();
    }
    const rows = await this.prisma.user.findMany({
      where: { id: { in: unique } },
      select: { id: true, fullName: true },
    });
    return new Map(rows.map((row) => [row.id, row]));
  }
}

/**
 * The customer's account around a sale: owed before, added on credit by this
 * bill, owed after. `null` when the sale kept no "before" (no customer, or
 * made before it was kept).
 */
function dueAround(
  before: Prisma.Decimal | null,
  payments: Array<{ method: string; amount: Prisma.Decimal }>,
): Sale['customerDue'] {
  if (before === null) {
    return null;
  }
  const thisBill = payments
    .filter((payment) => payment.method === 'CREDIT')
    .reduce((sum, payment) => sum.plus(payment.amount), new Prisma.Decimal(0));
  return { before: money(before), thisBill: money(thisBill), after: money(before.plus(thisBill)) };
}

/** What a cart needs a manager for, and its figures (`SalesService.assess`). */
export interface SaleAssessment {
  needs: ApprovalNeed[];
  figures: { gross: string; afterPromo: string; discount: string; total: string } | null;
  unitPrices: string[];
  credit: string | null;
  creditLimit: string | null;
  owed: string | null;
}

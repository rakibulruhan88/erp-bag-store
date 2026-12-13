import { Body, Controller, Get, HttpCode, Param, Post, Put, Query } from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  agingPageSchema,
  agingQuerySchema,
  collectPaymentSchema,
  createCustomerSchema,
  customerContextSchema,
  customerLedgerPageSchema,
  customerPageSchema,
  customerPaymentSchema,
  customerQuerySchema,
  customerSchema,
  paginationQuerySchema,
  PERMISSIONS,
  updateCustomerSchema,
  mergeCustomerSchema,
  voidCustomerPaymentSchema,
  type MergeCustomerInput,
  type AgingPage,
  type AgingQuery,
  type VoidCustomerPaymentInput,
  type AuthUser,
  type CollectPaymentInput,
  type CreateCustomerInput,
  type Customer,
  type CustomerContext,
  type CustomerLedgerPage,
  type CustomerPage,
  type CustomerPayment,
  type CustomerQuery,
  type PaginationQuery,
  type UpdateCustomerInput,
} from '@bag-erp/shared';
import { idParam } from '../../common/http/id-param.js';
import { responseSchema } from '../../common/openapi/zod-schema.js';
import {
  RequireGlobalPermissions,
  RequirePermissions,
  SecondStepIfSetUp,
} from '../auth/access.decorators.js';
import { CustomerPaymentsService } from './customer-payments.service.js';
import { CustomersService } from './customers.service.js';

/**
 * Customers belong to the whole business, so a role holding these anywhere
 * may use them; taking a payment is checked at the store it is taken in.
 */
@ApiTags('customers')
@Controller('customers')
export class CustomersController {
  constructor(
    private readonly customers: CustomersService,
    private readonly payments: CustomerPaymentsService,
  ) {}

  @RequirePermissions(PERMISSIONS.CUSTOMER_VIEW)
  @Get()
  @ApiOperation({ operationId: 'listCustomers', summary: 'Customers, with what each owes' })
  @ApiOkResponse({ schema: responseSchema(customerPageSchema) })
  list(@Query({ schema: customerQuerySchema }) query: CustomerQuery): Promise<CustomerPage> {
    return this.customers.list(query);
  }

  @RequirePermissions(PERMISSIONS.CUSTOMER_VIEW)
  @Get('aging')
  @ApiOperation({
    operationId: 'getCustomerAging',
    summary: 'What customers owe, split by how many days old it is',
  })
  @ApiOkResponse({ schema: responseSchema(agingPageSchema) })
  aging(@Query({ schema: agingQuerySchema }) query: AgingQuery): Promise<AgingPage> {
    return this.customers.aging(query);
  }

  @RequirePermissions(PERMISSIONS.CUSTOMER_VIEW)
  @Get('context')
  @ApiOperation({
    operationId: 'getCustomerContext',
    summary: 'Where you may take payments, and the shop name for reminders',
  })
  @ApiOkResponse({ schema: responseSchema(customerContextSchema) })
  context(@CurrentUser() actor: AuthUser): Promise<CustomerContext> {
    return this.customers.context(actor);
  }

  @RequirePermissions(PERMISSIONS.CUSTOMER_MANAGE)
  @Post()
  @HttpCode(200)
  @ApiOperation({ operationId: 'createCustomer', summary: 'Add a customer' })
  @ApiOkResponse({ schema: responseSchema(customerSchema) })
  create(
    @CurrentUser() actor: AuthUser,
    @Body({ schema: createCustomerSchema }) body: CreateCustomerInput,
  ): Promise<Customer> {
    return this.customers.create(actor, body);
  }

  @RequirePermissions(PERMISSIONS.CUSTOMER_VIEW)
  @Get(':id')
  @ApiOperation({ operationId: 'getCustomer', summary: 'A customer' })
  @ApiOkResponse({ schema: responseSchema(customerSchema) })
  get(@Param('id', { schema: idParam }) id: string): Promise<Customer> {
    return this.customers.get(id);
  }

  @RequirePermissions(PERMISSIONS.CUSTOMER_MANAGE)
  @Put(':id')
  @ApiOperation({ operationId: 'updateCustomer', summary: "Change a customer's details" })
  @ApiOkResponse({ schema: responseSchema(customerSchema) })
  update(
    @CurrentUser() actor: AuthUser,
    @Param('id', { schema: idParam }) id: string,
    @Body({ schema: updateCustomerSchema }) body: UpdateCustomerInput,
  ): Promise<Customer> {
    return this.customers.update(actor, id, body);
  }

  @RequirePermissions(PERMISSIONS.CUSTOMER_VIEW)
  @Get(':id/ledger')
  @ApiOperation({
    operationId: 'getCustomerLedger',
    summary: 'What a customer owes, entry by entry, newest first',
  })
  @ApiOkResponse({ schema: responseSchema(customerLedgerPageSchema) })
  ledger(
    @Param('id', { schema: idParam }) id: string,
    @Query({ schema: paginationQuerySchema }) query: PaginationQuery,
  ): Promise<CustomerLedgerPage> {
    return this.customers.ledgerOf(id, query);
  }

  @RequirePermissions(PERMISSIONS.CUSTOMER_COLLECT)
  @Post(':id/payments')
  @HttpCode(200)
  @ApiOperation({
    operationId: 'collectCustomerPayment',
    summary: 'Take a payment toward what a customer owes',
  })
  @ApiOkResponse({ schema: responseSchema(customerPaymentSchema) })
  collect(
    @CurrentUser() actor: AuthUser,
    @Param('id', { schema: idParam }) id: string,
    @Body({ schema: collectPaymentSchema }) body: CollectPaymentInput,
  ): Promise<CustomerPayment> {
    return this.payments.collect(actor, id, body);
  }

  @RequirePermissions(PERMISSIONS.CUSTOMER_VIEW)
  @Get('payments/:paymentId')
  @ApiOperation({ operationId: 'getCustomerPayment', summary: 'A payment from a customer' })
  @ApiOkResponse({ schema: responseSchema(customerPaymentSchema) })
  payment(@Param('paymentId', { schema: idParam }) id: string): Promise<CustomerPayment> {
    return this.payments.get(id);
  }

  /** Checked at the payment's own store; never by the person who took it. */
  @RequirePermissions(PERMISSIONS.CUSTOMER_PAYMENT_VOID)
  @SecondStepIfSetUp()
  @Post('payments/:paymentId/void')
  @HttpCode(200)
  @ApiOperation({ operationId: 'voidCustomerPayment', summary: 'Void a payment taken by mistake' })
  @ApiOkResponse({ schema: responseSchema(customerPaymentSchema) })
  voidPayment(
    @CurrentUser() actor: AuthUser,
    @Param('paymentId', { schema: idParam }) id: string,
    @Body({ schema: voidCustomerPaymentSchema }) body: VoidCustomerPaymentInput,
  ): Promise<CustomerPayment> {
    return this.payments.void(actor, id, body);
  }

  /** Customers belong to the whole business, so merging them does too. */
  @RequireGlobalPermissions(PERMISSIONS.CUSTOMER_MERGE)
  @SecondStepIfSetUp()
  @Post(':id/merge')
  @HttpCode(200)
  @ApiOperation({
    operationId: 'mergeCustomer',
    summary: 'Merge a duplicate record into this customer',
  })
  @ApiOkResponse({ schema: responseSchema(customerSchema) })
  merge(
    @CurrentUser() actor: AuthUser,
    @Param('id', { schema: idParam }) id: string,
    @Body({ schema: mergeCustomerSchema }) body: MergeCustomerInput,
  ): Promise<Customer> {
    return this.customers.merge(actor, id, body);
  }
}

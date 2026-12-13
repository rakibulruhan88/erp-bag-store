import { Body, Controller, Delete, Get, HttpCode, Param, Post, Put, Query } from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  connectSmsGatewaySchema,
  PERMISSIONS,
  remindCustomerSchema,
  saveSmsTemplateSchema,
  SMS_EVENTS,
  SMS_PROVIDERS,
  smsBalanceSchema,
  smsMessagePageSchema,
  smsMessageQuerySchema,
  smsMessageSchema,
  smsPreviewSchema,
  smsSettingsSchema,
  smsSetupSchema,
  smsTemplateListSchema,
  testSmsSchema,
  type AuthUser,
  type ConnectSmsGatewayInput,
  type RemindCustomerInput,
  type SaveSmsTemplateInput,
  type SmsBalance,
  type SmsEvent,
  type SmsMessage,
  type SmsMessagePage,
  type SmsMessageQuery,
  type SmsPreview,
  type SmsProvider,
  type SmsSettings,
  type SmsSetup,
  type SmsTemplateList,
  type TestSmsInput,
} from '@bag-erp/shared';
import { z } from 'zod';
import { idParam } from '../../common/http/id-param.js';
import { responseSchema } from '../../common/openapi/zod-schema.js';
import {
  RequireGlobalPermissions,
  RequirePermissions,
  SecondStepIfSetUp,
} from '../auth/access.decorators.js';
import { SmsService } from './sms.service.js';

const providerParam = z.enum(SMS_PROVIDERS);
const eventParam = z.enum(SMS_EVENTS);

/** SMS belongs to the whole business: setting it up needs the right everywhere. */
@ApiTags('sms')
@Controller('sms')
export class SmsController {
  constructor(private readonly sms: SmsService) {}

  @RequireGlobalPermissions(PERMISSIONS.SMS_MANAGE)
  @Get('setup')
  @ApiOperation({
    operationId: 'getSmsSetup',
    summary: 'SMS settings and which gateways have a key',
  })
  @ApiOkResponse({ schema: responseSchema(smsSetupSchema) })
  setup(): Promise<SmsSetup> {
    return this.sms.setup();
  }

  @RequireGlobalPermissions(PERMISSIONS.SMS_MANAGE)
  @SecondStepIfSetUp()
  @Put('settings')
  @ApiOperation({
    operationId: 'saveSmsSettings',
    summary: 'Switch SMS on or off, choose the gateway and sender ID',
  })
  @ApiOkResponse({ schema: responseSchema(smsSetupSchema) })
  saveSettings(
    @CurrentUser() actor: AuthUser,
    @Body({ schema: smsSettingsSchema }) body: SmsSettings,
  ): Promise<SmsSetup> {
    return this.sms.saveSettings(actor, body);
  }

  @RequireGlobalPermissions(PERMISSIONS.SMS_MANAGE)
  @SecondStepIfSetUp()
  @Put('gateways/:provider')
  @ApiOperation({
    operationId: 'connectSmsGateway',
    summary: "Check a gateway's API key and keep it",
  })
  @ApiOkResponse({ schema: responseSchema(smsSetupSchema) })
  connect(
    @CurrentUser() actor: AuthUser,
    @Param('provider', { schema: providerParam }) provider: SmsProvider,
    @Body({ schema: connectSmsGatewaySchema }) body: ConnectSmsGatewayInput,
  ): Promise<SmsSetup> {
    return this.sms.connect(actor, provider, body.apiKey);
  }

  @RequireGlobalPermissions(PERMISSIONS.SMS_MANAGE)
  @SecondStepIfSetUp()
  @Delete('gateways/:provider')
  @ApiOperation({ operationId: 'disconnectSmsGateway', summary: "Remove a gateway's API key" })
  @ApiOkResponse({ schema: responseSchema(smsSetupSchema) })
  disconnect(
    @CurrentUser() actor: AuthUser,
    @Param('provider', { schema: providerParam }) provider: SmsProvider,
  ): Promise<SmsSetup> {
    return this.sms.disconnect(actor, provider);
  }

  @RequireGlobalPermissions(PERMISSIONS.SMS_MANAGE)
  @Get('gateways/:provider/balance')
  @ApiOperation({ operationId: 'getSmsBalance', summary: "The gateway account's balance" })
  @ApiOkResponse({ schema: responseSchema(smsBalanceSchema) })
  balance(
    @Param('provider', { schema: providerParam }) provider: SmsProvider,
  ): Promise<SmsBalance> {
    return this.sms.balance(provider);
  }

  @RequireGlobalPermissions(PERMISSIONS.SMS_MANAGE)
  @Get('templates')
  @ApiOperation({ operationId: 'listSmsTemplates', summary: 'The text sent for each event' })
  @ApiOkResponse({ schema: responseSchema(smsTemplateListSchema) })
  templates(): Promise<SmsTemplateList> {
    return this.sms.templates();
  }

  @RequireGlobalPermissions(PERMISSIONS.SMS_MANAGE)
  @Put('templates/:event')
  @ApiOperation({ operationId: 'saveSmsTemplate', summary: 'Change the text for one event' })
  @ApiOkResponse({ schema: responseSchema(smsTemplateListSchema) })
  saveTemplate(
    @CurrentUser() actor: AuthUser,
    @Param('event', { schema: eventParam }) event: SmsEvent,
    @Body({ schema: saveSmsTemplateSchema }) body: SaveSmsTemplateInput,
  ): Promise<SmsTemplateList> {
    return this.sms.saveTemplate(actor, event, body);
  }

  @RequireGlobalPermissions(PERMISSIONS.SMS_MANAGE)
  @Post('test')
  @HttpCode(200)
  @ApiOperation({ operationId: 'sendTestSms', summary: 'Send a test SMS now' })
  @ApiOkResponse({ schema: responseSchema(smsMessageSchema) })
  test(
    @CurrentUser() actor: AuthUser,
    @Body({ schema: testSmsSchema }) body: TestSmsInput,
  ): Promise<SmsMessage> {
    return this.sms.test(actor, body.to, body.body);
  }

  @RequireGlobalPermissions(PERMISSIONS.SMS_MANAGE)
  @Get('messages')
  @ApiOperation({ operationId: 'listSmsMessages', summary: 'Every SMS, newest first' })
  @ApiOkResponse({ schema: responseSchema(smsMessagePageSchema) })
  messages(
    @Query({ schema: smsMessageQuerySchema }) query: SmsMessageQuery,
  ): Promise<SmsMessagePage> {
    return this.sms.messages(query);
  }

  @RequireGlobalPermissions(PERMISSIONS.SMS_MANAGE)
  @Get('messages/:id')
  @ApiOperation({ operationId: 'getSmsMessage', summary: 'One SMS and what the gateway said' })
  @ApiOkResponse({ schema: responseSchema(smsMessageSchema) })
  message(@Param('id', { schema: idParam }) id: string): Promise<SmsMessage> {
    return this.sms.message(id);
  }

  @RequireGlobalPermissions(PERMISSIONS.SMS_MANAGE)
  @Post('messages/:id/resend')
  @HttpCode(200)
  @ApiOperation({ operationId: 'resendSms', summary: 'Send the same text again' })
  @ApiOkResponse({ schema: responseSchema(smsMessageSchema) })
  resend(
    @CurrentUser() actor: AuthUser,
    @Param('id', { schema: idParam }) id: string,
  ): Promise<SmsMessage> {
    return this.sms.resend(actor, id);
  }
}

/** Reminding a customer of what they owe: for those who chase payments. */
@ApiTags('sms')
@Controller('customers')
export class CustomerReminderController {
  constructor(private readonly sms: SmsService) {}

  @RequirePermissions(PERMISSIONS.CUSTOMER_COLLECT)
  @Get(':id/reminder')
  @ApiOperation({
    operationId: 'previewCustomerReminder',
    summary: 'The reminder SMS this customer would get',
  })
  @ApiOkResponse({ schema: responseSchema(smsPreviewSchema) })
  async preview(@Param('id', { schema: idParam }) id: string): Promise<SmsPreview> {
    return { body: await this.sms.reminderText(id) };
  }

  @RequirePermissions(PERMISSIONS.CUSTOMER_COLLECT)
  @Post(':id/reminder')
  @HttpCode(200)
  @ApiOperation({
    operationId: 'remindCustomer',
    summary: 'Send a customer a reminder SMS of what they owe',
  })
  @ApiOkResponse({ schema: responseSchema(smsMessageSchema) })
  remind(
    @CurrentUser() actor: AuthUser,
    @Param('id', { schema: idParam }) id: string,
    @Body({ schema: remindCustomerSchema }) body: RemindCustomerInput,
  ): Promise<SmsMessage> {
    return this.sms.remind(actor, id, body.body);
  }
}

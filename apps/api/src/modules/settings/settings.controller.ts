import { Body, Controller, Get, Put, Query } from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  brandingSchema,
  brandingViewSchema,
  type Branding,
  type BrandingView,
  businessAppearanceSchema,
  type BusinessAppearance,
  businessProfileQuerySchema,
  businessProfileSchema,
  type BusinessProfileQuery,
  PERMISSIONS,
  controlSettingsSchema,
  salesSettingsSchema,
  type ControlSettings,
  type AuthUser,
  type BusinessProfile,
  type SalesSettings,
} from '@bag-erp/shared';
import { responseSchema } from '../../common/openapi/zod-schema.js';
import {
  AuthenticatedOnly,
  RequireGlobalPermissions,
  SecondStepIfSetUp,
} from '../auth/access.decorators.js';
import { SettingsService } from './settings.service.js';

const profileResponse = { schema: responseSchema(businessProfileSchema) };

@ApiTags('settings')
@Controller('settings')
export class SettingsController {
  constructor(private readonly settings: SettingsService) {}

  /** Everyone signed in reads it: it is printed on labels and receipts. */
  @AuthenticatedOnly()
  @Get('business')
  @ApiOperation({
    operationId: 'getBusinessProfile',
    summary: "The business's name and contacts, or as printed at one place",
  })
  @ApiOkResponse(profileResponse)
  business(
    @Query({ schema: businessProfileQuerySchema }) query: BusinessProfileQuery,
  ): Promise<BusinessProfile> {
    return this.settings.businessProfileAt(query.locationId);
  }

  @RequireGlobalPermissions(PERMISSIONS.SETTINGS_MANAGE)
  @SecondStepIfSetUp()
  @Put('business')
  @ApiOperation({ operationId: 'setBusinessProfile', summary: "Change the business's details" })
  @ApiOkResponse(profileResponse)
  setBusiness(
    @CurrentUser() actor: AuthUser,
    @Body({ schema: businessProfileSchema }) input: BusinessProfile,
  ): Promise<BusinessProfile> {
    return this.settings.setBusinessProfile(actor, input);
  }

  @RequireGlobalPermissions(PERMISSIONS.SETTINGS_MANAGE)
  @Get('branding')
  @ApiOperation({ operationId: 'getBranding', summary: "The business's logo and icon" })
  @ApiOkResponse({ schema: responseSchema(brandingViewSchema) })
  branding(): Promise<BrandingView> {
    return this.settings.brandingView();
  }

  @RequireGlobalPermissions(PERMISSIONS.SETTINGS_MANAGE)
  @SecondStepIfSetUp()
  @Put('branding')
  @ApiOperation({ operationId: 'setBranding', summary: "Change the business's logo and icon" })
  @ApiOkResponse({ schema: responseSchema(brandingViewSchema) })
  setBranding(
    @CurrentUser() actor: AuthUser,
    @Body({ schema: brandingSchema }) input: Branding,
  ): Promise<BrandingView> {
    return this.settings.setBranding(actor, input);
  }

  /** Read by every counter: the receipt's last line is printed from it. */
  @AuthenticatedOnly()
  @Get('sales')
  @ApiOperation({ operationId: 'getSalesSettings', summary: 'Rules for selling at the counter' })
  @ApiOkResponse({ schema: responseSchema(salesSettingsSchema) })
  sales(): Promise<SalesSettings> {
    return this.settings.salesSettings();
  }

  @RequireGlobalPermissions(PERMISSIONS.SETTINGS_MANAGE)
  @SecondStepIfSetUp()
  @Put('sales')
  @ApiOperation({ operationId: 'setSalesSettings', summary: 'Change the rules for selling' })
  @ApiOkResponse({ schema: responseSchema(salesSettingsSchema) })
  setSales(
    @CurrentUser() actor: AuthUser,
    @Body({ schema: salesSettingsSchema }) input: SalesSettings,
  ): Promise<SalesSettings> {
    return this.settings.setSalesSettings(actor, input);
  }

  /** Everyone signed in reads it: every screen is drawn in the business's look. */
  @AuthenticatedOnly()
  @Get('appearance')
  @ApiOperation({
    operationId: 'getAppearanceSettings',
    summary: "The business's colour theme, light or dark, lock and festival theme",
  })
  @ApiOkResponse({ schema: responseSchema(businessAppearanceSchema) })
  appearance(): Promise<BusinessAppearance> {
    return this.settings.appearance();
  }

  @RequireGlobalPermissions(PERMISSIONS.SETTINGS_MANAGE)
  @SecondStepIfSetUp()
  @Put('appearance')
  @ApiOperation({ operationId: 'setAppearanceSettings', summary: "Change the business's look" })
  @ApiOkResponse({ schema: responseSchema(businessAppearanceSchema) })
  setAppearance(
    @CurrentUser() actor: AuthUser,
    @Body({ schema: businessAppearanceSchema }) input: BusinessAppearance,
  ): Promise<BusinessAppearance> {
    return this.settings.setAppearance(actor, input);
  }

  @RequireGlobalPermissions(PERMISSIONS.SETTINGS_MANAGE)
  @Get('controls')
  @ApiOperation({ operationId: 'getControlSettings', summary: 'How strictly work is checked' })
  @ApiOkResponse({ schema: responseSchema(controlSettingsSchema) })
  controls(): Promise<ControlSettings> {
    return this.settings.controlSettings();
  }

  @RequireGlobalPermissions(PERMISSIONS.SETTINGS_MANAGE)
  @SecondStepIfSetUp()
  @Put('controls')
  @ApiOperation({
    operationId: 'setControlSettings',
    summary: 'Change how strictly work is checked',
  })
  @ApiOkResponse({ schema: responseSchema(controlSettingsSchema) })
  setControls(
    @CurrentUser() actor: AuthUser,
    @Body({ schema: controlSettingsSchema }) input: ControlSettings,
  ): Promise<ControlSettings> {
    return this.settings.setControlSettings(actor, input);
  }
}

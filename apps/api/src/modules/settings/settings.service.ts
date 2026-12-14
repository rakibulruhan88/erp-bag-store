import { Injectable } from '@nestjs/common';
import {
  businessProfileSchema,
  controlSettingsSchema,
  DEFAULT_CONTROL_SETTINGS,
  OWNER_ROLE_KEY,
  type ControlSettings,
  DEFAULT_SALES_SETTINGS,
  DEFAULT_SMS_SETTINGS,
  smsSettingsSchema,
  type SmsSettings,
  EMPTY_BUSINESS_PROFILE,
  salesSettingsSchema,
  type AuthUser,
  type BusinessProfile,
  type SalesSettings,
} from '@bag-erp/shared';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AuditService } from '../audit/audit.service.js';

const BUSINESS_PROFILE = 'business.profile';
const SALES = 'sales.rules';
const SMS = 'sms.settings';
const CONTROLS = 'controls';

/** The business's own details and rules, kept in the `settings` table. */
@Injectable()
export class SettingsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async businessProfile(): Promise<BusinessProfile> {
    const row = await this.prisma.setting.findUnique({ where: { key: BUSINESS_PROFILE } });
    // A stored value that no longer fits the schema reads as empty rather than failing.
    const parsed = businessProfileSchema.safeParse(row?.value);
    return parsed.success ? parsed.data : EMPTY_BUSINESS_PROFILE;
  }

  async setBusinessProfile(actor: AuthUser, input: BusinessProfile): Promise<BusinessProfile> {
    const before = await this.businessProfile();
    await this.prisma.$transaction(async (tx) => {
      await tx.setting.upsert({
        where: { key: BUSINESS_PROFILE },
        create: { key: BUSINESS_PROFILE, value: input },
        update: { value: input },
      });
      await this.audit.record(
        {
          action: 'settings.business_profile',
          actorUserId: actor.id,
          entityType: 'setting',
          before,
          after: input,
        },
        tx,
      );
    });
    return input;
  }

  async salesSettings(): Promise<SalesSettings> {
    const row = await this.prisma.setting.findUnique({ where: { key: SALES } });
    const parsed = salesSettingsSchema.safeParse(row?.value);
    return parsed.success ? parsed.data : DEFAULT_SALES_SETTINGS;
  }

  async setSalesSettings(actor: AuthUser, input: SalesSettings): Promise<SalesSettings> {
    const before = await this.salesSettings();
    await this.prisma.$transaction(async (tx) => {
      await tx.setting.upsert({
        where: { key: SALES },
        create: { key: SALES, value: input },
        update: { value: input },
      });
      await this.audit.record(
        {
          action: 'settings.sales',
          actorUserId: actor.id,
          entityType: 'setting',
          before,
          after: input,
        },
        tx,
      );
    });
    return input;
  }

  async smsSettings(): Promise<SmsSettings> {
    const row = await this.prisma.setting.findUnique({ where: { key: SMS } });
    const parsed = smsSettingsSchema.safeParse(row?.value);
    return parsed.success ? parsed.data : DEFAULT_SMS_SETTINGS;
  }

  async setSmsSettings(actor: AuthUser, input: SmsSettings): Promise<SmsSettings> {
    const before = await this.smsSettings();
    await this.prisma.$transaction(async (tx) => {
      await tx.setting.upsert({
        where: { key: SMS },
        create: { key: SMS, value: input },
        update: { value: input },
      });
      await this.audit.record(
        {
          action: 'settings.sms',
          actorUserId: actor.id,
          entityType: 'setting',
          before,
          after: input,
        },
        tx,
      );
    });
    return input;
  }

  async controlSettings(): Promise<ControlSettings> {
    const row = await this.prisma.setting.findUnique({ where: { key: CONTROLS } });
    const parsed = controlSettingsSchema.safeParse(row?.value);
    return parsed.success ? parsed.data : DEFAULT_CONTROL_SETTINGS;
  }

  async setControlSettings(actor: AuthUser, input: ControlSettings): Promise<ControlSettings> {
    const before = await this.controlSettings();
    await this.prisma.$transaction(async (tx) => {
      await tx.setting.upsert({
        where: { key: CONTROLS },
        create: { key: CONTROLS, value: input },
        update: { value: input },
      });
      await this.audit.record(
        {
          action: 'settings.controls',
          actorUserId: actor.id,
          entityType: 'setting',
          before,
          after: input,
        },
        tx,
      );
    });
    return input;
  }

  /**
   * Whether this person may decide their own work where a second person is
   * normally needed: only an owner, and only while the business allows it.
   */
  async maySelfApprove(actor: AuthUser): Promise<boolean> {
    const owner = actor.grants.some((grant) => grant.role.key === OWNER_ROLE_KEY);
    return owner && (await this.controlSettings()).ownerSelfApproval;
  }
}

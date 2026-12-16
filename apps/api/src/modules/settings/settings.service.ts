import { HttpStatus, Injectable } from '@nestjs/common';
import {
  brandingSchema,
  DEFAULT_BRANDING,
  type Branding,
  type BrandingView,
  type PublicBranding,
  businessAppearanceSchema,
  DEFAULT_BUSINESS_APPEARANCE,
  type BusinessAppearance,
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
import { rejection } from '../../common/errors/reject.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AuditService } from '../audit/audit.service.js';
import { MEDIA_SELECT, presentMedia } from '../media/media.presenter.js';

const BUSINESS_PROFILE = 'business.profile';
const SALES = 'sales.rules';
const SMS = 'sms.settings';
const CONTROLS = 'controls';
const APPEARANCE = 'appearance';
const BRANDING = 'business.branding';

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

  /**
   * The details printed at one place: its own phone and address when it has
   * them, else the business's. The name is always the business's.
   */
  async businessProfileAt(locationId: string | null | undefined): Promise<BusinessProfile> {
    const [profile, place] = await Promise.all([
      this.businessProfile(),
      locationId
        ? this.prisma.location.findUnique({
            where: { id: locationId },
            select: { phone: true, address: true },
          })
        : Promise.resolve(null),
    ]);
    return {
      name: profile.name,
      phone: place?.phone ?? profile.phone,
      address: place?.address ?? profile.address,
    };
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

  async appearance(): Promise<BusinessAppearance> {
    const row = await this.prisma.setting.findUnique({ where: { key: APPEARANCE } });
    const parsed = businessAppearanceSchema.safeParse(row?.value);
    return parsed.success ? parsed.data : DEFAULT_BUSINESS_APPEARANCE;
  }

  async setAppearance(actor: AuthUser, input: BusinessAppearance): Promise<BusinessAppearance> {
    const before = await this.appearance();
    await this.prisma.$transaction(async (tx) => {
      await tx.setting.upsert({
        where: { key: APPEARANCE },
        create: { key: APPEARANCE, value: input },
        update: { value: input },
      });
      await this.audit.record(
        {
          action: 'settings.appearance',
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

  async branding(): Promise<Branding> {
    const row = await this.prisma.setting.findUnique({ where: { key: BRANDING } });
    const parsed = brandingSchema.safeParse(row?.value);
    return parsed.success ? parsed.data : DEFAULT_BRANDING;
  }

  /** The branding with its pictures, for the settings page. */
  async brandingView(): Promise<BrandingView> {
    const { logoId, iconId } = await this.branding();
    const ids = [logoId, iconId].filter((id): id is string => id !== null);
    const rows = ids.length
      ? await this.prisma.mediaFile.findMany({
          where: { id: { in: ids } },
          select: { ...MEDIA_SELECT, id: true },
        })
      : [];
    const pick = (id: string | null) => {
      const row = rows.find((item) => item.id === id);
      return row ? presentMedia(row) : null;
    };
    return { logo: pick(logoId), icon: pick(iconId) };
  }

  /** The name and pictures anyone may see, the sign-in page included. */
  async publicBranding(): Promise<PublicBranding> {
    const [profile, branding] = await Promise.all([this.businessProfile(), this.branding()]);
    return { name: profile.name, ...branding };
  }

  async setBranding(actor: AuthUser, input: Branding): Promise<BrandingView> {
    const ids = [input.logoId, input.iconId].filter((id): id is string => id !== null);
    const pictures = await this.prisma.mediaFile.count({
      where: { id: { in: ids }, kind: 'IMAGE' },
    });
    if (pictures !== new Set(ids).size) {
      throw rejection(
        HttpStatus.BAD_REQUEST,
        'MEDIA_NOT_FOUND',
        'The chosen picture does not exist',
      );
    }
    const before = await this.branding();
    await this.prisma.$transaction(async (tx) => {
      await tx.setting.upsert({
        where: { key: BRANDING },
        create: { key: BRANDING, value: input },
        update: { value: input },
      });
      await this.audit.record(
        {
          action: 'settings.branding',
          actorUserId: actor.id,
          entityType: 'setting',
          before,
          after: input,
        },
        tx,
      );
    });
    return this.brandingView();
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

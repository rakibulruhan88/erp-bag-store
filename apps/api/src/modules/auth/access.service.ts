import { Injectable } from '@nestjs/common';
import {
  ALL_PERMISSIONS,
  isLocale,
  isPermission,
  OWNER_ROLE_KEY,
  DEFAULT_LOCALE,
  colorModeSchema,
  fontScaleSchema,
  themeNameSchema,
  type AuthUser,
  type UserAppearance,
} from '@bag-erp/shared';
import { PrismaService } from '../../prisma/prisma.service.js';

/** Loads users as the rest of the application sees them: never with a password hash. */
@Injectable()
export class AccessService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * The user with their roles, or `null` if they don't exist or were
   * deactivated. `verified`: the session gave the second-step code.
   */
  async findActiveUser(id: string, verified = false): Promise<AuthUser | null> {
    const [row, authenticator] = await Promise.all([this.findRow(id), this.findAuthenticator(id)]);
    if (!row) {
      return null;
    }

    return {
      id: row.id,
      username: row.username,
      fullName: row.fullName,
      locale: isLocale(row.locale) ? row.locale : DEFAULT_LOCALE,
      appearance: appearanceOf(row),
      mustChangePassword: row.mustChangePassword,
      mfa: {
        required: row.roles.some(({ role }) => role.requiresMfa),
        enrolled: authenticator?.confirmed ?? false,
        verified,
      },
      grants: row.roles
        // A role at a closed location gives nothing.
        .filter(({ location }) => location === null || location.isActive)
        .map(({ role, location }) => ({
          role: { key: role.key, name: role.name },
          location: location && { id: location.id, code: location.code, name: location.name },
          permissions:
            role.key === OWNER_ROLE_KEY
              ? [...ALL_PERMISSIONS]
              : // A name no longer known to the code grants nothing.
                role.permissions.map(({ permission }) => permission).filter(isPermission),
        })),
    };
  }

  private findAuthenticator(userId: string) {
    return this.prisma.mfaAuthenticator.findUnique({
      where: { userId },
      select: { confirmed: true },
    });
  }

  private findRow(id: string) {
    return this.prisma.user.findFirst({
      where: { id, isActive: true },
      select: {
        id: true,
        username: true,
        fullName: true,
        locale: true,
        theme: true,
        colorMode: true,
        fontScale: true,
        mustChangePassword: true,
        roles: {
          select: {
            location: { select: { id: true, code: true, name: true, isActive: true } },
            role: {
              select: {
                key: true,
                name: true,
                requiresMfa: true,
                permissions: { select: { permission: true } },
              },
            },
          },
        },
      },
    });
  }
}

/** A stored value the code no longer knows (a theme since removed) reads as "use the default". */
function appearanceOf(row: {
  theme: string | null;
  colorMode: string | null;
  fontScale: number | null;
}): UserAppearance {
  return {
    theme: themeNameSchema.safeParse(row.theme).data ?? null,
    colorMode: colorModeSchema.safeParse(row.colorMode).data ?? null,
    fontScale: fontScaleSchema.safeParse(row.fontScale).data ?? null,
  };
}

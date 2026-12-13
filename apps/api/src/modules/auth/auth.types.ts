import type { AuthUser } from '@bag-erp/shared';

// Tells @nestjs/authentication what a signed-in user is, so @CurrentUser()
// and AuthenticationContext are typed everywhere.
declare module '@nestjs/authentication' {
  interface AuthenticationTypes {
    user: AuthUser;
  }
}

export type { AuthUser };

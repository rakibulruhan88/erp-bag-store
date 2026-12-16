'use client';

import {
  brandInitials,
  brandLogoUrl,
  DEFAULT_BRANDING,
  type PublicBranding,
} from '@bag-erp/shared';
import { useTranslations } from 'next-intl';
import { createContext, useContext } from 'react';
import { cn } from '@/lib/cn';

const BrandContext = createContext<PublicBranding>({ name: '', ...DEFAULT_BRANDING });

/** The business's name and pictures for every screen, read once by the root layout. */
export function BrandProvider({
  branding,
  children,
}: {
  branding: PublicBranding;
  children: React.ReactNode;
}) {
  return <BrandContext.Provider value={branding}>{children}</BrandContext.Provider>;
}

export function useBrand(): PublicBranding {
  return useContext(BrandContext);
}

/** The business's name, or the software's own until the owner sets one. */
export function useBrandName(): string {
  const t = useTranslations('app');
  return useBrand().name || t('name');
}

/**
 * The business's mark: its logo on a light plate (logos are drawn for a light
 * background), or its initials when there is no logo yet.
 */
export function BrandMark({
  className,
  tone = 'card',
}: {
  className?: string;
  /** On the black top bar the initials are light on dark; elsewhere, accent. */
  tone?: 'topbar' | 'card';
}) {
  const { logoId } = useBrand();
  const name = useBrandName();

  if (logoId) {
    return (
      <span
        aria-hidden
        className={cn(
          'flex shrink-0 items-center justify-center overflow-hidden rounded-md bg-topbar-foreground p-0.5',
          className,
        )}
      >
        {/* Served by the API to anyone, small and already sized by the owner. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={brandLogoUrl(logoId)} alt="" className="size-full object-contain" />
      </span>
    );
  }

  return (
    <span
      aria-hidden
      className={cn(
        'flex shrink-0 items-center justify-center rounded-md text-xs font-bold',
        tone === 'topbar' ? 'bg-topbar-foreground text-topbar' : 'bg-accent text-accent-foreground',
        className,
      )}
    >
      {brandInitials(name)}
    </span>
  );
}

/** The logo as printed on receipts and invoices; nothing when there is none. */
export function PrintedLogo({ className }: { className?: string }) {
  const { logoId } = useBrand();
  if (!logoId) {
    return null;
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={brandLogoUrl(logoId)} alt="" className={cn('object-contain', className)} />
  );
}

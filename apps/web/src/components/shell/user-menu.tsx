'use client';

import type { AuthUser } from '@bag-erp/shared';
import { KeyRound, LogOut, Palette, ShieldCheck } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { DropdownMenu as Primitive } from 'radix-ui';
import { useTransition } from 'react';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { browserApi } from '@/lib/browser-api';
import { cn } from '@/lib/cn';
import { roleLabel } from '@/lib/labels';

const ITEM_CLASS =
  'flex w-full cursor-default items-center gap-2.5 rounded-md px-2.5 py-2.5 outline-none md:py-1.5 select-none transition-colors duration-100 data-[highlighted]:bg-surface-muted';

function initialsOf(name: string): string {
  const words = name.trim().split(/\s+/);
  return [words[0], words.length > 1 ? words.at(-1) : undefined]
    .map((word) => word?.[0]?.toUpperCase() ?? '')
    .join('');
}

export function UserMenu({
  user,
  showName = false,
}: {
  user: AuthUser;
  /** Writes the name beside the initials at any width. */
  showName?: boolean;
}) {
  const t = useTranslations();
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  function signOut() {
    startTransition(async () => {
      await browserApi.POST('/api/v1/auth/sign-out');
      router.replace('/login');
      router.refresh();
    });
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={t('userMenu.label')}
        disabled={pending}
        className="ml-1 flex h-11 items-center gap-2 rounded-md px-1 md:h-9 md:pr-2 text-control font-medium text-topbar-foreground transition-colors duration-150 ease-standard hover:bg-topbar-hover data-[state=open]:bg-topbar-hover disabled:opacity-60"
      >
        <span
          aria-hidden
          className="flex size-8 items-center justify-center rounded-full bg-topbar-hover text-xs font-semibold md:size-7 text-topbar-foreground"
        >
          {initialsOf(user.fullName)}
        </span>
        <span className={cn('max-w-40 truncate', !showName && 'hidden lg:block')}>
          {user.fullName}
        </span>
      </DropdownMenuTrigger>
      <DropdownMenuContent className="w-60">
        <div className="px-2 py-1.5">
          <p className="truncate font-semibold">{user.fullName}</p>
          <p className="truncate text-xs text-muted-foreground">{user.username}</p>
        </div>
        <ul className="mx-2 border-t border-border py-1.5 text-xs text-muted-foreground">
          {user.grants.map((grant) => (
            <li
              key={`${grant.role.key}:${grant.location?.id ?? 'all'}`}
              className="flex justify-between gap-3 py-0.5"
            >
              <span className="truncate">{roleLabel(t, grant.role)}</span>
              <span className="shrink-0">{grant.location?.name ?? t('userMenu.allLocations')}</span>
            </li>
          ))}
        </ul>
        <div className="mx-2 mb-1 border-t border-border" />
        <div>
          <Primitive.Item asChild className={ITEM_CLASS}>
            <Link href="/account/appearance">
              <Palette className="size-4 text-muted-foreground" aria-hidden />
              {t('userMenu.appearance')}
            </Link>
          </Primitive.Item>
          <Primitive.Item asChild className={ITEM_CLASS}>
            <Link href="/account/security">
              <ShieldCheck className="size-4 text-muted-foreground" aria-hidden />
              {t('userMenu.security')}
            </Link>
          </Primitive.Item>
          <Primitive.Item asChild className={ITEM_CLASS}>
            <Link href="/change-password">
              <KeyRound className="size-4 text-muted-foreground" aria-hidden />
              {t('userMenu.changePassword')}
            </Link>
          </Primitive.Item>
          <Primitive.Item className={ITEM_CLASS} onSelect={signOut}>
            <LogOut className="size-4 text-muted-foreground" aria-hidden />
            {t('auth.signOut')}
          </Primitive.Item>
        </div>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

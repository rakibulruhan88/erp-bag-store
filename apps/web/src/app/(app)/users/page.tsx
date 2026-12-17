import { hasPermission, PERMISSIONS, USER_STATUSES } from '@bag-erp/shared';
import { Plus, Search, Users } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { getFormatter, getTranslations } from 'next-intl/server';
import { AccessDenied } from '@/components/ui/access-denied';
import { Button } from '@/components/ui/button';
import { ButtonLink } from '@/components/ui/button-link';
import { Card, CardNotice } from '@/components/ui/card';
import { FilterForm } from '@/components/ui/filter-form';
import { Input } from '@/components/ui/input';
import { PageHeader } from '@/components/ui/page-header';
import { Pagination } from '@/components/ui/pagination';
import { Select } from '@/components/ui/select';
import { Table, TableHead, Td, Th, Tr } from '@/components/ui/table';
import { UserStatus } from '@/features/users/user-status';
import { serverApi } from '@/lib/api';
import { roleLabel } from '@/lib/labels';
import { requireUser } from '@/lib/session';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('users');
  return { title: t('title') };
}

type Status = (typeof USER_STATUSES)[number];

export default async function UsersPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string; search?: string; status?: string }>;
}) {
  const [t, format, me, params] = await Promise.all([
    getTranslations(),
    getFormatter(),
    requireUser(),
    searchParams,
  ]);
  if (!hasPermission(me, PERMISSIONS.USER_VIEW)) {
    return <AccessDenied />;
  }

  const search = params.search?.trim() || undefined;
  const status: Status = USER_STATUSES.find((value) => value === params.status) ?? 'all';
  const page = Math.max(1, Number.parseInt(params.page ?? '1', 10) || 1);

  const api = await serverApi();
  const { data } = await api.GET('/api/v1/users', {
    params: { query: { page, search, status } },
  });
  const users = data?.items ?? [];

  return (
    <>
      <PageHeader
        title={t('users.title')}
        subtitle={t('users.subtitle')}
        actions={
          hasPermission(me, PERMISSIONS.USER_MANAGE) ? (
            <ButtonLink href="/users/new" variant="primary">
              <Plus aria-hidden />
              {t('users.new')}
            </ButtonLink>
          ) : null
        }
      />

      <Card className="overflow-hidden">
        <FilterForm action="/users" className="p-3">
          <div className="relative min-w-52 flex-1">
            <Search
              className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden
            />
            <Input
              type="search"
              name="search"
              defaultValue={search}
              placeholder={t('users.searchPlaceholder')}
              aria-label={t('common.search')}
              className="pl-8"
            />
          </div>
          <Select
            name="status"
            defaultValue={status}
            aria-label={t('users.status')}
            className="w-36"
          >
            <option value="all">{t('users.statusAll')}</option>
            <option value="active">{t('users.statusActive')}</option>
            <option value="inactive">{t('users.statusInactive')}</option>
          </Select>
          <Button type="submit">{t('common.filter')}</Button>
        </FilterForm>

        {users.length > 0 ? (
          <Table>
            <TableHead>
              <Th>{t('users.name')}</Th>
              <Th>{t('users.roles')}</Th>
              <Th>{t('users.status')}</Th>
              <Th>{t('users.lastLogin')}</Th>
            </TableHead>
            <tbody>
              {users.map((user) => (
                <Tr key={user.id} className="transition-colors duration-150 hover:bg-surface-muted">
                  <Td>
                    <Link href={`/users/${user.id}`} className="font-medium hover:underline">
                      {user.fullName}
                    </Link>
                    <span lang="en" className="block text-xs text-muted-foreground">
                      {user.username}
                    </span>
                  </Td>
                  <Td>
                    <ul className="space-y-0.5">
                      {user.roles.map(({ role, location }) => (
                        <li key={`${role.id}:${location?.id ?? 'all'}`}>
                          {roleLabel(t, role)}
                          <span className="text-muted-foreground">
                            {' · '}
                            {location?.name ?? t('users.allLocations')}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </Td>
                  <Td>
                    <UserStatus user={user} />
                  </Td>
                  <Td className="whitespace-nowrap text-muted-foreground tabular-nums">
                    {user.lastLoginAt
                      ? format.dateTime(new Date(user.lastLoginAt), {
                          dateStyle: 'medium',
                          timeStyle: 'short',
                        })
                      : t('common.never')}
                  </Td>
                </Tr>
              ))}
            </tbody>
          </Table>
        ) : (
          <div className="border-t border-border">
            <CardNotice flat icon={<Users aria-hidden />} title={t('users.emptyTitle')}>
              {t('users.emptyBody')}
            </CardNotice>
          </div>
        )}

        {data ? (
          <Pagination
            meta={data.meta}
            path="/users"
            params={{ search, status: status === 'all' ? undefined : status }}
          />
        ) : null}
      </Card>
    </>
  );
}

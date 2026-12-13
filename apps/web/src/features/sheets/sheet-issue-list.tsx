'use client';

import type { ImportIssue } from '@bag-erp/shared';
import { CircleAlert } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { Table, TableHead, Td, Th, Tr } from '@/components/ui/table';
import { formatNumber } from '@/lib/format';

/** Everything wrong with a sheet, by row, as the spreadsheet numbers them. */
export function SheetIssueList({ issues, total }: { issues: ImportIssue[]; total: number }) {
  const t = useTranslations('productImport');
  const locale = useLocale();
  const n = (value: number) => formatNumber(value, locale);
  return (
    <div className="space-y-2">
      <p className="flex gap-2 text-danger">
        <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
        <span>
          {t('issuesTitle', { count: n(total) })}{' '}
          {total > issues.length ? t('issuesMore', { shown: n(issues.length) }) : null}
        </span>
      </p>
      <div className="max-h-80 overflow-y-auto rounded-md border border-border">
        <Table>
          <TableHead>
            <Th className="w-0 text-right">{t('row')}</Th>
            <Th>{t('column')}</Th>
            <Th>{t('problem')}</Th>
          </TableHead>
          <tbody>
            {issues.map((issue, index) => (
              <Tr key={`${issue.row}-${issue.column}-${index}`}>
                <Td className="text-right tabular-nums">{n(issue.row)}</Td>
                <Td className="whitespace-nowrap">{issue.column ?? '—'}</Td>
                <Td>
                  {t(`issue.${issue.issue}`)}
                  {issue.value ? (
                    <span className="block truncate text-xs text-muted-foreground">
                      “{issue.value}”
                    </span>
                  ) : null}
                </Td>
              </Tr>
            ))}
          </tbody>
        </Table>
      </div>
    </div>
  );
}

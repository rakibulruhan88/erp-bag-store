import {
  Children,
  cloneElement,
  Fragment,
  isValidElement,
  type ComponentProps,
  type ReactNode,
} from 'react';
import { cn } from '@/lib/cn';

type WithChildren = { children?: ReactNode };

const childrenOf = (node: ReactNode): ReactNode[] =>
  Children.toArray(node).flatMap((child) =>
    isValidElement<WithChildren>(child) && child.type === Fragment
      ? childrenOf(child.props.children).map((inner) =>
          // Keys are only unique inside their own fragment.
          isValidElement(inner) ? cloneElement(inner, { key: `${child.key}${inner.key}` }) : inner,
        )
      : [child],
  );

/** The words in a heading, without any button or icon that sits in it. */
const textOf = (node: ReactNode): string =>
  childrenOf(node)
    .map((child) => {
      if (typeof child === 'string' || typeof child === 'number') {
        return String(child);
      }
      return isValidElement<WithChildren>(child) ? textOf(child.props.children) : '';
    })
    .join('')
    .trim();

const headingsIn = (nodes: ReactNode[]): string[] => {
  for (const node of nodes) {
    if (isValidElement<WithChildren>(node) && node.type === TableHead) {
      return childrenOf(node.props.children).flatMap((th) =>
        isValidElement<ComponentProps<'th'>>(th)
          ? Array.from({ length: th.props.colSpan ?? 1 }, () => textOf(th.props.children))
          : [],
      );
    }
  }
  return [];
};

/** Writes each column's name into its cells, for the phone layout. */
function named(node: ReactNode, headings: string[]): ReactNode {
  if (!isValidElement<WithChildren>(node)) {
    return node;
  }
  if (node.type === 'tbody' || node.type === 'tfoot' || node.type === Fragment) {
    return cloneElement(
      node,
      undefined,
      Children.map(node.props.children, (child) => named(child, headings)),
    );
  }
  if (node.type !== Tr) {
    return node;
  }
  let column = 0;
  const cells = childrenOf(node.props.children).map((cell) => {
    if (!isValidElement<ComponentProps<typeof Td>>(cell)) {
      return cell;
    }
    const label = headings[column] ?? '';
    const span = cell.props.colSpan ?? 1;
    const first = column === 0;
    column += span;
    return cell.type === Td && !first && span === 1 && cell.props.label === undefined
      ? cloneElement(cell, { label })
      : cell;
  });
  return cloneElement(node, undefined, cells);
}

/**
 * A table on a computer; on a phone, a list of short entries with every
 * column's name beside its value, so nothing is off to the side. `stack={false}`
 * keeps the columns, for a page that folds its own rows.
 */
export function Table({
  className,
  children,
  stack = true,
  ...props
}: ComponentProps<'table'> & { stack?: boolean }) {
  const parts = Children.toArray(children);
  const headings = stack ? headingsIn(parts) : [];
  return (
    <div className="slide-x">
      <table className={cn('w-full text-left', stack && 'stack-table', className)} {...props}>
        {stack ? Children.map(children, (child) => named(child, headings)) : children}
      </table>
    </div>
  );
}

export function TableHead({ children }: { children: ReactNode }) {
  return (
    <thead>
      <tr className="border-y border-border text-xs text-muted-foreground first:border-t-0">
        {children}
      </tr>
    </thead>
  );
}

export function Th({ className, ...props }: ComponentProps<'th'>) {
  return (
    <th
      scope="col"
      className={cn(
        'px-3 py-2.5 font-medium first:pl-4 last:pr-4 xl:px-4 whitespace-nowrap',
        className,
      )}
      {...props}
    />
  );
}

export function Tr({ className, ...props }: ComponentProps<'tr'>) {
  return <tr className={cn('border-b border-border last:border-b-0', className)} {...props} />;
}

export function Td({
  className,
  label,
  children,
  ...props
}: ComponentProps<'td'> & {
  /** The column's name, shown above the value on a phone. `Table` fills it in. */
  label?: string;
}) {
  return (
    <td
      className={cn('px-3 py-3 align-top first:pl-4 last:pr-4 xl:px-4', className)}
      data-plain={label === '' ? '' : undefined}
      {...props}
    >
      {label && children !== null && children !== undefined && children !== false ? (
        <span className="mb-0.5 block text-xs font-normal text-muted-foreground md:hidden">
          {label}
        </span>
      ) : null}
      {children}
    </td>
  );
}

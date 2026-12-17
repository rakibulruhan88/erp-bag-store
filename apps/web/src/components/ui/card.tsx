import type { ComponentProps } from 'react';
import { cn } from '@/lib/cn';

/** The white surface every block of content sits on. */
export function Card({ className, ...props }: ComponentProps<'div'>) {
  return <div className={cn('rounded-lg bg-surface shadow-card', className)} {...props} />;
}

/** A centred message for an empty, denied or not-yet-ready state. */
export function CardNotice({
  icon,
  title,
  children,
  action,
  flat = false,
}: {
  icon: React.ReactNode;
  title: string;
  children: React.ReactNode;
  /** What to do about the emptiness, such as a button that adds the first item. */
  action?: React.ReactNode;
  /** Inside another card: no surface or shadow of its own. */
  flat?: boolean;
}) {
  const Wrapper = flat ? 'div' : Card;
  return (
    <Wrapper className="flex flex-col items-center px-6 py-12 text-center">
      <span className="flex size-11 items-center justify-center rounded-lg bg-surface-muted text-muted-foreground [&_svg]:size-5">
        {icon}
      </span>
      <h2 className="mt-3 text-base font-semibold">{title}</h2>
      <p className="mt-1 max-w-sm text-muted-foreground">{children}</p>
      {action ? <div className="mt-4">{action}</div> : null}
    </Wrapper>
  );
}

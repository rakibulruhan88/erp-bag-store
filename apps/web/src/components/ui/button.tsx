import { cva, type VariantProps } from 'class-variance-authority';
import type { ComponentProps } from 'react';
import { cn } from '@/lib/cn';

// Every size is a full finger tall on a phone and compact on a computer.
export const buttonVariants = cva(
  'inline-flex shrink-0 items-center justify-center gap-2 rounded-md font-medium whitespace-nowrap transition-[color,background-color,scale] duration-150 ease-standard select-none active:scale-98 disabled:pointer-events-none disabled:opacity-45 [&_svg]:size-4.5 [&_svg]:shrink-0',
  {
    variants: {
      variant: {
        primary: 'bg-accent text-accent-foreground shadow-button-primary hover:bg-accent-hover',
        secondary: 'bg-surface text-foreground shadow-button hover:bg-surface-hover',
        danger: 'bg-critical text-white hover:bg-critical-hover',
        ghost: 'text-muted-foreground hover:bg-foreground/5 hover:text-foreground',
        // On the dark frame.
        topbar: 'text-topbar-foreground hover:bg-topbar-hover',
      },
      size: {
        sm: 'h-10 px-3 text-control md:h-8',
        md: 'h-11 px-4 text-control md:h-9 md:px-3.5',
        lg: 'h-12 px-5 text-control md:h-10',
        icon: 'size-11 md:size-9',
      },
    },
    defaultVariants: { variant: 'secondary', size: 'md' },
  },
);

type ButtonProps = ComponentProps<'button'> & VariantProps<typeof buttonVariants>;

export function Button({ className, variant, size, type = 'button', ...props }: ButtonProps) {
  return (
    <button type={type} className={cn(buttonVariants({ variant, size }), className)} {...props} />
  );
}

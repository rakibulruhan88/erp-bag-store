import { cva, type VariantProps } from 'class-variance-authority';
import type { ComponentProps } from 'react';
import { cn } from '@/lib/cn';

// Hover changes colour only: no added shadow, lift or scale anywhere in the
// product. The bevel on primary and secondary buttons is their resting shape.
export const buttonVariants = cva(
  'inline-flex shrink-0 items-center justify-center gap-1.5 rounded-md font-medium whitespace-nowrap transition-colors duration-150 ease-standard select-none disabled:pointer-events-none disabled:opacity-50 [&_svg]:size-4 [&_svg]:shrink-0',
  {
    variants: {
      variant: {
        primary:
          'bg-accent text-accent-foreground shadow-button-primary hover:bg-accent-hover active:bg-accent-hover',
        secondary:
          'bg-surface text-foreground shadow-button hover:bg-surface-hover active:bg-surface-muted',
        danger:
          'bg-critical text-white shadow-button-primary hover:bg-critical-hover active:bg-critical-hover',
        ghost: 'text-muted-foreground hover:bg-foreground/5 hover:text-foreground',
        // On the black top bar.
        topbar: 'text-topbar-foreground hover:bg-topbar-hover',
      },
      size: {
        sm: 'h-7 px-2.5 text-xs',
        md: 'h-8 px-3 text-control',
        lg: 'h-9 px-4 text-control',
        icon: 'size-8',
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

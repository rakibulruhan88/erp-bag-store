import { type ClassValue, clsx } from 'clsx';
import { extendTailwindMerge } from 'tailwind-merge';

/**
 * tailwind-merge knows Tailwind's own scales only. The font sizes this app
 * adds in globals.css (`text-control`, `text-2xs`) must be named here, or it
 * would take them for colours and drop a real colour such as
 * `text-accent-foreground` from the same list.
 */
const twMerge = extendTailwindMerge({
  extend: { theme: { text: ['control', '2xs'] } },
});

export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}

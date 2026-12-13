import { describe, expect, it } from 'vitest';
import { cn } from './cn';

describe('cn', () => {
  it('keeps a colour next to one of our own font sizes', () => {
    expect(cn('text-accent-foreground', 'text-control')).toBe(
      'text-accent-foreground text-control',
    );
    expect(cn('text-muted-foreground text-2xs')).toBe('text-muted-foreground text-2xs');
  });

  it('still lets the later of two font sizes win', () => {
    expect(cn('text-control', 'text-xs')).toBe('text-xs');
  });
});

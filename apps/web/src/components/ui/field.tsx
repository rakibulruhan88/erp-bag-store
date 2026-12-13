import { useId, type ComponentProps } from 'react';
import { Input } from './input';

/** A labelled input with an optional hint underneath. */
export function Field({
  label,
  hint,
  ...inputProps
}: { label: string; hint?: string } & ComponentProps<typeof Input>) {
  const id = useId();
  const hintId = `${id}-hint`;

  return (
    <div className="space-y-1">
      <label htmlFor={id} className="block text-control">
        {label}
      </label>
      <Input id={id} aria-describedby={hint ? hintId : undefined} {...inputProps} />
      {hint ? (
        <p id={hintId} className="text-xs text-muted-foreground">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

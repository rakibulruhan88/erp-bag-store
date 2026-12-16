import { useId, type ComponentProps } from 'react';
import { Input } from './input';

/** A labelled input with an optional hint underneath; an error takes the hint's place. */
export function Field({
  label,
  hint,
  error,
  ...inputProps
}: { label: string; hint?: string; error?: string | null } & ComponentProps<typeof Input>) {
  const id = useId();
  const hintId = `${id}-hint`;

  return (
    <div className="space-y-1">
      <label htmlFor={id} className="block text-control">
        {label}
      </label>
      <Input
        id={id}
        aria-describedby={error || hint ? hintId : undefined}
        aria-invalid={error ? true : undefined}
        {...inputProps}
      />
      {error ? (
        <p id={hintId} role="alert" className="text-xs text-danger">
          {error}
        </p>
      ) : hint ? (
        <p id={hintId} className="text-xs text-muted-foreground">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

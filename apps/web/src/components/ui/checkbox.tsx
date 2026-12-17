import { useId, type ComponentProps } from 'react';

/** A checkbox with its label, and an optional line of explanation. */
export function Checkbox({
  label,
  description,
  ...props
}: { label: string; description?: string } & Omit<ComponentProps<'input'>, 'type'>) {
  const id = useId();
  const descriptionId = `${id}-description`;

  return (
    <div className="flex items-start gap-2.5">
      <input
        id={id}
        type="checkbox"
        aria-describedby={description ? descriptionId : undefined}
        className="size-5 shrink-0 md:size-4.5 accent-(--accent) disabled:opacity-60"
        {...props}
      />
      <div>
        <label htmlFor={id} className="block">
          {label}
        </label>
        {description ? (
          <p id={descriptionId} className="text-xs text-muted-foreground">
            {description}
          </p>
        ) : null}
      </div>
    </div>
  );
}

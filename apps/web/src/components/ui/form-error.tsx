import { CircleAlert } from 'lucide-react';

/** A form-level error. `role="alert"` makes screen readers announce it. */
export function FormError({ children }: { children: React.ReactNode }) {
  return (
    <div
      role="alert"
      className="flex animate-fade-in gap-2 rounded-md bg-danger-subtle px-3 py-2.5 text-control text-danger"
    >
      <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
      <p>{children}</p>
    </div>
  );
}

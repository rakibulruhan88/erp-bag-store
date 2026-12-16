import { cn } from '@/lib/cn';

/**
 * One theme to pick: its sample screen, name and a line on how it feels. A
 * real radio button underneath, so arrow keys move between themes and screen
 * readers announce the choice.
 */
export function ThemeChoice({
  name,
  checked,
  onChoose,
  label,
  note,
  children,
}: {
  name: string;
  checked: boolean;
  onChoose: () => void;
  label: string;
  note: string;
  children: React.ReactNode;
}) {
  return (
    <label
      className={cn(
        'block cursor-pointer space-y-2 rounded-lg border p-2',
        'transition-colors duration-150 ease-standard',
        'border-border hover:bg-surface-hover',
        'has-checked:border-foreground has-checked:bg-surface-muted',
        'has-focus-visible:outline-2 has-focus-visible:outline-offset-1 has-focus-visible:outline-focus',
      )}
    >
      <input type="radio" name={name} className="sr-only" checked={checked} onChange={onChoose} />
      {children}
      <span className="block px-0.5">
        <span className="block font-medium">{label}</span>
        <span className="block text-xs text-muted-foreground">{note}</span>
      </span>
    </label>
  );
}

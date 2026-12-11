/** Re-mounted on every navigation, so each screen eases in. */
export default function AppTemplate({ children }: { children: React.ReactNode }) {
  return <div className="animate-enter">{children}</div>;
}

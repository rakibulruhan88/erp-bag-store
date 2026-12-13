/**
 * A short, readable name for a browser's user-agent string, such as
 * "Chrome · Windows". Good enough to recognise your own devices; it is not
 * a security decision. `null` when nothing is recognised.
 */
export function describeUserAgent(userAgent: string | null): string | null {
  if (!userAgent) {
    return null;
  }

  // Order matters: Edge and Opera also say "Chrome", Chrome also says "Safari".
  const browser = /Edg\//.test(userAgent)
    ? 'Edge'
    : /OPR\//.test(userAgent)
      ? 'Opera'
      : /Firefox\//.test(userAgent)
        ? 'Firefox'
        : /Chrome\//.test(userAgent)
          ? 'Chrome'
          : /Safari\//.test(userAgent)
            ? 'Safari'
            : null;

  // Order matters: Android says "Linux", iPhones and iPads say "Mac OS X".
  const system = /Android/.test(userAgent)
    ? 'Android'
    : /iPhone|iPad|iPod/.test(userAgent)
      ? 'iOS'
      : /Windows/.test(userAgent)
        ? 'Windows'
        : /Mac OS X/.test(userAgent)
          ? 'macOS'
          : /Linux/.test(userAgent)
            ? 'Linux'
            : null;

  const parts = [browser, system].filter((part) => part !== null);
  return parts.length > 0 ? parts.join(' · ') : null;
}

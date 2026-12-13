import { encode } from 'uqr';

/**
 * A QR code drawn in the page itself. The text it carries (a two-factor key)
 * never leaves the browser: no image service is involved.
 */
export function QrCode({ value, label }: { value: string; label: string }) {
  const { size, data } = encode(value, { ecc: 'M', border: 2 });

  let path = '';
  data.forEach((row, y) => {
    row.forEach((dark, x) => {
      if (dark) {
        path += `M${x} ${y}h1v1h-1z`;
      }
    });
  });

  return (
    // Always dark on white, in both themes: phone cameras need the contrast.
    <svg
      role="img"
      aria-label={label}
      viewBox={`0 0 ${size} ${size}`}
      shapeRendering="crispEdges"
      className="size-44 rounded-md bg-white"
    >
      <path d={path} fill="#000000" />
    </svg>
  );
}

/**
 * Portflow's mark: a white line rising to a dot, on the app's violet. One
 * source for the home screen icons (scripts/generate-icons.mjs), the launch
 * images and the logo in the app, so they always match.
 *
 * Everything sits inside the central 80%, the safe zone Android crops
 * maskable icons to; iOS rounds the corners itself, so the square is full.
 */
export const MARK_LINE = "M228 704 C300 704 330 560 420 566 C510 572 520 650 604 628 C700 602 706 380 792 340";

export function markSvg({ rounded = false, size = 1024 }: { rounded?: boolean; size?: number } = {}) {
  const radius = rounded ? 228 : 0;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 1024 1024">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#7563f4"/>
      <stop offset="1" stop-color="#3f2fb4"/>
    </linearGradient>
    <radialGradient id="glow" cx="0.25" cy="0.15" r="0.75">
      <stop offset="0" stop-color="#ffffff" stop-opacity="0.22"/>
      <stop offset="1" stop-color="#ffffff" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="1024" height="1024" rx="${radius}" fill="url(#bg)"/>
  <rect width="1024" height="1024" rx="${radius}" fill="url(#glow)"/>
  <g transform="translate(-44 20)">
    <path d="${MARK_LINE}" fill="none" stroke="#ffffff" stroke-width="64" stroke-linecap="round" stroke-linejoin="round"/>
    <circle cx="792" cy="340" r="96" fill="#ffffff" fill-opacity="0.2"/>
    <circle cx="792" cy="340" r="56" fill="#ffffff"/>
  </g>
</svg>`;
}

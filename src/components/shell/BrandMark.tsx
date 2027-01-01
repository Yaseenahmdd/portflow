import { MARK_LINE } from "@/lib/brand/mark";

/** The app mark as shown inside Portflow, drawn from the same line as the icons. */
export default function BrandMark({ className = "h-10 w-10" }: { className?: string }) {
  return (
    <svg viewBox="0 0 1024 1024" className={className} aria-hidden="true">
      <defs>
        <linearGradient id="brand-mark-bg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#7563f4" />
          <stop offset="1" stopColor="#3f2fb4" />
        </linearGradient>
      </defs>
      <rect width="1024" height="1024" rx="236" fill="url(#brand-mark-bg)" />
      <g transform="translate(-44 20)">
        <path d={MARK_LINE} fill="none" stroke="#fff" strokeWidth="72" strokeLinecap="round" strokeLinejoin="round" />
        <circle cx="792" cy="340" r="64" fill="#fff" />
      </g>
    </svg>
  );
}

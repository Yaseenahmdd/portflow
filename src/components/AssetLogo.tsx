"use client";

import { useState } from "react";
import type { Holding } from "@/lib/constants";
import { classColor, holdingClass, holdingInitials, logoLookup } from "@/lib/asset-visuals";

type LogoHolding = Pick<Holding, "assetName" | "ticker" | "assetClass" | "allocationClass" | "geography">;

/**
 * A holding's logo on a white disc, with a small dot in its asset-class
 * colour. Falls back to the holding's initials when no logo is found.
 */
export default function AssetLogo({
  holding,
  size = 36,
  showClassDot = true,
}: {
  holding: LogoHolding;
  size?: number;
  showClassDot?: boolean;
}) {
  const lookup = logoLookup(holding);
  const src = lookup ? `/api/logo?kind=${lookup.kind}&symbol=${encodeURIComponent(lookup.symbol)}` : null;
  const [state, setState] = useState<{ src: string | null; status: "loading" | "ok" | "failed" }>({
    src,
    status: "loading",
  });
  const status = state.src === src ? state.status : "loading";
  const color = classColor(holdingClass(holding));
  const showImage = src && status === "ok";

  return (
    <span className="relative inline-block shrink-0" style={{ width: size, height: size }}>
      <span
        className="grid h-full w-full place-items-center overflow-hidden rounded-full font-extrabold text-[#1a1714]"
        style={{
          background: showImage ? "#ffffff" : color,
          fontSize: Math.round(size * 0.33),
        }}
        aria-hidden="true"
      >
        {showImage ? null : holdingInitials(holding)}
        {src && status !== "failed" ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={src}
            alt=""
            width={size}
            height={size}
            loading="lazy"
            decoding="async"
            // A cached logo can finish loading before React is listening.
            ref={(img) => {
              if (img?.complete && status === "loading") {
                setState({ src, status: img.naturalWidth > 0 ? "ok" : "failed" });
              }
            }}
            onLoad={() => setState({ src, status: "ok" })}
            onError={() => setState({ src, status: "failed" })}
            className={`absolute inset-0 h-full w-full rounded-full object-contain p-[12%] ${showImage ? "" : "opacity-0"}`}
          />
        ) : null}
      </span>
      {showClassDot ? (
        <span
          className="absolute -bottom-px -right-px h-3 w-3 rounded-full ring-2 ring-bg-card"
          style={{ background: color }}
          aria-hidden="true"
        />
      ) : null}
    </span>
  );
}

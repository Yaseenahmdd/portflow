import { ImageResponse } from "next/og";
import { markSvg } from "@/lib/brand/mark";
import { SPLASH_SCREENS, SPLASH_THEMES, splashFileName, type SplashTheme } from "@/lib/pwa/splash";

export const dynamic = "force-static";
export const dynamicParams = false;

const MARK_DATA_URI = `data:image/svg+xml;base64,${Buffer.from(markSvg()).toString("base64")}`;

const ENTRIES = SPLASH_SCREENS.flatMap((screen) =>
  (Object.keys(SPLASH_THEMES) as SplashTheme[]).map((theme) => ({ screen, theme, name: splashFileName(screen, theme) }))
);

export function generateStaticParams() {
  return ENTRIES.map(({ name }) => ({ name }));
}

// The launch image iOS shows while an installed Portflow starts: the page
// colour with the app mark in the middle, so the first paint matches it.
export async function GET(_: Request, { params }: { params: Promise<{ name: string }> }) {
  const { name } = await params;
  const entry = ENTRIES.find((item) => item.name === name);
  if (!entry) {
    return new Response("Not found", { status: 404 });
  }

  const { screen, theme } = entry;
  const width = screen.width * screen.ratio;
  const height = screen.height * screen.ratio;
  const mark = Math.round(width * 0.26);

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: SPLASH_THEMES[theme].background,
        }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element -- rendered to PNG, not a page */}
        <img src={MARK_DATA_URI} width={mark} height={mark} alt="" style={{ borderRadius: Math.round(mark * 0.225) }} />
      </div>
    ),
    { width, height }
  );
}

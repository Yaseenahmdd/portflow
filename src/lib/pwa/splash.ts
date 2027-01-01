/**
 * iPhone launch screens. iOS shows the image whose media query matches the
 * phone exactly, so each entry lists the screen in CSS pixels and its scale.
 */
export const SPLASH_SCREENS = [
  { width: 440, height: 956, ratio: 3 }, // 16/17 Pro Max
  { width: 420, height: 912, ratio: 3 }, // Air
  { width: 402, height: 874, ratio: 3 }, // 16/17 Pro, 17
  { width: 430, height: 932, ratio: 3 }, // 14 Pro Max, 15/16 Plus
  { width: 393, height: 852, ratio: 3 }, // 14 Pro, 15, 16, 16e
  { width: 428, height: 926, ratio: 3 }, // 12/13 Pro Max, 14 Plus
  { width: 390, height: 844, ratio: 3 }, // 12, 13, 14
  { width: 375, height: 812, ratio: 3 }, // X, XS, 11 Pro, 12/13 mini
  { width: 414, height: 896, ratio: 3 }, // XS Max, 11 Pro Max
  { width: 414, height: 896, ratio: 2 }, // XR, 11
  { width: 414, height: 736, ratio: 3 }, // 8 Plus
  { width: 375, height: 667, ratio: 2 }, // SE, 8
] as const;

export const SPLASH_THEMES = {
  light: { background: "#f4f1ec", scheme: "light" },
  dark: { background: "#12100e", scheme: "dark" },
} as const;

export type SplashTheme = keyof typeof SPLASH_THEMES;

export function splashFileName(screen: (typeof SPLASH_SCREENS)[number], theme: SplashTheme) {
  return `${screen.width * screen.ratio}x${screen.height * screen.ratio}-${theme}.png`;
}

export function splashStartupImages() {
  return SPLASH_SCREENS.flatMap((screen) =>
    (Object.keys(SPLASH_THEMES) as SplashTheme[]).map((theme) => ({
      url: `/splash/${splashFileName(screen, theme)}`,
      media:
        `(device-width: ${screen.width}px) and (device-height: ${screen.height}px) and ` +
        `(-webkit-device-pixel-ratio: ${screen.ratio}) and (orientation: portrait) and ` +
        `(prefers-color-scheme: ${SPLASH_THEMES[theme].scheme})`,
    }))
  );
}

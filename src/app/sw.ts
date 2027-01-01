/// <reference lib="webworker" />
import type { PrecacheEntry, RuntimeCaching, SerwistGlobalConfig, SerwistPlugin } from "serwist";
import { CacheFirst, ExpirationPlugin, NetworkFirst, NetworkOnly, Serwist, StaleWhileRevalidate } from "serwist";

declare global {
  interface WorkerGlobalScope extends SerwistGlobalConfig {
    __SW_MANIFEST: (PrecacheEntry | string)[] | undefined;
  }
}

declare const self: ServiceWorkerGlobalScope;

const DAY = 24 * 60 * 60;

// A page that redirected (for example to /login) must not be stored under
// the address that was asked for.
const skipRedirects: SerwistPlugin = {
  cacheWillUpdate: async ({ response }) => (response.redirected || response.status !== 200 ? null : response),
};

const isPrivateOrLive = (pathname: string) =>
  pathname.startsWith("/api/") ||
  pathname.startsWith("/auth/") ||
  pathname.startsWith("/login") ||
  pathname.startsWith("/oauth/");

const runtimeCaching: RuntimeCaching[] = [
  {
    // Company logos are public pictures that rarely change: keep them, so rows
    // show their logos at once on launch and offline. Checked before the
    // network-only rule below, which covers the rest of /api/.
    matcher: ({ sameOrigin, url }) => sameOrigin && url.pathname === "/api/logo",
    handler: new StaleWhileRevalidate({
      cacheName: "logos",
      plugins: [
        skipRedirects,
        new ExpirationPlugin({ maxEntries: 200, maxAgeSeconds: 30 * DAY, maxAgeFrom: "last-used" }),
      ],
    }),
  },
  {
    // Prices must always be live, and sign-in must never be replayed.
    matcher: ({ sameOrigin, url }) => sameOrigin && isPrivateOrLive(url.pathname),
    handler: new NetworkOnly(),
  },
  {
    matcher: ({ sameOrigin, url }) => sameOrigin && url.pathname.startsWith("/_next/static/"),
    handler: new CacheFirst({
      cacheName: "next-static",
      plugins: [new ExpirationPlugin({ maxEntries: 256, maxAgeSeconds: 30 * DAY, maxAgeFrom: "last-used" })],
    }),
  },
  {
    matcher: ({ sameOrigin, url }) => sameOrigin && /\.(?:woff2?|ttf|otf)$/i.test(url.pathname),
    handler: new CacheFirst({
      cacheName: "fonts",
      plugins: [new ExpirationPlugin({ maxEntries: 16, maxAgeSeconds: 365 * DAY, maxAgeFrom: "last-used" })],
    }),
  },
  {
    matcher: ({ sameOrigin, url }) =>
      sameOrigin &&
      (/\.(?:png|svg|ico|webp|jpe?g)$/i.test(url.pathname) ||
        url.pathname === "/manifest.webmanifest"),
    handler: new StaleWhileRevalidate({
      cacheName: "images",
      plugins: [new ExpirationPlugin({ maxEntries: 64, maxAgeSeconds: 30 * DAY, maxAgeFrom: "last-used" })],
    }),
  },
  {
    // Page loads: use the network, but fall back to the last copy after 3 s
    // so a slow connection never leaves a blank screen on launch.
    matcher: ({ request, sameOrigin }) => sameOrigin && request.mode === "navigate",
    handler: new NetworkFirst({
      cacheName: "pages",
      networkTimeoutSeconds: 3,
      plugins: [skipRedirects, new ExpirationPlugin({ maxEntries: 16, maxAgeSeconds: 7 * DAY })],
    }),
  },
];

const serwist = new Serwist({
  precacheEntries: self.__SW_MANIFEST,
  skipWaiting: true,
  clientsClaim: true,
  navigationPreload: true,
  runtimeCaching,
  fallbacks: {
    entries: [
      {
        url: "/~offline",
        matcher: ({ request }) => request.destination === "document",
      },
    ],
  },
});

serwist.addEventListeners();

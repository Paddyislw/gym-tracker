/// <reference lib="webworker" />
// Offline support. Replaces the hand-written sw.js at the same URL (/sw.js),
// so installed phones switch over on their next visit.
import { cleanupOutdatedCaches, createHandlerBoundToURL, precacheAndRoute } from "workbox-precaching";
import { NavigationRoute, registerRoute } from "workbox-routing";
import { CacheFirst, StaleWhileRevalidate } from "workbox-strategies";
import { ExpirationPlugin } from "workbox-expiration";

declare const self: ServiceWorkerGlobalScope & { __WB_MANIFEST: Array<{ url: string; revision: string | null }> };

self.addEventListener("install", () => {
  self.skipWaiting();
});
self.addEventListener("activate", event => {
  event.waitUntil(
    caches
      .keys()
      // remove the old hand-written worker's caches (gym-v1 ... gym-v20)
      .then(keys => Promise.all(keys.filter(k => /^gym-v\d+$/.test(k)).map(k => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

cleanupOutdatedCaches();
// app code, styles, icons, manifest and the small exercise and warm-up photos
precacheAndRoute(self.__WB_MANIFEST);
// every page load is served the app shell, online or offline
registerRoute(new NavigationRoute(createHandlerBoundToURL("index.html")));

// large photos in the viewer: cached the first time they are opened
registerRoute(
  ({ url }) => url.origin === self.location.origin && url.pathname.startsWith("/images/full/"),
  new CacheFirst({ cacheName: "photos-full", plugins: [new ExpirationPlugin({ maxEntries: 200 })] }),
);

// Google Fonts
registerRoute(({ url }) => url.origin === "https://fonts.googleapis.com", new StaleWhileRevalidate({ cacheName: "fonts-css" }));
registerRoute(
  ({ url }) => url.origin === "https://fonts.gstatic.com",
  new CacheFirst({ cacheName: "fonts", plugins: [new ExpirationPlugin({ maxEntries: 30 })] }),
);

// Anything else, including the Supabase API, is not handled here and always goes to the network.

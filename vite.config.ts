/// <reference types="vitest/config" />
import { defineConfig } from "vite";
import preact from "@preact/preset-vite";
import { VitePWA } from "vite-plugin-pwa";
import { fileURLToPath } from "node:url";

const shim = fileURLToPath(new URL("./src/shims/node-empty.ts", import.meta.url));

export default defineConfig({
  base: process.env.VITE_BASE ?? "/",
  plugins: [
    preact(),
    VitePWA({
      registerType: "autoUpdate",
      includeAssets: ["icon.svg"],
      manifest: {
        name: "Panel Meshtastic",
        short_name: "Meshtastic",
        description: "Configurá tu placa Meshtastic por USB, en palabras simples.",
        lang: "es-AR",
        display: "standalone",
        background_color: "#f4f6f3",
        theme_color: "#1f6b45",
        icons: [
          { src: "icon-192.png", sizes: "192x192", type: "image/png" },
          { src: "icon-512.png", sizes: "512x512", type: "image/png" },
        ],
      },
    }),
  ],
  resolve: {
    alias: [
      { find: /^(node:)?os$/, replacement: shim },
      { find: /^(node:)?path$/, replacement: shim },
      { find: /^(node:)?util$/, replacement: shim },
    ],
  },
  test: {
    environment: "jsdom",
    globals: true,
    setupFiles: ["./vitest.setup.ts"],
  },
});

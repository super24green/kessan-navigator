import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "RYO LEARNING",
    short_name: "RYO",
    description: "会計・税務・経済の個人学習アプリ",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#f8f8fc",
    theme_color: "#5b47e0",
    lang: "ja",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "学習開始", url: "/study/run?mode=auto" },
      { name: "用語辞典", url: "/dictionary" },
      { name: "経済ニュース", url: "/news" },
    ],
  };
}

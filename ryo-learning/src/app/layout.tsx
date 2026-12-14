import type { Metadata, Viewport } from "next";
import "./globals.css";
import { Providers } from "@/components/providers";
import { LocalNotifier } from "@/components/local-notifier";
import { AppShell } from "@/components/app-shell";

export const metadata: Metadata = {
  title: { default: "RYO LEARNING", template: "%s | RYO LEARNING" },
  description: "会計・税務・経済を毎日少しずつ。実務で使える知識を身につける個人学習アプリ",
  applicationName: "RYO LEARNING",
  appleWebApp: { capable: true, title: "RYO", statusBarStyle: "default" },
  icons: { icon: "/icons/icon-192.png", apple: "/icons/apple-touch-icon.png" },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#f8f8fc",
};

// 初回描画前にテーマを適用して画面のちらつきを防ぐ
const themeScript = `try{var t=localStorage.getItem('ryo-theme')||'system';var d=t==='dark'||(t==='system'&&matchMedia('(prefers-color-scheme: dark)').matches);if(d)document.documentElement.classList.add('dark')}catch(e){}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ja" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="antialiased">
        <Providers>
          <AppShell>{children}</AppShell>
          <LocalNotifier />
        </Providers>
      </body>
    </html>
  );
}

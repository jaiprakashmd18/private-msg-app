import { SeasonalSnow } from "@/components/seasonal-snow";
import type { Metadata, Viewport } from "next";
import { Toaster } from "sonner";
import { NativeBridge } from "@/components/native/native-bridge";
import { ServiceWorker } from "@/components/pwa/service-worker";
import { UpdateWatcher } from "@/components/pwa/update-watcher";
import { ViewportSync } from "@/components/pwa/viewport-sync";
import { APP_NAME } from "@/lib/env";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: APP_NAME, template: `%s · ${APP_NAME}` },
  description: "Private messaging for couples.",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
  applicationName: APP_NAME,
  appleWebApp: { capable: true, title: APP_NAME, statusBarStyle: "black" },
  icons: { icon: { url: "/icon.svg?v=rose", type: "image/svg+xml" }, apple: "/icons/apple-touch-icon.png?v=rose" },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  themeColor: "#0a110e",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  // Android: the keyboard shrinks the page, so the message box stays visible.
  interactiveWidget: "resizes-content",
};

// Applies the saved theme before paint. Dark is the default.
const themeScript = `try{if(localStorage.getItem("theme")==="light")document.documentElement.classList.remove("dark")}catch(e){}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="dark" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body>
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[100] focus:rounded-lg focus:bg-primary focus:px-3 focus:py-2 focus:text-primary-foreground"
        >
          Skip to content
        </a>
        {children}
        <SeasonalSnow />
        <Toaster
          theme="dark"
          position="top-center"
          richColors
          closeButton
          offset={{ top: "max(16px, calc(env(safe-area-inset-top) + 8px))" }}
          mobileOffset={{ top: "max(12px, calc(env(safe-area-inset-top) + 8px))" }}
        />
        <ServiceWorker />
        <ViewportSync />
        <NativeBridge />
        <UpdateWatcher />
      </body>
    </html>
  );
}

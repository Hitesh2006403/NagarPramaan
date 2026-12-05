import type { Metadata, Viewport } from "next";
import {
  Inter,
  JetBrains_Mono,
  Noto_Sans_Kannada,
  Plus_Jakarta_Sans,
} from "next/font/google";
import { LanguageProvider } from "@/components/shared/LanguageProvider";
import { MockBanner } from "@/components/shared/MockBanner";
import { PwaInstallBanner } from "@/components/shared/PwaInstallBanner";
import { ToastProvider } from "@/components/shared/Toast";
import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  variable: "--font-plus-jakarta",
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-jetbrains-mono",
  display: "swap",
});

const notoSansKannada = Noto_Sans_Kannada({
  subsets: ["kannada"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-kannada",
  display: "swap",
});

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#1D4ED8",
};

export const metadata: Metadata = {
  title: "NagarPramaan — Civic Complaint Closure Verification",
  description:
    "Say it. Fix it. Prove it. Evidence-backed civic complaint verification with human accountability.",
  manifest: "/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "NagarPramaan",
  },
  icons: {
    icon: [
      { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: [{ url: "/icons/apple-touch-icon.png", sizes: "180x180" }],
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${inter.variable} ${plusJakarta.variable} ${jetbrainsMono.variable} ${notoSansKannada.variable}`}
    >
      <body className="min-h-screen overflow-x-clip bg-background text-foreground antialiased font-sans">
        <LanguageProvider>
          <PwaInstallBanner />
          <MockBanner />
          <ToastProvider>{children}</ToastProvider>
        </LanguageProvider>
      </body>
    </html>
  );
}

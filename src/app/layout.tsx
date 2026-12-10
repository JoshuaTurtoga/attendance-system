import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono, Poppins, Righteous } from "next/font/google";
import "./globals.css";
import { AuthProvider } from "@/features/auth/auth-context";
import { OfflineProvider } from "@/features/offline/offline-context";
import { MobileRuntime } from "@/components/mobile-runtime";
import { OfflineSyncModal } from "@/components/offline-sync-modal";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

const poppins = Poppins({
  weight: ["400", "500", "600", "700"],
  subsets: ["latin"],
  variable: "--font-poppins",
  display: "swap",
});

const righteous = Righteous({
  weight: "400",
  subsets: ["latin"],
  variable: "--font-righteous",
  display: "swap",
});

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#FAFAFA",
};

export const metadata: Metadata = {
  metadataBase: new URL("https://koalify.joshuaturtoga.dev"),
  title: {
    default: "Koalify | Digital Class Record & Attendance Management",
    template: "%s | Koalify",
  },
  description:
    "Multi-role university academic records, attendance roll-call, and grading system.",
  icons: {
    icon: [
      { url: "/favicon.ico", sizes: "any" },
      { url: "/favicon-32x32.png", sizes: "32x32", type: "image/png" },
      { url: "/favicon-16x16.png", sizes: "16x16", type: "image/png" },
      { url: "/koalify-images/koalify-icon.png", type: "image/png" },
    ],
    shortcut: ["/favicon.ico"],
    apple: [
      { url: "/apple-touch-icon.png", sizes: "180x180", type: "image/png" },
      { url: "/koalify-images/koalify-icon.png", type: "image/png" },
    ],
  },
  openGraph: {
    title: "Koalify | Digital Class Record & Attendance Management",
    description:
      "Multi-role university academic records, attendance roll-call, and grading system.",
    url: "https://koalify.joshuaturtoga.dev",
    siteName: "Koalify",
    images: [
      {
        url: "https://koalify.joshuaturtoga.dev/koalify-images/banner.png",
        secureUrl: "https://koalify.joshuaturtoga.dev/koalify-images/banner.png",
        width: 1254,
        height: 1254,
        alt: "Koalify | Digital Class Record & Attendance Management",
        type: "image/png",
      },
    ],
    locale: "en_US",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "Koalify | Digital Class Record & Attendance Management",
    description:
      "Multi-role university academic records, attendance roll-call, and grading system.",
    images: ["https://koalify.joshuaturtoga.dev/koalify-images/banner.png"],
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${geistSans.variable} ${geistMono.variable} ${poppins.variable} ${righteous.variable} h-full antialiased`}
    >
      <body
        suppressHydrationWarning
        className="min-h-full flex flex-col bg-[#FAFAFA] text-zinc-950"
      >
        <AuthProvider>
          <OfflineProvider>
            <MobileRuntime />
            <OfflineSyncModal />
            {children}
          </OfflineProvider>
        </AuthProvider>
      </body>
    </html>
  );
}

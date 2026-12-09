import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";
import { ThemeProvider } from "@/components/providers/theme-provider";
import { MotionProvider } from "@/components/providers/motion-provider";
import { Toaster } from "@/components/ui/toaster";
import { SessionProvider } from "@/components/providers/session-provider";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter" });

export const metadata: Metadata = {
  metadataBase: new URL("https://my-linkedin-studio.vercel.app"),
  title: {
    default: "My LinkedIn Studio",
    template: "%s · My LinkedIn Studio",
  },
  description:
    "AI-powered LinkedIn content operating system — research trends, draft on-brand posts, schedule in IST, publish via official LinkedIn APIs and measure real analytics.",
  openGraph: {
    type: "website",
    siteName: "My LinkedIn Studio",
    title: "My LinkedIn Studio",
    description:
      "AI-powered LinkedIn content operating system — research trends, draft on-brand posts, schedule in IST, publish via official LinkedIn APIs and measure real analytics.",
    url: "https://my-linkedin-studio.vercel.app",
  },
  twitter: {
    card: "summary",
    title: "My LinkedIn Studio",
    description:
      "AI-powered LinkedIn content operating system — research, draft, schedule in IST and measure real analytics.",
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className={`${inter.variable} font-sans antialiased`}>
        <ThemeProvider
          attribute="class"
          defaultTheme="system"
          enableSystem
          disableTransitionOnChange
        >
          <SessionProvider>
            <MotionProvider>
              {children}
              <Toaster />
            </MotionProvider>
          </SessionProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}

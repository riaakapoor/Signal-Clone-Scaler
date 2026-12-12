import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Private Messenger",
  description: "An independent messaging demo, not affiliated with Signal.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  interactiveWidget: "resizes-content",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className="bg-signal-canvas-light text-gray-900 dark:bg-signal-canvas-dark dark:text-gray-100 font-sans antialiased">
        {children}
      </body>
    </html>
  );
}

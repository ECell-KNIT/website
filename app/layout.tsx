import type { ReactNode } from "react";
export const dynamic = "force-dynamic";
export const viewport = { themeColor: "#090a0a" };
export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <head>
        <link rel="icon" href="/favicon.ico" />
        <link rel="icon" href="/favicon-32.png" sizes="32x32" />
        <link rel="apple-touch-icon" href="/apple-touch-icon.png" />
        <link
          rel="preload"
          href="/space-grotesk.woff2"
          as="font"
          type="font/woff2"
          crossOrigin="anonymous"
        />
        <link rel="stylesheet" href="/site.css" />
        <link rel="stylesheet" href="/extras.css" />
      </head>
      <body>{children}</body>
    </html>
  );
}

import type { Metadata, Viewport } from "next";
import type { CSSProperties, ReactNode } from "react";
import { BRAND_COLOR, BUSINESS_NAME } from "@/lib/config";
import "./globals.css";

export const metadata: Metadata = { title: `${BUSINESS_NAME} Help` };
export const viewport: Viewport = { width: "device-width", initialScale: 1 };

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" style={{ "--brand": BRAND_COLOR } as CSSProperties}>
      <body>{children}</body>
    </html>
  );
}

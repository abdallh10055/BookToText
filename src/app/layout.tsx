import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "كتاب إلى نص | BookToText",
  description: "حوّل كتب PDF إلى فصول ونصوص قابلة للبحث.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="ar" dir="rtl">
      <body>{children}</body>
    </html>
  );
}

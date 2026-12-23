import type { Metadata, Viewport } from "next";
import "./portal.css";
import "./lm.css";

export const metadata: Metadata = {
  title: { default: "Nemax Leads", template: "%s · Nemax Leads" },
  applicationName: "Nemax Leads",
  robots: { index: false, follow: false },
};
export const viewport: Viewport = { themeColor: "#ffffff", colorScheme: "light", width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Stack+Sans+Headline:wght@400;500;600&family=Google+Sans+Flex:wght@400;500;600&display=swap" />
      </head>
      <body>
        <div className="ambient" aria-hidden><i /><i /><i /><i /></div>
        {children}
      </body>
    </html>
  );
}

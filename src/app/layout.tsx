import type { Metadata, Viewport } from "next";
import { Cormorant_Garamond, Jost } from "next/font/google";

import { Shell } from "@/components/Shell";
import { getCartView } from "@/server/cart";
import { getCatalogue } from "@/server/catalogue";
import { getSid } from "@/server/session";

import "./globals.css";

const cormorant = Cormorant_Garamond({
  subsets: ["latin"],
  weight: ["300", "400", "500", "600"],
  style: ["normal", "italic"],
  variable: "--font-cormorant",
  display: "swap",
});
const jost = Jost({ subsets: ["latin"], weight: ["300", "400", "500"], variable: "--font-jost", display: "swap" });

export const metadata: Metadata = {
  title: { default: "Aurelle — Haute Joaillerie", template: "%s · Aurelle" },
  description: "A jewellery salon that listens. Speak with Aurelle's consultant and the showroom rearranges itself around you.",
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:5800"),
  openGraph: { images: ["/og.jpg"] },
};

export const viewport: Viewport = { themeColor: "#f4efe8", width: "device-width", initialScale: 1 };

export const dynamic = "force-dynamic";

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const [catalogue, sid] = await Promise.all([getCatalogue(), getSid()]);
  const bag = sid ? await getCartView(sid) : { lines: [], count: 0, subtotal: 0 };
  return (
    <html lang="en-IN" className={`${cormorant.variable} ${jost.variable}`}>
      <body>
        <Shell catalogue={catalogue} bag={bag}>
          {children}
        </Shell>
      </body>
    </html>
  );
}

import localFont from "next/font/local";
import { headers } from "next/headers";
import Navbar from "@/components/layout/Navbar";
import Footer from "@/components/layout/Footer";
import StorefrontOnly from "@/components/layout/StorefrontOnly";
import { site } from "@/lib/site";
import "./globals.css";

export const instant = false;

// Self-hosted fonts (no request to Fontshare/Google at runtime)
const switzer = localFont({
  src: [
    { path: "./fonts/Switzer-Regular.woff2", weight: "400", style: "normal" },
    { path: "./fonts/Switzer-Medium.woff2", weight: "500", style: "normal" },
    { path: "./fonts/Switzer-Semibold.woff2", weight: "600", style: "normal" },
  ],
  variable: "--font-switzer",
  display: "swap",
});

// Cursive accent. Self-hosted so the wordmark does not depend on Google at dev time.
const parisienne = localFont({
  src: "./fonts/Parisienne-Regular.woff2",
  weight: "400",
  style: "normal",
  variable: "--font-parisienne",
  display: "swap",
});

// Self-hosted (latin subset) instead of a render-blocking Google Fonts @import
const interTight = localFont({
  src: "./fonts/InterTight-Variable.woff2",
  weight: "400 500",
  style: "normal",
  variable: "--font-inter-tight",
  display: "swap",
  preload: false,
});

// Glacial Indifference (SIL OFL), the site-wide body font. No Medium cut exists, so 500
// maps to Regular to avoid browser faux-bold on `font-medium`.
const glacial = localFont({
  src: [
    { path: "./fonts/GlacialIndifference-Regular.woff2", weight: "400", style: "normal" },
    { path: "./fonts/GlacialIndifference-Regular.woff2", weight: "500", style: "normal" },
    { path: "./fonts/GlacialIndifference-Bold.woff2", weight: "700", style: "normal" },
  ],
  variable: "--font-glacial",
  display: "swap",
});

// Instrument Serif is reserved for prominent storefront headings, with a true
// italic cut for the hero's second line.
const instrumentSerif = localFont({
  src: [
    { path: "./fonts/InstrumentSerif-Regular.ttf", weight: "400", style: "normal" },
    { path: "./fonts/InstrumentSerif-Italic.woff2", weight: "400", style: "italic" },
  ],
  variable: "--font-instrument-serif",
  display: "swap",
});

const montreal = localFont({
  // PP Neue Montreal OTF weights and italics from the supplied font package.
  src: [
    { path: "./fonts/PPNeueMontreal-Hairline.otf", weight: "100", style: "normal" },
    { path: "./fonts/PPNeueMontreal-Light.otf", weight: "300", style: "normal" },
    { path: "./fonts/PPNeueMontreal-Regular.otf", weight: "400", style: "normal" },
    { path: "./fonts/PPNeueMontreal-Medium.woff2", weight: "500", style: "normal" },
    { path: "./fonts/PPNeueMontreal-Semibold.otf", weight: "600", style: "normal" },
  ],
  variable: "--font-pp-montreal",
  display: "swap",
});

export const metadata = {
  metadataBase: new URL(site.url),
  title: {
    default: site.title,
    template: `%s | ${site.name}`,
  },
  description: site.description,
  applicationName: site.name,
  keywords: site.keywords,
  authors: [{ name: site.name, url: site.url }],
  creator: site.name,
  publisher: site.name,
  category: "shopping",
  openGraph: {
    type: "website",
    locale: site.locale,
    siteName: site.name,
    title: site.shortName,
    description: site.shareDescription,
    images: [
      {
        url: site.ogImage,
        width: 500,
        height: 500,
        alt: "Colour Press Stationery logo",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: site.shortName,
    description: site.shareDescription,
    images: [site.ogImage],
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-image-preview": "large",
      "max-snippet": -1,
      "max-video-preview": -1,
    },
  },
  icons: {
    icon: [
      { url: "/favicon.ico", sizes: "any" },
      { url: "/icon.png", type: "image/png", sizes: "192x192" },
    ],
    apple: [{ url: "/apple-icon.png", sizes: "180x180" }],
  },
  formatDetection: { telephone: false },
};

export const viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#fdfcfa",
};

export default async function RootLayout({ children }) {
  const maintenancePage = (await headers()).get("x-colourpress-maintenance") === "1";
  return (
    // suppressHydrationWarning: inline scripts add classes to <html> before React loads
    <html
      lang="en"
      data-scroll-behavior="smooth"
      className={`${switzer.variable} ${parisienne.variable} ${montreal.variable} ${interTight.variable} ${glacial.variable} ${instrumentSerif.variable}`}
      suppressHydrationWarning
    >
      <head>
        {/* Marks that JS is on, so scroll-reveal content can start hidden.
            A template is used so React does not treat this as a component script. */}
        <template
          dangerouslySetInnerHTML={{
            __html: "<script>document.documentElement.classList.add('js')</script>",
          }}
        />
      </head>
      <body className="font-sans">
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[300] focus:rounded-full focus:bg-head focus:px-4 focus:py-2 focus:text-[14px] focus:text-cream"
        >
          Skip to content
        </a>
        <StorefrontOnly hidden={maintenancePage}><Navbar /></StorefrontOnly>
        {children}
        <StorefrontOnly hidden={maintenancePage}><Footer /></StorefrontOnly>
      </body>
    </html>
  );
}

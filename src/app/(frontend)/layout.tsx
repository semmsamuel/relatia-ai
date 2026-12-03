import type { Metadata, Viewport } from 'next';
import './globals.css';

const siteUrl = process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000';

const siteTitle = 'Relatia AI — Interactive SQL & PostgreSQL Schema Visualizer';
const siteDescription =
  'Developer-grade interactive ERD studio powered by Gemini AI, React Flow, Dagre auto-layout, and live PostgreSQL DDL import/export.';

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: {
    default: siteTitle,
    template: '%s | Relatia AI',
  },
  description: siteDescription,
  applicationName: 'Relatia AI',
  keywords: [
    'PostgreSQL',
    'ERD',
    'Database Schema Visualizer',
    'SQL DDL',
    'AI Schema Generator',
    'Gemini AI',
    'React Flow',
    'Drizzle ORM',
  ],
  authors: [{ name: 'Relatia AI' }],
  creator: 'Relatia AI',
  icons: {
    icon: [{ url: '/icon.svg', type: 'image/svg+xml' }],
    shortcut: ['/icon.svg'],
  },
  openGraph: {
    type: 'website',
    locale: 'en_US',
    url: '/',
    siteName: 'Relatia AI',
    title: siteTitle,
    description: siteDescription,
    images: [
      {
        url: '/og-image.svg',
        width: 1200,
        height: 630,
        alt: 'Relatia AI — Interactive SQL & PostgreSQL Schema Visualizer',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: siteTitle,
    description: siteDescription,
    images: ['/og-image.svg'],
  },
  robots: {
    index: true,
    follow: true,
  },
};

export const viewport: Viewport = {
  themeColor: '#0B0D11',
  colorScheme: 'dark',
  width: 'device-width',
  initialScale: 1,
};

export default function FrontendRootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark">
      <body className="bg-[#0B0D11] font-sans text-[#F3F4F6] antialiased selection:bg-[#3B82F6]/30 selection:text-[#F3F4F6]">
        {children}
      </body>
    </html>
  );
}

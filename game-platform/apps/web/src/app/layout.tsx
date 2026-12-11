import type { ReactNode } from 'react';
import { Cinzel_Decorative, Inter } from 'next/font/google';
import { THEME_INIT_SCRIPT } from '@/lib/theme';
import './tokens.css';
import './globals.css';
import './platform.css';

// Inter self-hosted at build time via next/font (Vietnamese + Latin subsets, zero runtime font request).
const inter = Inter({
  subsets: ['latin', 'vietnamese'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-inter',
  display: 'swap',
});

// Brand monogram font: Algerian where installed (Windows/Office), else the closest decorative Roman caps.
const brandFont = Cinzel_Decorative({
  subsets: ['latin'],
  weight: ['900'],
  variable: '--font-brand',
  display: 'swap',
});

export const metadata = {
  title: 'Cổng Game Làng Béo',
  description: 'Khám phá game, kết nối bạn bè, chơi ngay trong vài giây với giao diện Calm Nature.',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="vi" className={`${inter.variable} ${brandFont.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
        {/* AdSense: same publisher as langbeo.click (ads.txt lives on the root domain). */}
        <meta name="google-adsense-account" content="ca-pub-7426265962201246" />
        <script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-7426265962201246" crossOrigin="anonymous" />
      </head>
      <body>{children}</body>
    </html>
  );
}

import type { ReactNode } from 'react';
import { Baloo_2, Be_Vietnam_Pro } from 'next/font/google';
import './globals.css';
import './theme-pop.css';

// next/font self-hosts these at build time: no request to Google from the player's phone.
const round = Baloo_2({ subsets: ['latin', 'vietnamese'], variable: '--font-round', display: 'swap' });
const body = Be_Vietnam_Pro({ subsets: ['latin', 'vietnamese'], weight: ['400', '600', '700'], variable: '--font-body', display: 'swap' });

export const metadata = {
  title: 'Cổng Game Làng Béo',
  description: 'Chọn một trò chơi, gọi hội bạn vào bàn và bắt đầu cuộc vui.',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="vi" className={`${round.variable} ${body.variable}`}>
      <head>
        {/* AdSense: same publisher as langbeo.click (ads.txt lives on the root domain). Plain tag, not next/script:
            AdSense rejects the data-nscript attribute next/script adds. */}
        <meta name="google-adsense-account" content="ca-pub-7426265962201246" />
        <script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-7426265962201246" crossOrigin="anonymous" />
      </head>
      <body>{children}</body>
    </html>
  );
}

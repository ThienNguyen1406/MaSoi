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
      <body>{children}</body>
    </html>
  );
}

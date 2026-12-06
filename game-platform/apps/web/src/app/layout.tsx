import type { ReactNode } from 'react';
import './globals.css';

export const metadata = {
  title: 'Cổng Game Làng Béo',
  description: 'Chọn một trò chơi, gọi hội bạn vào bàn và bắt đầu cuộc vui.',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="vi">
      <body>{children}</body>
    </html>
  );
}

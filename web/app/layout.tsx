import type { Metadata, Viewport } from 'next';
import './globals.css';
import { ToastProvider } from '@/components/ui';

export const metadata: Metadata = {
  title: 'Kilelo — School analytics, e-learning & fees',
  description: 'Kilelo helps Kenyan schools analyse exams, run CBC assessments, teach online, collect fees on M-Pesa and keep parents informed.',
};
export const viewport: Viewport = { themeColor: '#0B1F3A', width: 'device-width', initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="font-sans antialiased"><ToastProvider>{children}</ToastProvider></body>
    </html>
  );
}

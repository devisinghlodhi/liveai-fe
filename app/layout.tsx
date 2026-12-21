import type { Metadata, Viewport } from 'next';
import { Caveat, Inter, Kalam, Noto_Sans_Devanagari } from 'next/font/google';
import { SignInGate } from '@/components/ui/SignInGate';
import 'katex/dist/katex.min.css';
import './globals.css';

const inter = Inter({ variable: '--font-inter', subsets: ['latin'] });
const caveat = Caveat({ variable: '--font-caveat', subsets: ['latin'] });
const kalam = Kalam({ variable: '--font-kalam', subsets: ['latin', 'devanagari'], weight: ['300', '400', '700'] });
const deva = Noto_Sans_Devanagari({ variable: '--font-noto-deva', subsets: ['devanagari'] });

export const metadata: Metadata = {
  title: 'AI Visual Tutor',
  description: 'A personal teacher that explains out loud while drawing.',
};

export const viewport: Viewport = { themeColor: '#070b0a' };

export default function RootLayout({ children }: LayoutProps<'/'>) {
  return (
    <html lang="en" suppressHydrationWarning className={`${inter.variable} ${caveat.variable} ${kalam.variable} ${deva.variable} h-full antialiased`}>
      <body className="min-h-full font-sans">
        {children}
        <SignInGate />
      </body>
    </html>
  );
}

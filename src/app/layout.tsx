import type { Metadata } from 'next';
import { Barlow_Condensed, JetBrains_Mono, Plus_Jakarta_Sans } from 'next/font/google';
import type { ReactNode } from 'react';
import './globals.css';

const barlowCondensed = Barlow_Condensed({
  subsets: ['latin'],
  weight: ['600', '700'],
  variable: '--font-barlow-condensed',
});

const plusJakartaSans = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-plus-jakarta-sans',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  weight: ['500', '700'],
  variable: '--font-jetbrains-mono',
});

export const metadata: Metadata = {
  title: 'TimeOut: Warthog — A-10 Close Air Support',
  description:
    'Top-down A-10 Warthog close-air-support desert strafing game with dynamic banking gunnery, armored tanks, skirmishing squads, and tactical scoring.',
  openGraph: {
    title: 'TimeOut: Warthog — A-10 Close Air Support',
    description:
      'Top-down A-10 Warthog close-air-support desert strafing game with dynamic banking gunnery, armored tanks, skirmishing squads, and tactical scoring.',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
  },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html
      lang="en"
      className={`${barlowCondensed.variable} ${plusJakartaSans.variable} ${jetbrainsMono.variable}`}
    >
      <body>{children}</body>
    </html>
  );
}

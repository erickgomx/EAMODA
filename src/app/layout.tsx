import type { Metadata, Viewport } from 'next';
import '@fontsource-variable/bodoni-moda';
import '@fontsource-variable/hanken-grotesk';
import './globals.css';
import { EamodaProvider } from '@/components/providers/EamodaProvider';
import { SwRegistrar } from '@/components/providers/SwRegistrar';
import { AppShell } from '@/components/layout/AppShell';

export const metadata: Metadata = {
  title: 'EAMODA — Goianinha, RN',
  description:
    'Comércio local de moda, curadoria audiovisual e entregas em Goianinha, RN.',
  manifest: '/manifest.webmanifest',
};

export const viewport: Viewport = {
  themeColor: '#0B0B0A',
  width: 'device-width',
  initialScale: 1,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="pt-BR">
      <body className="min-h-screen bg-ink text-ivory font-sans antialiased selection:bg-accent selection:text-white">
        <SwRegistrar />
        <EamodaProvider>
          <AppShell>{children}</AppShell>
        </EamodaProvider>
      </body>
    </html>
  );
}

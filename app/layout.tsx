import type { Metadata } from 'next'
import { Afacad } from 'next/font/google'
import './globals.css'

const afacad = Afacad({ subsets: ['latin'], variable: '--font-afacad', display: 'swap' })

export const metadata: Metadata = {
  title: { default: 'RAMA', template: '%s | RAMA' },
  description: 'Acoustic panel estimator for Senses Akustik.',
  applicationName: 'RAMA',
  robots: { index: false, follow: false },
}

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en-IN" className={`${afacad.variable} antialiased`}>
      <body className="min-h-screen font-sans">{children}</body>
    </html>
  )
}

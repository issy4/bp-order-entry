import type { Metadata } from 'next'
import { Noto_Sans_JP } from 'next/font/google'
import { Analytics } from '@vercel/analytics/next'
import './globals.css'
import { authTestConfig } from '@/lib/auth/erp-session'
import { OrderAuthProvider } from '@/components/auth/OrderAuthBridge'
export const dynamic='force-dynamic'

const notoSansJP = Noto_Sans_JP({
  subsets: ["latin"],
  variable: "--font-noto-sans-jp",
  weight: ["400", "500", "600", "700"]
});

export const metadata: Metadata = {
  title: '受注情報登録 | ERPシステム',
  description: '受注情報を入力するための業務システム',
  generator: 'v0.app',
  icons: {
    icon: [
      {
        url: '/icon-light-32x32.png',
        media: '(prefers-color-scheme: light)',
      },
      {
        url: '/icon-dark-32x32.png',
        media: '(prefers-color-scheme: dark)',
      },
      {
        url: '/icon.svg',
        type: 'image/svg+xml',
      },
    ],
    apple: '/apple-icon.png',
  },
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  const config=authTestConfig()
  return (
    <html lang="ja">
      <body className={`${notoSansJP.variable} font-sans antialiased`}>
        {config ? <OrderAuthProvider erpOrigin={config.erpOrigin}>{children}</OrderAuthProvider> : <main className="p-8 text-center">受注登録システムは利用できません。</main>}
        <Analytics />
      </body>
    </html>
  )
}

import './globals.css'

export const metadata = {
  title: 'Thư mời lễ tốt nghiệp',
  description: 'Một lời mời đến chung vui trong ngày tốt nghiệp.',
  robots: { index: false, follow: false },
}

export default function Layout({ children }: { children: React.ReactNode }) {
  return <html lang="vi"><head><link rel="stylesheet" href="/album.css" /><link rel="stylesheet" href="/gathering.css" /></head><body>{children}<script defer src="/journey.js" /></body></html>
}

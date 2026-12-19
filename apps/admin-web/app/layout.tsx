import '@banlis/ui/portal.css'
export const metadata = { title: 'بانليس | Banlis · admin' }
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ar" dir="rtl">
      <body>{children}</body>
    </html>
  )
}

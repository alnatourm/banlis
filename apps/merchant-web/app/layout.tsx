import '@banlis/ui/portal.css'
export const metadata = { title: 'بانليس | Banlis · merchant' }
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ar" dir="rtl">
      <body>{children}</body>
    </html>
  )
}

import { Suspense } from 'react'
import type { Metadata } from 'next'
import BrandCheckoutReturn from '@/views/brand/BrandCheckoutReturn'

// Siehe die deutsche Route: kein Login, kein Index, keine Sitemap, kein Referrer.
export const metadata: Metadata = {
  title: 'Payment',
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
}

export default function BrandCheckoutReturnEnPage() {
  return (
    <Suspense>
      <BrandCheckoutReturn />
    </Suspense>
  )
}

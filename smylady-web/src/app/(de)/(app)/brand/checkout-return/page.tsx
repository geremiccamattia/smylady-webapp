import { Suspense } from 'react'
import type { Metadata } from 'next'
import BrandCheckoutReturn from '@/views/brand/BrandCheckoutReturn'
/*
 * Rückkehr aus dem Stripe Checkout für Brand-Aufträge, die in der App bezahlt
 * werden (returnPath der App). Bewusst unter (app): Die Route-Gruppe erzwingt
 * keinen Login; /brand/checkout-return steht in publicPaths (services/api.ts).
 *
 * Nicht indexieren, nicht in die Sitemap, nirgends verlinken. Die Adresse kann
 * kurz eine session_id tragen: nicht als Referrer weitergeben.
 */

export const metadata: Metadata = {
  title: 'Zahlung',
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
}

export default function BrandCheckoutReturnPage() {
  // useSearchParams braucht eine Suspense-Grenze.
  return (
    <Suspense>
      <BrandCheckoutReturn />
    </Suspense>
  )
}

'use client'

import { useEffect } from 'react'
import { useSearchParams } from 'next/navigation'
import { useTranslation } from 'react-i18next'
import { CheckCircle, Info, XCircle } from 'lucide-react'

/**
 * Rückkehrseite für das Bezahlen eines Brand-Auftrags aus der App.
 *
 * Die App öffnet das gehostete Stripe Checkout in einem In-App-Browser; Stripe
 * leitet danach hierher zurück (?payment=success&session_id=… bzw.
 * ?payment=cancelled). Bewusst schlank: kein Login, kein BrandGate, kein
 * API-Aufruf, keine Auftragsdaten, kein Tracking. Den echten Stand zeigt die
 * App.
 */
export default function BrandCheckoutReturn() {
  const { t } = useTranslation()
  const searchParams = useSearchParams()
  const payment = searchParams.get('payment')

  // session_id gehört nicht in Verlauf oder Weitergabe: sofort aus der Adresse
  // nehmen, nirgends anzeigen oder protokollieren. payment bleibt stehen.
  useEffect(() => {
    try {
      const url = new URL(window.location.href)
      if (!url.searchParams.has('session_id')) return
      url.searchParams.delete('session_id')
      window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}${url.hash}`)
    } catch {
      // Ohne History-API bleibt die Adresse, wie sie ist.
    }
  }, [])

  if (payment === 'success') {
    return (
      <div className="container max-w-md mx-auto py-12 px-4 text-center">
        <CheckCircle className="h-24 w-24 mx-auto text-green-500 mb-6" aria-hidden="true" />
        <h1 className="text-2xl font-bold mb-2">
          {t('brandCheckoutReturn.successTitle', { defaultValue: 'Danke!' })}
        </h1>
        <p className="text-muted-foreground">
          {t('brandCheckoutReturn.successText', {
            defaultValue:
              'Wir haben deine Zahlung erhalten bzw. verarbeiten sie gerade. Du kannst dieses Fenster schließen und zur App zurückkehren, dort siehst du den aktuellen Stand.',
          })}
        </p>
      </div>
    )
  }

  if (payment === 'cancelled') {
    return (
      <div className="container max-w-md mx-auto py-12 px-4 text-center">
        <XCircle className="h-24 w-24 mx-auto text-muted-foreground mb-6" aria-hidden="true" />
        <h1 className="text-2xl font-bold mb-2">
          {t('brandCheckoutReturn.cancelledTitle', { defaultValue: 'Zahlung abgebrochen' })}
        </h1>
        <p className="text-muted-foreground">
          {t('brandCheckoutReturn.cancelledText', {
            defaultValue:
              'Die Zahlung wurde abgebrochen. Es wurde nichts abgebucht. Du kannst dieses Fenster schließen und in der App erneut bezahlen.',
          })}
        </p>
      </div>
    )
  }

  return (
    <div className="container max-w-md mx-auto py-12 px-4 text-center">
      <Info className="h-24 w-24 mx-auto text-muted-foreground mb-6" aria-hidden="true" />
      <p className="text-muted-foreground">
        {t('brandCheckoutReturn.neutralText', { defaultValue: 'Du kannst dieses Fenster schließen.' })}
      </p>
    </div>
  )
}

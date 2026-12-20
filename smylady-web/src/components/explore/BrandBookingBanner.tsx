'use client'

import Link from 'next/link'
import { ArrowRight } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import { useLocalePath } from '@/hooks/useLocalePath'

/**
 * Hinweis auf der Explore-Seite: Wer ein Event plant, bucht Creator über die
 * Seite /creator-events.
 *
 * Live-Fassung: für alle Besucher sichtbar, ohne Login und ohne Brand-Prüfung,
 * weil es auf Live noch keine Brand-Registrierung gibt. Aussehen und
 * i18n-Schlüssel wie in der Dev-Fassung (dort nur für Brands, Link auf
 * /brand/orders/new).
 */
export default function BrandBookingBanner() {
  const { t } = useTranslation()
  const localePath = useLocalePath()

  // Umbruch nach der ersten Zeile nur auf Mobil; ab sm normaler Fließtext.
  const title = t('explore.brandBannerTitle', { defaultValue: 'Creator\nfür dein Event' })
  const breakIndex = title.indexOf('\n')
  const titleFirst = breakIndex === -1 ? title : title.slice(0, breakIndex)
  const titleRest = breakIndex === -1 ? '' : title.slice(breakIndex + 1)

  return (
    <div className="flex items-center justify-between gap-3 rounded-xl border border-primary/20 bg-primary/10 p-4">
      <p className="min-w-0 flex-1 text-left font-bold">
        {breakIndex === -1 ? (
          title
        ) : (
          <>
            <span className="block sm:inline">{titleFirst}</span>
            <span className="hidden sm:inline"> </span>
            <span>{titleRest}</span>
          </>
        )}
      </p>
      <Button asChild className="shrink-0 gap-2">
        <Link href={localePath('/creator-events')}>
          {t('explore.brandBannerButton', { defaultValue: 'Jetzt anfragen' })}
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Link>
      </Button>
    </div>
  )
}

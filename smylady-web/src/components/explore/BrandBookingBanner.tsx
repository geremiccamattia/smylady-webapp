'use client'

import Link from 'next/link'
import { ArrowRight } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import { useAuth } from '@/contexts/AuthContext'
import { useLocalePath } from '@/hooks/useLocalePath'

/**
 * Hinweis auf der Explore-Seite: Brands buchen von hier aus Creator für ihr
 * Event (Link auf /brand/orders/new).
 *
 * Grundlage ist isBrand aus GET /users/me (Backend: buildMeResponse). Das
 * Kennzeichen ist gesetzt, wenn das Brand-Profil aktiv ist oder das Konto
 * aktives Mitglied einer aktiven Brand ist. Das entspricht dem BrandGate der
 * Auftragsseite (Standard: nur 'active'). Damit braucht das Banner keine
 * eigene Anfrage.
 *
 * Solange die Anmeldung lädt, ohne Login und für Nicht-Brands rendert es
 * nichts, damit nichts aufblitzt.
 */
export default function BrandBookingBanner() {
  const { t } = useTranslation()
  const localePath = useLocalePath()
  const { user, isLoading } = useAuth()

  if (isLoading || !user?.isBrand) return null

  return (
    <div className="flex items-center justify-between gap-3 rounded-xl border border-primary/20 bg-primary/10 p-4">
      <p className="min-w-0 font-bold">
        {t('explore.brandBannerTitle', { defaultValue: 'Du planst ein Event?' })}
      </p>
      <Button asChild className="shrink-0 gap-2">
        <Link href={localePath('/brand/orders/new')}>
          {t('explore.brandBannerButton', { defaultValue: 'Creator buchen' })}
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Link>
      </Button>
    </div>
  )
}

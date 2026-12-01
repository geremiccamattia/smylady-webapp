'use client'

import { useEffect } from 'react'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { useTranslation } from 'react-i18next'
import { Building2, Clock, Lock, XCircle } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { useAuth } from '@/contexts/AuthContext'
import { useLocalePath } from '@/hooks/useLocalePath'
import { useBrandProfile, type BrandStanding } from '@/hooks/useBrandProfile'
import type { BrandOrderStatus, BrandPaymentStatus, BrandProfileStatus, DeliverableType } from '@/services/brand'

/**
 * Gemeinsame Bausteine der Brand-Seiten: Zugangsprüfung, Status-Badges und
 * die Beschriftung der Auftragsinhalte.
 */

// ───────────────────────────────────────────────────────────────
// Beschriftungen
// ───────────────────────────────────────────────────────────────

export function useBrandLabels() {
  const { t } = useTranslation()

  const orderStatus = (status: BrandOrderStatus): string =>
    ({
      draft: t('brandDashboard.statusDraft', { defaultValue: 'Entwurf' }),
      submitted: t('brandDashboard.statusSubmitted', { defaultValue: 'Eingereicht' }),
      in_review: t('brandDashboard.statusInReview', { defaultValue: 'In Prüfung' }),
      creators_proposed: t('brandDashboard.statusCreatorsProposed', { defaultValue: 'Creator-Vorschlag prüfen' }),
      creators_requested: t('brandDashboard.statusCreatorsRequested', { defaultValue: 'Creator werden angefragt' }),
      offer_sent: t('brandDashboard.statusOfferSent', { defaultValue: 'Angebot erhalten' }),
      awaiting_payment: t('brandDashboard.statusAwaitingPayment', { defaultValue: 'Zahlung ausstehend' }),
      confirmed: t('brandDashboard.statusConfirmed', { defaultValue: 'Gebucht' }),
      completed: t('brandDashboard.statusCompleted', { defaultValue: 'Abgeschlossen' }),
      cancelled: t('brandDashboard.statusCancelled', { defaultValue: 'Storniert' }),
    })[status] ?? status

  const paymentStatus = (status: BrandPaymentStatus): string =>
    ({
      pending: t('brandDashboard.paymentPending', { defaultValue: 'Zahlung offen' }),
      processing: t('brandDashboard.paymentProcessing', { defaultValue: 'Zahlung unterwegs' }),
      paid: t('brandDashboard.paymentPaid', { defaultValue: 'Bezahlt' }),
      failed: t('brandDashboard.paymentFailed', { defaultValue: 'Zahlung fehlgeschlagen' }),
      expired: t('brandDashboard.paymentExpired', { defaultValue: 'Zahlung abgebrochen' }),
      refunded: t('brandDashboard.paymentRefunded', { defaultValue: 'Erstattet' }),
    })[status] ?? status

  const profileStatus = (status: BrandProfileStatus): string =>
    ({
      pending: t('brandDashboard.profilePending', { defaultValue: 'In Prüfung' }),
      active: t('brandDashboard.profileActive', { defaultValue: 'Freigeschaltet' }),
      paused: t('brandDashboard.profilePaused', { defaultValue: 'Pausiert' }),
      rejected: t('brandDashboard.profileRejected', { defaultValue: 'Abgelehnt' }),
      suspended: t('brandDashboard.profileSuspended', { defaultValue: 'Gesperrt' }),
    })[status] ?? status

  const deliverable = (type: DeliverableType): string =>
    ({
      reel: t('brandDashboard.deliverableReel', { defaultValue: 'Reel' }),
      tiktok: t('brandDashboard.deliverableTiktok', { defaultValue: 'TikTok-Video' }),
      feed_post: t('brandDashboard.deliverableFeedPost', { defaultValue: 'Feed-Post' }),
      story: t('brandDashboard.deliverableStory', { defaultValue: 'Story' }),
      youtube_video: t('brandDashboard.deliverableYoutube', { defaultValue: 'YouTube-Video' }),
      photo: t('brandDashboard.deliverablePhoto', { defaultValue: 'Foto' }),
      other: t('brandDashboard.deliverableOther', { defaultValue: 'Sonstiges' }),
    })[type] ?? type

  const gender = (value: string): string =>
    ({
      all: t('brandDashboard.genderAll', { defaultValue: 'Alle' }),
      female: t('brandDashboard.genderFemale', { defaultValue: 'Weiblich' }),
      male: t('brandDashboard.genderMale', { defaultValue: 'Männlich' }),
      diverse: t('brandDashboard.genderDiverse', { defaultValue: 'Divers' }),
    })[value] ?? value

  // Plattformen sind Markennamen und bleiben, wie sie sind. Nur der
  // Sammelposten "Sonstige" (so gespeichert) wird übersetzt.
  const platform = (value: string): string =>
    value === 'Sonstige' ? t('brandDashboard.platformOther', { defaultValue: 'Sonstige' }) : value

  // Die Zahlungsart, wie Stripe sie nennt (payment.paymentMethod). Unbekannte
  // Werte bleiben roh — besser als nichts.
  const paymentMethod = (value: string): string =>
    ({
      card: t('brandDashboard.paymentMethodCard', { defaultValue: 'Karte' }),
      sepa_debit: t('brandDashboard.paymentMethodSepa', { defaultValue: 'SEPA-Lastschrift' }),
      customer_balance: t('brandDashboard.paymentMethodTransfer', { defaultValue: 'Überweisung' }),
    })[value] ?? value

  // Die Codes aus data.missing, wenn das Einreichen an einem unvollständigen
  // Entwurf scheitert (400 von POST /brand-orders/:id/submit).
  const missingField = (code: string): string =>
    ({
      goal: t('brandDashboard.fieldGoal', { defaultValue: 'Ziel der Kampagne' }),
      budget: t('brandDashboard.budgetLabel', { defaultValue: 'Budget' }),
      eventName: t('brandDashboard.fieldEventName', { defaultValue: 'Name des Events' }),
      eventDate: t('brandDashboard.missingEventDate', { defaultValue: 'Datum des Events' }),
      eventDateInPast: t('brandDashboard.missingEventDateInPast', {
        defaultValue: 'Das Event liegt in der Vergangenheit',
      }),
      eventLocation: t('brandDashboard.missingEventLocation', {
        defaultValue: 'der Ort des Events (bitte aus den Vorschlägen der Adresssuche auswählen)',
      }),
      eventImage: t('brandDashboard.missingEventImage', { defaultValue: 'ein Eventbild' }),
      deliverables: t('brandDashboard.missingDeliverables', { defaultValue: 'mindestens ein gewünschter Inhalt' }),
    })[code] ?? code

  // Die Links eines vorgeschlagenen Creators: Plattformnamen bleiben, nur das
  // SYP-Profil hat eine Beschriftung.
  const creatorLink = (key: string): string =>
    ({
      profileUrl: t('brandDashboard.creatorLinkProfile', { defaultValue: 'Profil bei Share Your Party' }),
      instagram: 'Instagram',
      tiktok: 'TikTok',
      youtube: 'YouTube',
      x: 'X',
      linkedin: 'LinkedIn',
      snapchat: 'Snapchat',
      facebook: 'Facebook',
    })[key] ?? key

  const decision = (value: 'pending' | 'accepted' | 'rejected'): string =>
    ({
      pending: t('brandDashboard.decisionPending', { defaultValue: 'Deine Entscheidung steht aus' }),
      accepted: t('brandDashboard.decisionAccepted', { defaultValue: 'Angenommen' }),
      rejected: t('brandDashboard.decisionRejected', { defaultValue: 'Abgelehnt' }),
    })[value] ?? value

  return { orderStatus, paymentStatus, profileStatus, deliverable, gender, platform, paymentMethod, missingField, creatorLink, decision }
}

/** Die Entscheidung der Brand zu einem vorgeschlagenen Creator. */
export function DecisionBadge({ value }: { value: 'pending' | 'accepted' | 'rejected' }) {
  const { decision } = useBrandLabels()
  switch (value) {
    case 'accepted':
      return <Badge className="bg-green-100 text-green-800 hover:bg-green-100">{decision(value)}</Badge>
    case 'rejected':
      return <Badge variant="destructive">{decision(value)}</Badge>
    default:
      return <Badge className="bg-cyan-100 text-cyan-800 hover:bg-cyan-100">{decision(value)}</Badge>
  }
}

// ───────────────────────────────────────────────────────────────
// Badges
// ───────────────────────────────────────────────────────────────

export function OrderStatusBadge({ status }: { status: BrandOrderStatus }) {
  const { orderStatus } = useBrandLabels()
  const label = orderStatus(status)
  switch (status) {
    case 'draft':
      return <Badge variant="outline">{label}</Badge>
    case 'submitted':
    case 'in_review':
      return <Badge className="bg-yellow-100 text-yellow-800 hover:bg-yellow-100">{label}</Badge>
    case 'creators_proposed':
      return <Badge className="bg-cyan-100 text-cyan-800 hover:bg-cyan-100">{label}</Badge>
    case 'creators_requested':
      return <Badge className="bg-blue-100 text-blue-800 hover:bg-blue-100">{label}</Badge>
    case 'offer_sent':
      return <Badge className="bg-purple-100 text-purple-800 hover:bg-purple-100">{label}</Badge>
    case 'awaiting_payment':
      return <Badge className="bg-orange-100 text-orange-800 hover:bg-orange-100">{label}</Badge>
    case 'confirmed':
      return <Badge className="bg-green-100 text-green-800 hover:bg-green-100">{label}</Badge>
    case 'completed':
      return <Badge variant="secondary">{label}</Badge>
    case 'cancelled':
      return <Badge variant="destructive">{label}</Badge>
    default:
      return <Badge variant="outline">{label}</Badge>
  }
}

export function PaymentStatusBadge({ status }: { status: BrandPaymentStatus }) {
  const { paymentStatus } = useBrandLabels()
  const label = paymentStatus(status)
  switch (status) {
    case 'paid':
      return <Badge className="bg-green-100 text-green-800 hover:bg-green-100">{label}</Badge>
    case 'processing':
      return <Badge className="bg-blue-100 text-blue-800 hover:bg-blue-100">{label}</Badge>
    case 'pending':
      return <Badge className="bg-orange-100 text-orange-800 hover:bg-orange-100">{label}</Badge>
    case 'failed':
      return <Badge variant="destructive">{label}</Badge>
    default:
      return <Badge variant="secondary">{label}</Badge>
  }
}

export function ProfileStatusBadge({ status }: { status: BrandProfileStatus }) {
  const { profileStatus } = useBrandLabels()
  const label = profileStatus(status)
  switch (status) {
    case 'active':
      return <Badge className="bg-green-100 text-green-800 hover:bg-green-100">{label}</Badge>
    case 'pending':
      return <Badge className="bg-yellow-100 text-yellow-800 hover:bg-yellow-100">{label}</Badge>
    default:
      return <Badge variant="destructive">{label}</Badge>
  }
}

// ───────────────────────────────────────────────────────────────
// Statusanzeige
// ───────────────────────────────────────────────────────────────

export function StatusPanel({
  icon,
  title,
  description,
  action,
}: {
  icon: React.ReactNode
  title: string
  description: string
  action?: React.ReactNode
}) {
  return (
    <div className="text-center py-10 px-4">
      <div className="mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-full bg-gradient-to-r from-[#ff720e] via-[#ff4d3c] to-[#e9548c]">
        {icon}
      </div>
      <h1 className="text-xl font-bold mb-2">{title}</h1>
      <p className="text-muted-foreground text-sm mb-6 max-w-md mx-auto">{description}</p>
      {action}
    </div>
  )
}

export function LoadingBars() {
  return (
    <div className="space-y-3">
      <div className="h-10 bg-muted animate-pulse rounded-md" />
      <div className="h-10 bg-muted animate-pulse rounded-md" />
      <div className="h-10 bg-muted animate-pulse rounded-md" />
    </div>
  )
}

/** Steht dort, wo ein Mitglied eine Inhaber-Aktion nicht sieht oder nicht nutzen kann. */
export function OwnerOnlyHint({ text }: { text?: string }) {
  const { t } = useTranslation()
  return (
    <p className="flex items-start gap-2 text-sm text-muted-foreground">
      <Lock className="h-4 w-4 shrink-0 mt-0.5" />
      <span>{text ?? t('brandTeam.ownerOnly', { defaultValue: 'Das kann nur der Inhaber der Brand.' })}</span>
    </p>
  )
}

// ───────────────────────────────────────────────────────────────
// Zugangsprüfung
// ───────────────────────────────────────────────────────────────

/**
 * Zeigt die Kinder nur für ein AKTIVES Brand-Profil.
 *
 * Alle anderen Zustände bekommen eine Erklärung statt eines Fehlers:
 * - kein Profil: Hinweis auf die Brand-Registrierung
 * - in Prüfung: Wartehinweis, die Aufträge sind bis zur Freischaltung gesperrt
 * - pausiert/abgelehnt/gesperrt: Hinweis, sich an uns zu wenden
 *
 * Ein Gast geht auf /login, mit der aktuellen Seite als Rücksprung (?next=):
 * So landet eine Brand mit abgelaufener Sitzung nach dem Login wieder auf
 * dem Auftrag aus der Angebotsmail. Der 401-Interceptor greift hier nicht,
 * weil useBrandProfile ohne Nutzer gar keinen Request absetzt — vorher sah
 * ein Gast deshalb "Noch kein Brand-Profil" statt der Anmeldung.
 *
 * `allow` erweitert die erlaubten Zustände — die Profilseite etwa soll auch
 * eine Brand in Prüfung bearbeiten können.
 */
export function BrandGate({
  children,
  allow = ['active'],
}: {
  children: React.ReactNode
  allow?: BrandStanding[]
}) {
  const { t } = useTranslation()
  const localePath = useLocalePath()
  const { standing, role, isError, refetch } = useBrandProfile()
  const { user, isLoading: authLoading } = useAuth()
  const router = useRouter()
  const pathname = usePathname()

  const guest = !authLoading && !user
  const loginBase = localePath('/login')
  useEffect(() => {
    if (!guest) return
    // Die Query gehört zum Rücksprung: Nach der Rückkehr aus dem Checkout
    // (?payment=success) darf der Login sie nicht verschlucken. Bewusst aus
    // window statt useSearchParams — das verlangte eine Suspense-Grenze um
    // jede Seite, die das Gate nutzt.
    const search = typeof window !== 'undefined' ? window.location.search : ''
    router.replace(`${loginBase}?next=${encodeURIComponent(pathname + search)}`)
  }, [guest, loginBase, pathname, router])

  if (guest) {
    return (
      <Card>
        <CardContent className="p-6">
          <LoadingBars />
        </CardContent>
      </Card>
    )
  }

  if (isError) {
    return (
      <Card>
        <CardContent className="p-6">
          <StatusPanel
            icon={<XCircle className="h-8 w-8 text-white" />}
            title={t('common.error', { defaultValue: 'Fehler' })}
            description={t('brandDashboard.loadFailed', {
              defaultValue: 'Das Brand-Profil lässt sich gerade nicht laden. Bitte versuche es später erneut.',
            })}
            action={
              <Button variant="outline" onClick={() => refetch()}>
                {t('common.retry', { defaultValue: 'Erneut versuchen' })}
              </Button>
            }
          />
        </CardContent>
      </Card>
    )
  }

  if (!standing) {
    return (
      <Card>
        <CardContent className="p-6">
          <LoadingBars />
        </CardContent>
      </Card>
    )
  }

  if (allow.includes(standing)) return <>{children}</>

  if (standing === 'none') {
    return (
      <Card>
        <CardContent className="p-6">
          <StatusPanel
            icon={<Building2 className="h-8 w-8 text-white" />}
            title={t('brandDashboard.noProfileTitle', { defaultValue: 'Noch kein Brand-Profil' })}
            description={t('brandDashboard.noProfileDesc', {
              defaultValue:
                'Dieser Bereich ist für Marken. Registriere dein Unternehmen, um Aufträge an Creator zu vergeben.',
            })}
            action={
              <Link href={localePath('/register/brand')}>
                <Button variant="gradient">
                  {t('brandDashboard.noProfileButton', { defaultValue: 'Als Marke registrieren' })}
                </Button>
              </Link>
            }
          />
        </CardContent>
      </Card>
    )
  }

  if (standing === 'pending') {
    return (
      <Card>
        <CardContent className="p-6">
          <StatusPanel
            icon={<Clock className="h-8 w-8 text-white" />}
            title={t('brandDashboard.pendingTitle', { defaultValue: 'Das Brand-Profil wird geprüft.' })}
            description={t('brandDashboard.pendingDesc', {
              defaultValue:
                'Wir sehen uns die Angaben an und schalten die Brand zeitnah frei. Danach lassen sich hier Aufträge anlegen.',
            })}
            action={
              <div className="flex gap-2 justify-center flex-wrap">
                {/* Das Profil ändert nur der Inhaber; das Team sehen alle. */}
                {role === 'owner' && (
                  <Link href={localePath('/brand/profile')}>
                    <Button variant="outline">
                      {t('brandDashboard.editProfile', { defaultValue: 'Profil bearbeiten' })}
                    </Button>
                  </Link>
                )}
                <Link href={localePath('/brand/team')}>
                  <Button variant="outline">{t('brandTeam.title', { defaultValue: 'Team' })}</Button>
                </Link>
              </div>
            }
          />
        </CardContent>
      </Card>
    )
  }

  return (
    <Card>
      <CardContent className="p-6">
        <StatusPanel
          icon={<Lock className="h-8 w-8 text-white" />}
          title={t('brandDashboard.blockedTitle', { defaultValue: 'Das Brand-Profil ist derzeit nicht aktiv.' })}
          description={t('brandDashboard.blockedDesc', {
            defaultValue: 'Aufträge sind im Moment nicht möglich. Bei Fragen melde dich bei office@shareyourparty.de.',
          })}
          action={
            <Link href={localePath('/explore')}>
              <Button variant="outline">{t('brandRegister.doneButton', { defaultValue: 'Events entdecken' })}</Button>
            </Link>
          }
        />
      </CardContent>
    </Card>
  )
}

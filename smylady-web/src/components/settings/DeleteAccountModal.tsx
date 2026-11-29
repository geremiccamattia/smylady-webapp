'use client'

import { useState } from 'react'
import Link from 'next/link'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useToast } from '@/hooks/use-toast'
import { authService } from '@/services/auth'
import { useAuth } from '@/contexts/AuthContext'
import { useLocalePath } from '@/hooks/useLocalePath'
import { useBrandProfile } from '@/hooks/useBrandProfile'
import { brandErrorStatus, readBrandError, readBrandTeamError } from '@/services/brand'
import { Loader2, AlertTriangle, Trash2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'

const SUPPORT_EMAIL = 'office@shareyourparty.de'
const SUPPORT_MAILTO = `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent('Konto löschen')}`

/*
 * Löschsperren (409): Das Backend schickt neben dem deutschen `message` ein
 * stabiles `code` (ACCOUNT_DELETION_BLOCK_CODE in constants/errors/user.ts).
 * Bekannte Codes werden übersetzt; die deutschen Rückfalltexte sind wörtlich
 * die des Backends (account-deletion-blocks.ts, brand/brand-account-deletion.ts).
 */
type DeletionBlockKey = 'brandTeam' | 'brandOrders' | 'futureEvents' | 'openPayout'

const DELETION_BLOCK_KEYS: Record<string, DeletionBlockKey> = {
  DELETION_BLOCKED_BRAND_TEAM: 'brandTeam',
  DELETION_BLOCKED_BRAND_ORDERS: 'brandOrders',
  DELETION_BLOCKED_FUTURE_EVENTS: 'futureEvents',
  DELETION_BLOCKED_OPEN_PAYOUT: 'openPayout',
}

const DELETION_BLOCK_DEFAULTS: Record<DeletionBlockKey, string> = {
  brandTeam:
    'Du bist Inhaber einer Brand mit weiteren Mitgliedern. Übertrage zuerst die Inhaberschaft an ein Mitglied, dann kannst du dein Konto löschen.',
  brandOrders:
    'Dein Konto kann nicht gelöscht werden, solange Aufträge deiner Brand offen oder bezahlt sind. Bitte wende dich an den Support, wir helfen dir dabei.',
  futureEvents:
    'Dein Konto kann nicht gelöscht werden, solange du Events in der Zukunft mit gebuchten Tickets hast. Bitte wende dich an den Support, wir helfen dir dabei.',
  openPayout:
    'Dein Konto kann nicht gelöscht werden, solange Auszahlungen für deine Aufträge offen sind. Bitte wende dich an den Support, wir helfen dir dabei.',
}

/** Der Fall zum Feld `code` der Fehlerantwort, sonst undefined (unbekannt oder fehlend). */
function deletionBlockKey(error: unknown): DeletionBlockKey | undefined {
  const code = (error as { response?: { data?: { code?: unknown } } })?.response?.data?.code
  if (typeof code !== 'string' || !Object.prototype.hasOwnProperty.call(DELETION_BLOCK_KEYS, code)) return undefined
  return DELETION_BLOCK_KEYS[code]
}

/*
 * Die 400-Fälle der Bestätigung haben kein Codefeld ({ data, status, message })
 * und sind deshalb nur am Text erkennbar:
 *   DELETION_CONFIRMATION_REQUIRED: „Bitte bestätige die Löschung mit dem Code
 *     aus der E-Mail oder mit deinem Passwort."
 *   DELETION_OTP_INVALID: „Der Code ist ungültig oder abgelaufen."
 * Geprüft wird auf Wortteile statt auf den genauen Satz, damit eine leichte
 * Umformulierung im Backend nicht stillschweigend durchrutscht.
 */
function isConfirmationRequired(message: string): boolean {
  return /DELETION_CONFIRMATION_REQUIRED|bestätige die Löschung|confirm the deletion/i.test(message)
}

function isCodeInvalid(message: string): boolean {
  return /\bcode\b/i.test(message) && /falsch|ungültig|abgelaufen|invalid|expired|wrong|incorrect/i.test(message)
}

interface DeleteAccountModalProps {
  open: boolean
  onClose: () => void
}

/**
 * Kontolöschung in zwei Schritten (K6, API-Vertrag 05.11.2026):
 * 1. „Code anfordern" → POST /users/request-deletion schickt einen Code an die
 *    Konto-E-Mail.
 * 2. Code eingeben → DELETE /users mit Body { otp }.
 * Ein gestohlenes Token allein reicht damit nicht mehr, um ein Konto zu löschen.
 */
export function DeleteAccountModal({ open, onClose }: DeleteAccountModalProps) {
  const { t } = useTranslation()
  const { toast } = useToast()
  const { user, logout } = useAuth()
  const localePath = useLocalePath()
  const [step, setStep] = useState<'request' | 'confirm'>('request')
  const [otp, setOtp] = useState('')
  const [loading, setLoading] = useState(false)
  const [deleteError, setDeleteError] = useState<string | null>(null)
  // 409: Das Backend sperrt die Löschung (offene Aufträge, künftige Events mit
  // Tickets, offene Auszahlung) — dann steht über dem Servertext eine Überschrift.
  const [deleteBlocked, setDeleteBlocked] = useState(false)
  // 409 vom Lösch-Endpunkt: Ein Inhaber mit Team muss die Brand erst übertragen.
  // Die Meldung nennt die Inhaberschaft nur in diesem Fall, nicht bei offenen Aufträgen.
  const [showTeamLink, setShowTeamLink] = useState(false)
  // Jeder andere 409, etwa offene Aufträge: Hier hilft nur der Support weiter.
  const [showSupportLink, setShowSupportLink] = useState(false)
  const { role } = useBrandProfile()

  const resetErrors = () => {
    setDeleteError(null)
    setDeleteBlocked(false)
    setShowTeamLink(false)
    setShowSupportLink(false)
  }

  /**
   * Gemeinsame Fehleranzeige beider Schritte (Code anfordern, endgültig löschen):
   *   409  → Überschrift + Sperrtext + Link zum Team oder zum Support.
   *          Sperrtext: bei bekanntem `code` übersetzt (settings.deleteBlocked.*),
   *          sonst der Servertext unverändert. Team-Link bei
   *          DELETION_BLOCKED_BRAND_TEAM oder wenn der Servertext die
   *          Inhaberschaft nennt.
   *   ≥500 → übersetzter Hinweis statt des rohen Servertexts
   *   sonst → Servertext bzw. Drossel-/Rückfalltext wie bisher
   * Schrittspezifische Fälle (400/401 der Bestätigung) behandelt handleDelete vorher.
   */
  const showServerError = (error: unknown) => {
    const status = brandErrorStatus(error)
    if (status === 409) {
      const serverMessage = readBrandTeamError(error, t('errors.general'), t('common.rateLimited'))
      const blockKey = deletionBlockKey(error)
      const teamRule = blockKey === 'brandTeam' || /inhaberschaft/i.test(serverMessage)
      setDeleteBlocked(true)
      setDeleteError(
        blockKey
          ? t(`settings.deleteBlocked.${blockKey}`, { defaultValue: DELETION_BLOCK_DEFAULTS[blockKey] })
          : serverMessage,
      )
      setShowTeamLink(teamRule)
      setShowSupportLink(!teamRule)
      return
    }
    if (status !== undefined && status >= 500) {
      setDeleteError(
        t('settings.deleteFailed', {
          defaultValue:
            'Das Konto konnte gerade nicht gelöscht werden. Bitte versuche es später erneut oder wende dich an den Support.',
        }),
      )
      return
    }
    setDeleteError(readBrandTeamError(error, t('errors.general'), t('common.rateLimited')))
  }

  const handleRequestCode = async () => {
    setLoading(true)
    resetErrors()
    try {
      await authService.requestAccountDeletion()
      setStep('confirm')
      toast({
        title: t('settings.deleteCodeSent', { defaultValue: 'Code gesendet' }),
        description: t('settings.deleteCodeSentDesc', {
          email: user?.email ?? '',
          defaultValue: 'Wir haben dir einen Bestätigungscode an deine E-Mail-Adresse geschickt.',
        }),
      })
    } catch (error: unknown) {
      // Bei 409 bleibt der Schritt 'request': Es wurde kein Code verschickt.
      showServerError(error)
    } finally {
      setLoading(false)
    }
  }

  const handleDelete = async () => {
    const code = otp.trim()
    if (!code) return

    setLoading(true)
    resetErrors()
    try {
      await authService.deleteAccount(code)
      toast({
        title: t('settings.accountDeleted'),
        description: t('settings.accountDeletedDesc'),
      })
      handleClose()
      // Logout and redirect
      logout()
    } catch (error: unknown) {
      const status = brandErrorStatus(error)
      if (status === 401) {
        setDeleteError(t('settings.deleteCodeInvalid', { defaultValue: 'Der Code ist falsch oder abgelaufen.' }))
        return
      }
      if (status === 400) {
        // Nur die Code-Meldung des Servers gilt als falscher Code; jede andere
        // 400 zeigt den Servertext.
        const serverMessage = readBrandError(error, '')
        if (isConfirmationRequired(serverMessage)) {
          setDeleteError(
            t('settings.deleteConfirmationRequired', {
              defaultValue: 'Bitte bestätige die Löschung mit einem Code oder deinem Passwort.',
            }),
          )
        } else if (isCodeInvalid(serverMessage)) {
          setDeleteError(t('settings.deleteCodeInvalid', { defaultValue: 'Der Code ist falsch oder abgelaufen.' }))
        } else {
          setDeleteError(serverMessage || t('errors.general'))
        }
        return
      }
      showServerError(error)
    } finally {
      setLoading(false)
    }
  }

  const handleClose = () => {
    setStep('request')
    setOtp('')
    setLoading(false)
    resetErrors()
    onClose()
  }

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-destructive">
            <Trash2 className="h-5 w-5" />
            {t('settings.deleteAccount')}
          </DialogTitle>
          <DialogDescription>
            {t('settings.cannotBeUndone')}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-4">
          <div className="bg-destructive/10 border border-destructive/20 rounded-lg p-4 flex gap-3">
            <AlertTriangle className="h-5 w-5 text-destructive shrink-0 mt-0.5" />
            <div className="text-sm space-y-2">
              <p className="font-medium text-destructive">{t('settings.warning')}</p>
              <p className="text-muted-foreground">
                {t('settings.deleteWarningDesc')}
              </p>
              <ul className="list-disc list-inside text-muted-foreground space-y-1">
                <li>{t('settings.deleteInfo1')}</li>
                <li>{t('settings.deleteInfo2')}</li>
                <li>{t('settings.deleteInfo3')}</li>
                <li>{t('settings.deleteInfo4')}</li>
                {role === 'owner' && (
                  <li>
                    {t('settings.deleteInfoBrand', {
                      defaultValue: 'Deine Brand wird gelöscht. Das geht nur, wenn kein Team besteht und keine Aufträge offen oder bezahlt sind.',
                    })}
                  </li>
                )}
                <li>{t('settings.deleteInfo5')}</li>
              </ul>
              <p className="text-xs text-muted-foreground">
                {t('settings.deleteRetentionNote', {
                  defaultValue:
                    'Zahlungs- und Ticketdaten müssen wir aus steuerrechtlichen Gründen 7 Jahre aufbewahren (§ 132 BAO). Sie werden pseudonymisiert und nicht mehr mit deinem Namen oder deiner E-Mail-Adresse verknüpft.',
                })}
              </p>
            </div>
          </div>

          {step === 'confirm' && (
            <div className="space-y-2">
              <Label htmlFor="deleteOtp">
                {t('settings.deleteCodeLabel', { defaultValue: 'Bestätigungscode aus der E-Mail' })}
              </Label>
              <Input
                id="deleteOtp"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                placeholder="123456"
                value={otp}
                onChange={(e) => setOtp(e.target.value)}
                disabled={loading}
                maxLength={10}
              />
              <button
                type="button"
                className="text-xs text-primary hover:underline disabled:opacity-50"
                onClick={handleRequestCode}
                disabled={loading}
              >
                {t('settings.deleteCodeResend', { defaultValue: 'Code erneut senden' })}
              </button>
            </div>
          )}

          {deleteError && (
            <div className="bg-destructive/10 border border-destructive/20 rounded-lg p-4 text-sm space-y-1" role="alert">
              {deleteBlocked && (
                <p className="font-medium text-destructive">
                  {t('settings.deleteBlockedTitle', { defaultValue: 'Dein Konto kann gerade nicht gelöscht werden' })}
                </p>
              )}
              <p>{deleteError}</p>
            </div>
          )}

          {showTeamLink && (
            <Link href={localePath('/brand/team')} onClick={handleClose} className="text-sm text-primary hover:underline">
              {t('brandTeam.goToTeam', { defaultValue: 'Zum Team' })}
            </Link>
          )}

          {showSupportLink && (
            <div className="space-y-1">
              <a href={SUPPORT_MAILTO} className="text-sm text-primary hover:underline">
                {t('settings.contactSupport', { defaultValue: 'Support kontaktieren' })}
              </a>
              {/* Der mailto:-Link tut ohne Standard-Mailprogramm nichts. */}
              <p className="text-xs text-muted-foreground">
                {t('settings.orWriteTo', { defaultValue: 'Oder schreibe uns an' })}{' '}
                <span className="select-all">{SUPPORT_EMAIL}</span>
              </p>
            </div>
          )}
        </div>

        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={handleClose} disabled={loading}>
            {t('common.cancel')}
          </Button>
          {step === 'request' ? (
            <Button variant="destructive" onClick={handleRequestCode} disabled={loading}>
              {loading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {t('settings.deleteRequestCode', { defaultValue: 'Code anfordern' })}
            </Button>
          ) : (
            <Button variant="destructive" onClick={handleDelete} disabled={loading || !otp.trim()}>
              {loading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {t('settings.deleteForever')}
            </Button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}

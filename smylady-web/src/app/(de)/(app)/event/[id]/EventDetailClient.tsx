'use client'
import { usePathname, useRouter } from 'next/navigation'
import { useLocalePath } from '@/hooks/useLocalePath'
import Link from 'next/link'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { useEffect, useMemo, useRef } from 'react'
import { eventsService } from '@/services/events'
import { favoritesService } from '@/services/favorites'
import { apiClient } from '@/services/api'
import { Button } from '@/components/ui/button'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { Card, CardContent } from '@/components/ui/card'
import { useToast } from '@/hooks/use-toast'
import { useAuth } from '@/contexts/AuthContext'
import { formatDate, formatPrice, formatEventTime, getInitials, cn, resolveImageUrl, shortenAddress, getMapsSearchUrl, isMultiDayEvent, isEventOver, generateEventSlug } from '@/lib/utils'
import { SITE_URL } from '@/lib/seo'
import { safeExternalUrl } from '@/lib/safeUrl'
import {
  formatPartnerPriceFrom,
  formatPartnerSlotDay,
  groupPartnerSlotsByDay,
  isPartnerEvent,
  partnerBookingUrl,
  partnerDurationLabel,
  partnerLanguageNames,
  partnerName,
  partnerPlacesLabel,
  partnerSlotCountLabel,
  partnerSlotPlacesLabel,
  partnerSlots,
  partnerWebsiteUrl,
} from '@/lib/partnerEvent'
import { isRaffleDrawn } from '@/lib/raffle'
import { safeNextPath } from '@/lib/postLogin'
import { categoryLabel, formatMusicTypes, toStringArray } from '@/lib/eventFields'
import { useState } from 'react'
import EventReviews from '@/components/reviews/EventReviews'
import ReportModal from '@/components/ReportModal'
import { ImageViewer } from '@/components/ImageViewer'
import { PaymentWrapper, usePaymentModal } from '@/components/payment'
import { useCreatePaymentIntent, useBuyFreeEvent } from '@/hooks/useStripe'
import { PurchaseQuestionsDialog } from '@/components/PurchaseQuestionsDialog'
import { OrganizerStatusNotice } from '@/components/events/OrganizerStatusNotice'
import { MarkdownContent } from '@/components/MarkdownContent'
import { CONFIG } from '@/lib/constants'
import type { PurchaseAnswer } from '@/services/stripe'
import { MemoryGallery, MemoryViewer } from '@/components/memories'
import { getUserReaction, type Reaction } from '@/components/emojiReaction/EmojiReactionPicker'
import BoostModal from '@/components/events/BoostModal'
import { EventQrDialog } from '@/components/promo/EventQrDialog'
import { OpeningHours } from '@/components/events/OpeningHours'
import { SlotPicker } from '@/components/events/SlotPicker'
import { normalizeSchedule } from '@/lib/eventSchedule'
import { ticketsService, getRefundPreviewAmounts } from '@/services/tickets'
import { chatService } from '@/services/chat'
import { memoriesService, getMemoryUrl, getMemoryType, getMemoryId, getMemoryDate, getUploadedByInfo, isMemoryHighlighted, resolveUploader, type Memory } from '@/services/memories'
import { useTranslation } from 'react-i18next'
import { useRequireAuth } from '@/hooks/useRequireAuth'
import { useIsAdmin } from '@/hooks/useIsAdmin'
import { format } from 'date-fns'
import { de, enUS } from 'date-fns/locale'
import QRCode from 'react-qr-code'
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogCancel,
  AlertDialogAction,
} from '@/components/ui/alert-dialog'
import {
  ArrowLeft,
  Calendar,
  Clock,
  MapPin,
  Users,
  Heart,
  Share2,
  Ticket,
  Music,
  Info,
  User,
  MessageCircle,
  ScanLine,
  KeyRound,
  Image,
  ExternalLink,
  CheckCircle,
  ShieldCheck,
  Trash2,
  Loader2,
  XCircle,
  Zap,
  Gift,
  PenSquare,
  Star,
  TrendingUp,
  QrCode,
  Languages,
  Timer,
  Globe,
} from 'lucide-react'

interface Props { id: string }

export default function EventDetailClient({ id }: Props) {
  const router = useRouter()
  const localePath = useLocalePath()
  const { t, i18n } = useTranslation()
  const { toast } = useToast()
  const { isAuthenticated, user, isLoading: authLoading } = useAuth()
  const pathname = usePathname()
  // Rücksprungziel für den Login-Hinweis bei nicht öffentlichen Events — nur
  // über den geprüften Helfer aus lib/postLogin.ts.
  const loginNext = safeNextPath(pathname)
  const { requireAuth } = useRequireAuth()
  const [isFavorite, setIsFavorite] = useState(false)
  const [isPurchasing, setIsPurchasing] = useState(false)
  const [imageViewerOpen, setImageViewerOpen] = useState(false)
  const [imageViewerIndex, setImageViewerIndex] = useState(0)
  const [fullscreenMemoryIndex, setFullscreenMemoryIndex] = useState<number | null>(null)
  // Gemeldete Erinnerung aus dem Vollbild (Melde-Dialog).
  const [reportingMemory, setReportingMemory] = useState<Memory | null>(null)
  // 'react' = Einstieg über die Reaktionszeile der Kachel, Picker sofort offen.
  const [fullscreenMemoryAction, setFullscreenMemoryAction] = useState<'react' | undefined>(undefined)
  const [memorySort, setMemorySort] = useState<'newest' | 'popular'>('newest')
  const [showRaffleBanner, setShowRaffleBanner] = useState(true)
  const memoriesRef = useRef<HTMLDivElement>(null)

  // Stripe payment hooks
  const { isOpen: isPaymentOpen, paymentData, openPayment, closePayment } = usePaymentModal()
  const { mutate: createPaymentIntent } = useCreatePaymentIntent()
  const { mutate: buyFreeEvent } = useBuyFreeEvent()

  const [showDeleteDialog, setShowDeleteDialog] = useState(false)
  const [showDeleteSeriesDialog, setShowDeleteSeriesDialog] = useState(false)
  const [isDeletingSeries, setIsDeletingSeries] = useState(false)
  const [isDeleting, setIsDeleting] = useState(false)
  const [showCancelConfirm, setShowCancelConfirm] = useState(false)
  const [showBoostModal, setShowBoostModal] = useState(false)
  // QR-Code zum Aufhängen; der Stand wird erst im Dialog geladen.
  const [showQrDialog, setShowQrDialog] = useState(false)
  const [selectedTierId, setSelectedTierId] = useState<string | null>(null)
  const [questionsDialogOpen, setQuestionsDialogOpen] = useState(false)
  const [pendingAnswers, setPendingAnswers] = useState<PurchaseAnswer[] | undefined>(undefined)
  const [userBalance, setUserBalance] = useState(0)
  const [useBalance, setUseBalance] = useState(true) // Default: an
  // Gewinnspiel-Partner-Einwilligung: bewusst NICHT vorangekreuzt (Art. 7 DSGVO)
  const [rafflePartnerConsent, setRafflePartnerConsent] = useState(false)
  const [drawLoading, setDrawLoading] = useState(false)
  const queryClient = useQueryClient()

  useEffect(() => {
    if (!isAuthenticated) return
    const fetchBalance = async () => {
      try {
        const response = await apiClient.get('/users/balance')
        setUserBalance(response.data?.data?.balance || 0)
      } catch {
        // Nicht kritisch
      }
    }
    fetchBalance()
  }, [isAuthenticated])

  const { data: event, isLoading, error } = useQuery({
    queryKey: ['event', id, isAuthenticated],
    queryFn: async () => {
      // Use public endpoint when not authenticated, authenticated endpoint otherwise
      if (!isAuthenticated) {
        return eventsService.getPublicEventById(id!)
      }
      try {
        return await eventsService.getEventById(id!)
      } catch (err: any) {
        // Stale/expired token — fall back to the public endpoint instead of failing
        if (err?.response?.status === 401) {
          return eventsService.getPublicEventById(id!)
        }
        throw err
      }
    },
    enabled: !!id,
    retry: (failureCount, err: any) => {
      // Don't retry on 403 (visibility restricted)
      if (err?.response?.status === 403) return false
      return failureCount < 2
    },
  })

  // Check if the error is a 403 (visibility restricted - subscriber only / invited only)
  const isAccessDenied = (error as any)?.response?.status === 403

  // Translation helper — falls back to original fields when no translation exists
  const lang = i18n.language?.substring(0, 2) || 'de'
  const tr = (event as any)?.translations?.[lang]

  // Calculate derived values that depend on event
  // Backend returns userId (not creator), so check both for compatibility
  // userId can be a populated object OR a plain string (ObjectId)
  const creatorData = event?.creator || event?.userId
  const creator = creatorData && typeof creatorData !== 'string' ? creatorData : null
  const creatorId = creatorData
    ? (typeof creatorData === 'string'
        ? creatorData
        : ((creatorData as any)._id || (creatorData as any).id || null))
    : null
  // Veranstalter-Bewertung: Das Backend entscheidet über `display`, ob der
  // Durchschnitt gezeigt werden darf (erst ab 3 Bewertungen) und liefert average
  // darunter gar nicht mit. Die Schwelle wird hier bewusst NICHT nachgebaut.
  const organizerRating = event?.organizerRating
  const organizerReviewCount = organizerRating?.count ?? 0
  const organizerAverage =
    organizerRating?.display === true && typeof organizerRating.average === 'number'
      ? organizerRating.average
      : null
  // Gleiches Muster wie in RaffleTermsPage: EN bekommt den Punkt als
  // Dezimaltrennzeichen, sonst die österreichische Variante.
  const numberLocale = i18n.language?.startsWith('en') ? 'en-GB' : 'de-AT'

  const currentUserId = user ? (user._id || user.id) : null
  const isOwner = !!(currentUserId && creatorId && currentUserId === creatorId)
  const isAdmin = useIsAdmin()
  const eventHasStarted = event ? new Date(event.eventDate) <= new Date() : false
  const eventId = event?._id || event?.id || id

  // Check if this is an external/Ticketmaster event
  const isExternalEvent = event?.isTicketmaster || event?.isExternalEvent || event?.source === 'ticketmaster'
  const isDoorPayment = event?.paymentType === 'door'
  // Anwesenheitshinweise gelten nur für Verlosungen, die vor Ort stattfinden.
  const isDrawOnSite = event?.raffleDrawOnSite === true
  // Geprüft, bevor daraus ein window.open() wird: Der useEffect unten feuert ohne
  // Zutun des Besuchers, ein javascript:-Wert liefe also allein beim Seitenaufruf.
  const externalUrl = safeExternalUrl(event?.ticketmasterUrl || event?.externalUrl)

  // Partner-Event (z.B. Secret Mission): bleibt auf dieser Seite, kein Auto-Redirect
  // wie bei Ticketmaster. Statt Ticketkauf ein Buchungsbutton zum Partner.
  const isPartner = isPartnerEvent(event)
  const partnerLabel = partnerName(event)
  const bookingUrl = isPartner ? partnerBookingUrl(event) : null
  const partnerWebsite = isPartner ? partnerWebsiteUrl(event) : null
  const partnerPrice = isPartner ? formatPartnerPriceFrom(event, t) : null
  const partnerDuration = isPartner ? partnerDurationLabel(event?.partnerInfo, t) : null
  const partnerLanguages = isPartner ? partnerLanguageNames(event?.partnerInfo, t) : null
  const partnerPlaces = isPartner ? partnerPlacesLabel(event?.partnerInfo, t) : null
  // Ein Partner-Event steht für das Angebot; die Termine wählt man hier. Jeder
  // Termin hat seinen eigenen Buchungslink beim Partner.
  const partnerSlotList = isPartner ? partnerSlots(event) : []
  const partnerSlotDays = groupPartnerSlotsByDay(partnerSlotList)
  const hasPartnerSlots = partnerSlotList.length > 0
  const openBooking = () => {
    // Mit Terminliste führt der Hauptbutton zur Auswahl statt direkt zum Partner.
    if (hasPartnerSlots) {
      document.getElementById('partner-slots')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
      return
    }
    if (bookingUrl) window.open(bookingUrl, '_blank', 'noopener,noreferrer')
  }

  // Redirect to external URL if this is a Ticketmaster/external event
  useEffect(() => {
    window.dataLayer = window.dataLayer || []
    window.dataLayer.push({ event: 'event_detail_view', event_id: id })
  }, [id])

  // Auto-scroll to reviews section when linked via #reviews (e.g. review reminder notification)
  useEffect(() => {
    if (window.location.hash === '#reviews' && !isLoading) {
      const timer = setTimeout(() => {
        document.getElementById('reviews')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
      }, 500) // Warten bis die Seite geladen ist
      return () => clearTimeout(timer)
    }
  }, [isLoading])

  useEffect(() => {
    if (isExternalEvent && !isPartner && externalUrl) {
      window.open(externalUrl, '_blank', 'noopener,noreferrer')
      // Navigate back to explore page after opening external link
      router.replace('/explore')
    }
  }, [isExternalEvent, isPartner, externalUrl, router])

  /*
   * Erste verfügbare Ticketkategorie vorbelegen — aber eine getroffene Auswahl
   * nie überschreiben.
   *
   * Der Effekt lief vorher bei jeder neuen `event`-Referenz, also auch bei
   * jedem Refetch des Queries (etwa beim Zurückwechseln in den Tab). Wer
   * Kategorie 3 gewählt hatte, sprang dadurch unvermittelt auf die erste
   * zurück — unmittelbar vor dem Kauf.
   *
   * Neu gesetzt wird nur noch, wenn es gute Gründe gibt: Es ist noch nichts
   * gewählt, die gewählte Kategorie gibt es nicht mehr, oder sie ist inzwischen
   * ausverkauft. In allen drei Fällen zeigt das Formular sonst etwas an, das
   * sich nicht kaufen lässt.
   */
  useEffect(() => {
    const tiers = event?.ticketTiers
    if (!tiers || tiers.length === 0) return

    const isAvailable = (tier: any) => tier.quantity == null || tier.soldCount < tier.quantity
    const current = selectedTierId ? tiers.find((tier: any) => tier._id === selectedTierId) : undefined
    if (current && isAvailable(current)) return

    const firstAvailable = tiers.find(isAvailable)
    if (firstAvailable) {
      setSelectedTierId(firstAvailable._id)
    }
  }, [event, selectedTierId])

  const { data: raffleStatus } = useQuery({
    queryKey: ['raffleStatus', eventId],
    queryFn: async () => {
      const response = await apiClient.get(`/events/${eventId}/raffle/status`)
      // Backend wraps payloads as { success, data }, like every other endpoint in this app
      // (see eventsService.ts) — unwrap it here so every consumer of raffleStatus below
      // (info box, draw button, sticky bar) sees the same flat shape.
      return response.data?.data ?? response.data
    },
    enabled: !!event?.isRaffle,
  })

  // Quelle ist bewusst die Status-Route, nicht event.raffleStatus: die Detailseite
  // holt den Status separat, und nur diese Antwort ist nach einer Ziehung aktuell.
  const isRaffleAlreadyDrawn = isRaffleDrawn(raffleStatus)

  // Fetch user's ticket for this event (for uploading memories)
  // MUST be called before any conditional returns to follow React hook rules
  const { data: userTicket } = useQuery({
    queryKey: ['userTicketForEvent', id, user?.id || user?._id, isOwner],
    queryFn: async () => {
      // First try to get organizer ticket if user is owner
      if (isOwner) {
        try {
          const result = await memoriesService.getOrganizerTicket(eventId!)
          if (result?.ticketId) return result
        } catch {
          // Organizer ticket failed, fall through to regular ticket check
        }
      }
      // For regular users (or organizer fallback), get their purchased ticket
      try {
        const tickets = await ticketsService.getUserTickets()
        const ticket = tickets?.find((t: any) => {
          const ticketEventId = t.event && typeof t.event === 'object' ? (t.event._id || t.event.id) : t.event
          return ticketEventId === eventId
        })
        if (ticket) return { ticketId: ticket._id || ticket.id }
      } catch {
        // No purchased ticket found
      }
      // Last resort for organizer: try organizer ticket even if isOwner check failed
      // (handles cases where creator field format differs)
      if (!isOwner && currentUserId) {
        try {
          const result = await memoriesService.getOrganizerTicket(eventId!)
          if (result?.ticketId) return result
        } catch {
          // Not an organizer, ignore 403
        }
      }
      return null
    },
    enabled: !!id && !!user && !!event,
  })

  /*
   * Fetch event memories - public endpoint, visible without a ticket
   * MUST be called before any conditional returns to follow React hook rules
   *
   * `eventId`, nicht `id`: Die Route läuft unter Slugs der Form
   * „name-abcd1234" (generateEventSlug, letzte acht Zeichen der ObjectId).
   * Mit dem rohen Parameter lief die Anfrage gegen eine ID, die es so nicht
   * gibt — der Zähler stand auf (0) und die Liste darunter erschien nie.
   * eventId stammt aus dem geladenen Event und ist die echte ObjectId; alle
   * anderen Abfragen dieser Datei nutzen sie ebenfalls.
   */
  const { data: eventMemories = [] } = useQuery({
    queryKey: ['eventMemories', eventId],
    queryFn: async () => {
      try {
        return await eventsService.getEventMemories(eventId!)
      } catch (error) {
        /*
         * Der leere Rückgabewert hält die Seite am Leben — ohne Memories
         * fehlt nur dieser Abschnitt. Lautlos darf er aber nicht sein: Genau
         * dieses Schlucken hat die falsche ID oben jahrelang unsichtbar
         * gemacht, denn eine leere Liste sieht aus wie „es gibt keine".
         */
        console.error('[EventDetail] Memories konnten nicht geladen werden', { eventId, error })
        return []
      }
    },
    enabled: !!eventId && eventHasStarted,
  })

  /*
   * Teilnehmer des Events — als Namensquelle für die Memories.
   *
   * Die Liste oben kommt aus GET /events/:id/memories, dem öffentlichen
   * Endpunkt. Der liefert `uploadedBy` nur mit `_id`, ohne Name und Bild;
   * GET /tickets/:ticketId/memories (von MemoryGallery benutzt) liefert das
   * vollständige Objekt. Deshalb blieb der Kopfbereich des Viewers hier leer,
   * während er in der Ticket-Galerie stimmte.
   *
   * Statt die Memories einzeln nachzuladen, wird aus dieser einen Liste
   * aufgelöst — dieselbe Quelle, die MemoryGallery ohnehin schon für die
   * Personenmarkierung abruft, und dieselbe, über die das Reaktions-Modal
   * seine Namen auflöst.
   */
  const { data: eventParticipants = [] } = useQuery({
    queryKey: ['eventParticipants', eventId],
    queryFn: () => memoriesService.getEventParticipants(eventId!),
    enabled: !!eventId && eventHasStarted,
  })

  useEffect(() => {
    if (window.location.hash.includes('memories')) {
      const timer = setTimeout(() => {
        memoriesRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
        // Clean up double hash
        history.replaceState(null, '', window.location.pathname + '#memories')
      }, 500)
      return () => clearTimeout(timer)
    }
  }, [eventMemories])

  /*
   * Sortierung der Gesamtliste — vorher sortierten die Schalter nur die
   * eigenen Memories in der MemoryGallery darüber. Kacheln UND Vollbild
   * arbeiten auf dieser Liste, damit der Index beider zusammenpasst.
   *
   * „Beliebteste" zählt die Reaktionen: Im öffentlichen Endpunkt ist `likes`
   * dieselbe Liste wie `reactions`, beides zu addieren zählte doppelt.
   */
  const sortedEventMemories = useMemo<Memory[]>(() => {
    const list = [...(eventMemories as Memory[])]
    if (memorySort === 'popular') {
      return list.sort((a, b) => (b.reactions?.length || 0) - (a.reactions?.length || 0))
    }
    return list.sort(
      (a, b) => new Date(getMemoryDate(b)).getTime() - new Date(getMemoryDate(a)).getTime(),
    )
  }, [eventMemories, memorySort])

  /*
   * Was es bisher nur in der MemoryGallery gab (eigene Memories löschen,
   * hervorheben, Personen markieren), jetzt aus dem Vollbild der Gesamtliste.
   * Die Galerie zeigt auf der Eventseite keine Kacheln mehr.
   *
   * `ticketId` steht an jeder Memory der Gesamtliste — eigene Memories
   * liegen am eigenen Ticket.
   */
  const isOwnEventMemory = (memory: Memory) =>
    !!currentUserId &&
    getUploadedByInfo(memory)._id?.toString() === currentUserId.toString()

  const refreshEventMemories = () => {
    queryClient.invalidateQueries({ queryKey: ['eventMemories', eventId] })
    if (userTicket?.ticketId) {
      queryClient.invalidateQueries({ queryKey: ['memories', userTicket.ticketId] })
    }
  }

  const deleteMemoryMutation = useMutation({
    mutationFn: (memory: Memory) =>
      memoriesService.deleteMemory(memory.ticketId || '', getMemoryId(memory)),
    onSuccess: () => {
      setFullscreenMemoryIndex(null)
      setFullscreenMemoryAction(undefined)
      refreshEventMemories()
      toast({ title: t('common.success'), description: t('memories.deleted') })
    },
    onError: () => {
      toast({ title: t('common.error'), description: t('memories.deleteError'), variant: 'destructive' })
    },
  })

  const highlightMemoryMutation = useMutation({
    mutationFn: (memory: Memory) =>
      memoriesService.toggleHighlight(memory.ticketId || '', getMemoryId(memory)),
    onSuccess: refreshEventMemories,
    onError: () => {
      toast({ title: t('common.error'), description: t('memories.highlightError'), variant: 'destructive' })
    },
  })

  const tagMemoryMutation = useMutation({
    mutationFn: ({ memory, userId, x, y }: { memory: Memory; userId: string; x: number; y: number }) =>
      memoriesService.addPhotoTag(memory.ticketId || '', getMemoryId(memory), userId, x, y),
    onSuccess: () => {
      refreshEventMemories()
      toast({ title: t('common.success'), description: t('memories.personTagged') })
    },
    onError: () => {
      toast({ title: t('common.error'), description: t('memories.markError'), variant: 'destructive' })
    },
  })

  // Fetch user's purchased ticket for this event (to display ticket info on event page)
  const { data: purchasedTicket } = useQuery({
    queryKey: ['purchasedTicketForEvent', id, user?.id || user?._id],
    queryFn: async () => {
      const tickets = await ticketsService.getMyTickets()
      const ticket = tickets?.find((t: any) => {
        const ticketEventId = t.event && typeof t.event === 'object'
          ? (t.event._id || t.event.id)
          : (t.eventId || t.event)
        return ticketEventId === eventId ||
               ticketEventId === event?._id ||
               ticketEventId === event?.id
      })
      return ticket || null
    },
    // Auch für Creator/Admin laden — sie sehen denselben Ticket-CTA wie normale User
    // und sollen nach dem Kauf "Ticket anzeigen" statt erneut "Bin dabei" bekommen.
    enabled: !!id && !!user && !!event,
  })

  /*
   * Freiwillige Zeitfenster. Die Slots stehen nicht in der Eventantwort und
   * werden nur geholt, wenn das Event welche haben kann (Dauer gesetzt und
   * Öffnungszeiten je Tag vorhanden) und noch kein Ticket gekauft ist — die
   * Wahl danach läuft über die Ticketansicht.
   */
  const eventHasSlots = !!event?.slotDurationMinutes && normalizeSchedule(event?.schedule).length > 0
  const { data: slotData } = useQuery({
    queryKey: ['eventSlots', eventId],
    queryFn: () => eventsService.getEventSlots(eventId!),
    enabled: !!eventId && eventHasSlots && !purchasedTicket,
  })
  const [selectedSlotStart, setSelectedSlotStart] = useState<string | null>(null)

  // Einmal berechnet, zweifach genutzt: das Sticky-Banner selbst und das Bottom-Padding
  // des Seiteninhalts müssen zwingend dieselbe Bedingung teilen, sonst entsteht entweder
  // toter Leerraum oder das Banner verdeckt den Ticket-Button.
  const showStickyRaffleBar = !!(
    event?.isRaffle &&
    showRaffleBanner &&
    raffleStatus?.raffleStatus === 'active' &&
    !purchasedTicket
  )

  const { data: refundPreview, isLoading: isRefundPreviewLoading } = useQuery({
    queryKey: ['refundPreview', purchasedTicket?._id || purchasedTicket?.id],
    queryFn: () => ticketsService.getRefundPreview(
      (purchasedTicket?._id || purchasedTicket?.id)!
    ),
    enabled: !!purchasedTicket && showCancelConfirm,
  })
  const refundAmounts = refundPreview ? getRefundPreviewAmounts(refundPreview) : {}

  const cancelMutation = useMutation({
    mutationFn: (ticketId: string) => ticketsService.cancelTicket(ticketId),
    onSuccess: () => {
      toast({ title: t('tickets.cancelSuccess') })
      queryClient.invalidateQueries({ queryKey: ['purchasedTicketForEvent', id] })
      queryClient.invalidateQueries({ queryKey: ['tickets'] })
      setShowCancelConfirm(false)
    },
    onError: (error: any) => {
      toast({
        variant: 'destructive',
        title: t('common.error'),
        description: error.response?.data?.message || t('tickets.cancelError'),
      })
    },
  })

  const isPastEvent = isEventOver(event?.eventEndTime, event?.eventDate)
  const eventStartTime = event?.eventStartTime ? new Date(event.eventStartTime) : null
  const canCancelTicket =
    purchasedTicket &&
    (purchasedTicket.status === 'valid' || purchasedTicket.status === 'active') &&
    !purchasedTicket.isScanned &&
    !['cancelled', 'refunded'].includes(purchasedTicket.status as string) &&
    !isPastEvent &&
    (!eventStartTime || eventStartTime > new Date())

  /*
   * Gewinnspiel-Partner (H5): Einwilligung in die Weitergabe von Name und
   * E-Mail an den Partner — getrennt von der Teilnahme, freiwillig, nicht
   * vorangekreuzt. Nur mitsenden, wenn das Event überhaupt einen Partner hat.
   */
  const rafflePartnerName = (event?.rafflePartner ?? '').trim()
  const partnerConsentPayload = rafflePartnerName ? { rafflePartnerConsent } : {}

  const executePurchase = (answers?: PurchaseAnswer[]) => {
    if (!id || !event) return

    // Abendkasse: reserve like a free ticket, payment happens at the door
    if (isDoorPayment) {
      setIsPurchasing(true)
      buyFreeEvent(
        { eventId: eventId!, tierId: selectedTierId || undefined, answers, slotStart: selectedSlotStart, ...partnerConsentPayload },
        {
          onSuccess: (ticket: any) => {
            queryClient.invalidateQueries({ queryKey: ['purchasedTicketForEvent'] })
            toast({
              title: t('paymentComplete.headingDoor', { defaultValue: 'Du bist dabei!' }),
              description: t('paymentComplete.descriptionDoor', { defaultValue: 'Wir erinnern dich rechtzeitig per Benachrichtigung an das Event.' }),
            })
            router.push(`/payment-complete?ticketId=${ticket?._id || ticket?.id}&eventId=${eventId}&type=door`)
          },
          onError: (error: any) => {
            toast({
              variant: 'destructive',
              title: t('common.error'),
              description: error.response?.data?.message || error.message || t('tickets.purchaseFailed'),
            })
          },
          onSettled: () => setIsPurchasing(false),
        }
      )
      return
    }

    setIsPurchasing(true)

    // Determine price: use selected tier price if tiers exist, else event price
    const selectedTier = event.ticketTiers?.find((t: any) => t._id === selectedTierId)
    const numericPrice = selectedTier
      ? selectedTier.price
      : (typeof event.price === 'string' ? parseFloat(event.price) : event.price)
    const isFree = !numericPrice || numericPrice <= 0

    if (isFree) {
      buyFreeEvent({ eventId: eventId!, tierId: selectedTierId || undefined, answers, slotStart: selectedSlotStart, ...partnerConsentPayload }, {
        onSuccess: (ticket) => {
          toast({ title: t('common.success'), description: t('tickets.freeCreated') })
          router.push(`/payment-complete?ticketId=${ticket?._id || ticket?.id}&eventId=${eventId}&type=free`)
        },
        onError: (error: any) => {
          toast({
            variant: 'destructive',
            title: t('common.error'),
            description: error.response?.data?.message || error.message || t('tickets.purchaseFailed'),
          })
        },
        onSettled: () => setIsPurchasing(false),
      })
    } else {
      createPaymentIntent({ eventId: eventId!, tierId: selectedTierId || undefined, answers, useBalance: useBalance && userBalance > 0, slotStart: selectedSlotStart, ...partnerConsentPayload }, {
        onSuccess: (data) => {
          if (data.ticket) {
            // Full balance coverage — Ticket wurde direkt erstellt, kein Stripe nötig
            toast({ title: t('common.success'), description: t('tickets.purchasedWithBalance', { defaultValue: 'Ticket mit Guthaben gekauft!' }) })
            router.push(`/payment-complete?ticketId=${data.ticket._id || data.ticket.id}&eventId=${eventId}&type=balance`)
            setIsPurchasing(false)
            return
          }

          // Partial oder no balance — normaler Stripe-Flow
          const paymentIntentId = data.paymentIntentId || data.clientSecret?.split('_secret_')[0] || ''
          openPayment({
            clientSecret: data.clientSecret || '',
            paymentIntentId,
            eventName: event.name || 'Event',
            amount: data.amount || numericPrice || 0,
            eventId: eventId,
          })
          setIsPurchasing(false)
        },
        onError: (error: any) => {
          toast({
            variant: 'destructive',
            title: t('common.error'),
            description: error.response?.data?.message || error.message || t('tickets.paymentInitFailed'),
          })
          setIsPurchasing(false)
        },
      })
    }
  }

  const handlePurchaseTicket = () => requireAuth(async () => {
    if (!id || !event) return

    if (event.ticketTiers && event.ticketTiers?.length > 0 && !selectedTierId) {
      toast({
        variant: 'destructive',
        title: t('common.error'),
        description: t('events.selectTicketType', { defaultValue: 'Bitte wähle einen Tickettyp aus.' }),
      })
      return
    }

    const requiredQuestions = (event.questions || []).filter((q: any) => q.required)
    if (requiredQuestions.length > 0) {
      setQuestionsDialogOpen(true)
      return
    }

    executePurchase()
  })

  const handleFavoriteClick = () => requireAuth(async () => {
    try {
      if (isFavorite) {
        await favoritesService.removeFavorite(eventId!)
        setIsFavorite(false)
        toast({ title: t('favorites.removed') })
      } else {
        await favoritesService.addFavorite(eventId!)
        setIsFavorite(true)
        toast({ title: t('favorites.added') })
      }
    } catch (error) {
      toast({
        variant: 'destructive',
        title: t('common.error'),
        description: t('common.actionFailed'),
      })
    }
  })

  const handleShare = async () => {
    // Kanonischer WebApp-Link statt des alten /redirect/-Links: Die Vorschau
    // zeigt damit Name, Beschreibung und Bild des Events statt einer
    // allgemeinen Einladung. Ohne Eventnamen bleibt die ID im Pfad — die
    // WebApp löst beide Formen auf.
    const slug = event?.name ? generateEventSlug(event.name, eventId) : eventId
    const url = `${SITE_URL}${localePath(`/event/${slug}`)}`
    if (navigator.share) {
      try {
        await navigator.share({
          title: event?.name,
          text: t('events.shareText', { name: event?.name }),
          url,
        })
      } catch (error) {
        // User cancelled sharing
      }
    } else {
      navigator.clipboard.writeText(url)
      toast({ title: t('common.linkCopied') })
    }
  }

  const handleDeleteEventSeries = async () => {
    setIsDeletingSeries(true)
    try {
      await eventsService.deleteEventSeries(id!)
      toast({ title: 'Event-Serie gelöscht' })
      router.push('/my-events')
    } catch (error: any) {
      // Das Backend lehnt das Löschen bei offenen Tickets mit 400 ab und benennt in
      // message, welche Termine blockieren. Diese Meldung ist bereits fertig
      // formuliert und wird unverändert durchgereicht (nicht über i18n).
      const message =
        error.response?.data?.message || error.message || 'Serie konnte nicht gelöscht werden.'
      toast({ variant: 'destructive', title: t('common.error'), description: message })
    } finally {
      setIsDeletingSeries(false)
      setShowDeleteSeriesDialog(false)
    }
  }

  const handleDeleteEvent = async () => {
    if (!id) return
    setIsDeleting(true)
    try {
      await eventsService.deleteEvent(eventId!)
      toast({
        title: t('common.success'),
        description: t('events.deleteSuccess', { defaultValue: 'Event wurde gelöscht' }),
      })
      queryClient.invalidateQueries({ queryKey: ['events'] })
      queryClient.invalidateQueries({ queryKey: ['my-events'] })
      router.replace('/my-events')
    } catch (error: any) {
      const message = error.response?.data?.message || error.message || t('events.deleteFailed', { defaultValue: 'Event konnte nicht gelöscht werden' })
      toast({
        variant: 'destructive',
        title: t('common.error'),
        description: message,
      })
    } finally {
      setIsDeleting(false)
      setShowDeleteDialog(false)
    }
  }

  const handleDrawRaffle = async () => {
    setDrawLoading(true)
    try {
      const response = await apiClient.post(`/events/${eventId}/raffle/draw`, { numberOfWinners: 1 })
      const winners = response.data?.data?.winners || []
      toast({
        title: t('raffle.drawSuccess', { defaultValue: '🎉 Gewinner gezogen!' }),
        description: winners.map((w: any) => w.name).join(', '),
      })
      queryClient.invalidateQueries({ queryKey: ['raffleStatus', eventId] })
    } catch (error: any) {
      toast({
        variant: 'destructive',
        title: t('common.error'),
        description: error.response?.data?.message || '',
      })
    } finally {
      setDrawLoading(false)
    }
  }

  // Die Anmeldung wird noch geprüft: Ein angemeldeter Gast sähe sonst kurz die
  // Anmelde-Aufforderung, bevor der Abruf mit Token nachläuft.
  if (isLoading || (isAccessDenied && authLoading)) {
    return (
      <div className="max-w-4xl mx-auto space-y-6">
        <div className="animate-pulse">
          {/* Gleiches Seitenverhältnis wie das Hero-Bild, sonst springt das Layout
              beim Wechsel von Skeleton zu Bild. */}
          <div className="aspect-[16/9] bg-muted rounded-xl" />
          <div className="h-8 bg-muted rounded mt-4 w-3/4" />
          <div className="h-4 bg-muted rounded mt-4 w-1/2" />
        </div>
      </div>
    )
  }

  // Nicht öffentlich und nicht angemeldet, etwa über den Link aus einer
  // Creator-Mail: Erst die Anmeldung kann zeigen, ob die Person eingeladen ist.
  if (isAccessDenied && !isAuthenticated) {
    return (
      <div className="text-center py-16 max-w-md mx-auto">
        <div className="mx-auto w-16 h-16 rounded-full bg-muted flex items-center justify-center mb-4">
          <ShieldCheck className="h-8 w-8 text-muted-foreground" />
        </div>
        <h2 className="text-2xl font-bold mb-2">{t('event.loginRequiredTitle', { defaultValue: 'Bitte melde dich an' })}</h2>
        <p className="text-muted-foreground mb-8">
          {t('event.loginRequiredDescription', { defaultValue: 'Dieses Event ist nicht öffentlich. Melde dich an, um es zu sehen.' })}
        </p>
        {/*
          * Rücksprung nur über safeNextPath (lib/postLogin.ts) — derselbe
          * Prüfer, mit dem Login.tsx den Wert wieder liest. Besteht der Pfad
          * die Prüfung nicht, geht es ohne Rücksprung zur Anmeldung.
          */}
        <Link href={loginNext ? `${localePath('/login')}?next=${encodeURIComponent(loginNext)}` : localePath('/login')}>
          <Button>{t('event.loginRequiredButton', { defaultValue: 'Anmelden' })}</Button>
        </Link>
      </div>
    )
  }

  if (isAccessDenied) {
    return (
      <div className="text-center py-16 max-w-md mx-auto">
        <div className="mx-auto w-16 h-16 rounded-full bg-muted flex items-center justify-center mb-4">
          <ShieldCheck className="h-8 w-8 text-muted-foreground" />
        </div>
        <h2 className="text-2xl font-bold mb-2">{t('event.accessDeniedTitle', { defaultValue: 'Zugriff eingeschränkt' })}</h2>
        <p className="text-muted-foreground mb-8">
          {t('event.accessDeniedDescription', { defaultValue: 'Dieses Event ist nur für Subscriber des Veranstalters sichtbar. Folge dem Veranstalter, um Zugang zu erhalten.' })}
        </p>
        <div className="flex gap-3 justify-center">
          <Button variant="outline" onClick={() => router.back()}>
            {t('common.back', { defaultValue: 'Zurück' })}
          </Button>
          <Link href="/explore">
            <Button>{t('event.exploreEvents', { defaultValue: 'Events entdecken' })}</Button>
          </Link>
        </div>
      </div>
    )
  }

  if (error || !event) {
    return (
      <div className="text-center py-16">
        <h2 className="text-2xl font-bold mb-4">{t('events.notFound')}</h2>
        <p className="text-muted-foreground mb-8">{t('events.notFoundDescription')}</p>
        <Link href="/explore">
          <Button>{t('common.backToOverview')}</Button>
        </Link>
      </div>
    )
  }

  const availableTickets = event.availableTickets ?? (event.totalTickets - (event.soldTickets || 0))
  // Use the backend's soldOut flag as the primary source of truth.
  // Only fall back to availableTickets check when totalTickets is explicitly set (> 0)
  const isSoldOut = event.soldOut === true || (event.totalTickets > 0 && availableTickets <= 0)

  const displayPrice = (() => {
    if (event?.ticketTiers?.length && selectedTierId) {
      const tier = event.ticketTiers.find((t: any) => t._id === selectedTierId)
      return tier?.price || 0
    }
    return typeof event?.price === 'string' ? parseFloat(event.price) : (event?.price || 0)
  })()

  // Günstigster Tier-Preis für die "ab X €"-Anzeige in der Sticky-Leiste.
  // Anders als displayPrice hängt der nicht an der aktuellen Tier-Auswahl.
  const lowestTicketPrice = event?.ticketTiers?.length
    ? Math.min(...event.ticketTiers.map((tier: any) => Number(tier.price) || 0))
    : (typeof event?.price === 'string' ? parseFloat(event.price) || 0 : (event?.price || 0))

  // Sticky-CTA nur für eigene Events: externe (Ticketmaster) haben keinen Kauf-Flow in
  // dieser App, sie leiten direkt auf den Anbieter weiter. Partner-Events bekommen
  // unten eine eigene Leiste mit dem Buchungsbutton.
  const showStickyCta = !isExternalEvent && !isPartner
  const showPartnerStickyCta = isPartner && (hasPartnerSlots || !!bookingUrl)

  return (
    // Bottom-Padding für die fixierten Leisten. Layout gibt bereits pb-20 (Bottombar) mit,
    // hier kommt nur die Höhe der Sticky-CTA (~57px) bzw. zusätzlich des Raffle-Banners
    // (~50px) dazu. twMerge behält jeweils die letzte pb-Klasse, daher gewinnt die
    // Banner-Variante, wenn beide Leisten stehen.
    <div className={cn(
      "max-w-4xl mx-auto",
      (showStickyCta || showPartnerStickyCta) && "pb-20",
      showStickyRaffleBar && "pb-32 md:pb-24",
    )}>
      {/* Back Button */}
      <Button
        variant="ghost"
        className="mb-4 gap-2"
        onClick={() => router.back()}
      >
        <ArrowLeft className="h-4 w-4" />
        {t('common.back')}
      </Button>

      {/* Hero Image */}
      <div className="relative aspect-[16/9] rounded-xl overflow-hidden mb-6">
        <img
          src={resolveImageUrl(event.locationImages?.[0]?.url || event.thumbnailUrl || event.images?.[0]) || 'https://via.placeholder.com/1200x500?text=Event'}
          alt={event.name}
          className="w-full h-full object-cover cursor-pointer hover:opacity-95 transition-opacity"
          onClick={() => {
            setImageViewerIndex(0)
            setImageViewerOpen(true)
          }}
          onError={(e) => {
            (e.target as HTMLImageElement).src = 'https://via.placeholder.com/1200x500?text=Event'
          }}
        />
        {/* Raffle Hero Banner — nach der Ziehung ist "Kostenlos teilnehmen und
            gewinnen!" eine Einladung zu etwas, das es nicht mehr gibt. */}
        {event?.isRaffle && !isRaffleAlreadyDrawn && (
          <div className="absolute inset-x-0 top-0 z-10 bg-gradient-to-r from-amber-500 to-orange-500 text-white text-center py-2.5 px-4">
            <p className="text-sm font-bold flex items-center justify-center gap-2">
              🎰 {t('raffle.heroBanner', { defaultValue: 'GEWINNSPIEL — Kostenlos teilnehmen und gewinnen!' })}
            </p>
          </div>
        )}
        {/* Actions Overlay — unten rechts, damit sie nicht mit dem Raffle-Banner
            (inset-x-0 top-0) kollidieren; das Preis-Badge sitzt unten links. */}
        <div className="absolute bottom-4 right-4 flex gap-2">
          <Button
            variant="secondary"
            size="icon"
            className="bg-white/90 hover:bg-white"
            onClick={handleFavoriteClick}
          >
            <Heart className={cn("h-5 w-5", isFavorite && "fill-red-500 text-red-500")} />
          </Button>
          <Button
            variant="secondary"
            size="icon"
            className="bg-white/90 hover:bg-white"
            onClick={handleShare}
          >
            <Share2 className="h-5 w-5" />
          </Button>
        </div>
        {/* External Event Badge */}
        {isExternalEvent && (
          <div className="absolute top-4 left-4 px-3 py-1.5 bg-blue-600 text-white rounded-lg text-sm font-semibold flex items-center gap-2">
            <ExternalLink className="h-4 w-4" />
            Ticketmaster
          </div>
        )}
        {isPartner && (
          <div className="absolute top-4 left-4 px-3 py-1.5 bg-violet-600 text-white rounded-lg text-sm font-semibold flex items-center gap-2">
            <ExternalLink className="h-4 w-4" />
            {t('event.partnerBadge', { defaultValue: 'Partner' })} · {partnerLabel}
          </div>
        )}
        {/* Price Badge */}
        <div className={cn(
          "absolute bottom-4 left-4 px-4 py-2 rounded-lg text-white font-bold text-lg",
          isExternalEvent ? "bg-blue-600" :
          isPartner ? "bg-violet-600" :
          isDoorPayment ? "bg-orange-500" :
          "gradient-bg"
        )}>
          {isExternalEvent
            ? t('event.priceOnWebsite', { defaultValue: 'Preis auf Website' })
            : isPartner
            ? (partnerPrice ?? t('event.priceOnWebsite', { defaultValue: 'Preis auf Website' }))
            : isDoorPayment
            ? (() => {
                const price = Number(event.price) > 0 ? ` · ${formatPrice(event.price)}` : ''
                return `${t('event.doorPayment', { defaultValue: 'Abendkasse' })}${price}`
              })()
            : (() => {
                const tiers = (event as any).ticketTiers
                if (tiers && tiers.length > 0) {
                  const minPrice = Math.min(...tiers.map((tier: any) => tier.price))
                  return `${t('event.from', { defaultValue: 'Ab' })} ${formatPrice(minPrice)}`
                }
                return Number(event.price) > 0 ? formatPrice(event.price) : t('events.free')
              })()
          }
        </div>
      </div>

      <div className="grid lg:grid-cols-3 gap-8">
        {/* Main Content */}
        {/*
         * min-w-0: Grid-Kinder haben implizit min-width: auto und können damit
         * nicht schmaler werden als ihr breitester Inhalt. Auf dem Handy bilden
         * beide Kinder EINE gemeinsame Spalte — ein zu breites Element in einem
         * der beiden zieht die Spur auf, und der Fließtext daneben läuft über
         * den rechten Rand. Eine globale overflow-x-Regel gibt es nicht, die
         * ganze Seite scrollt dann seitlich.
         */}
        <div className="lg:col-span-2 space-y-6 min-w-0">
          {/* Title & Category */}
          <div>
            <div className="flex flex-wrap gap-2 mb-3">
              {isExternalEvent && (
                <span className="px-3 py-1 bg-blue-600 text-white rounded-full text-sm font-medium flex items-center gap-1">
                  <ExternalLink className="h-3 w-3" />
                  Ticketmaster
                </span>
              )}
              {isPartner && (
                <span className="px-3 py-1 bg-violet-600 text-white rounded-full text-sm font-medium flex items-center gap-1">
                  <ExternalLink className="h-3 w-3" />
                  {t('event.partnerEventTitle', { defaultValue: 'Partner-Event' })}
                </span>
              )}
              {/* Bezahlte Platzierung kennzeichnen (H6, § 6 ECG / UWG) */}
              {event.sponsored && (
                <span className="px-2 py-0.5 border border-muted-foreground/40 text-muted-foreground rounded-md text-xs font-medium uppercase tracking-wide">
                  {t('events.sponsored', { defaultValue: 'Anzeige' })}
                </span>
              )}
              {/* Guard wie auf der Karte: Ohne ihn rendert ein Event ohne
                  Kategorie ein leeres Badge. */}
              {event.category && (
                <span className="px-3 py-1 bg-primary/10 text-primary rounded-full text-sm font-medium">
                  {categoryLabel(String(event.category), t)}
                </span>
              )}
              {/* musicType ist ein Array — siehe lib/eventFields */}
              {formatMusicTypes(event.musicType, t) && (
                <span className="px-3 py-1 bg-secondary/10 text-secondary rounded-full text-sm font-medium">
                  <Music className="h-3 w-3 inline mr-1" />
                  {formatMusicTypes(event.musicType, t)}
                </span>
              )}
              {event?.isAiGenerated && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-blue-50 dark:bg-blue-950/30 text-blue-700 dark:text-blue-300 rounded-md text-xs font-medium">
                  🤖 {t('event.aiGenerated', { defaultValue: 'Enthält KI-generierte Inhalte' })}
                </span>
              )}
            </div>
            <h1 className="text-3xl md:text-4xl font-bold">{tr?.name || event.name}</h1>
          </div>

          {/* Partner-Veranstalter: Name und Website statt SYP-Profil und Chat —
              der Eigentümer ist ein Systemkonto ohne Profil. */}
          {isPartner && (
            <div className="flex items-center gap-4 p-4 bg-card rounded-xl border">
              <div className="h-12 w-12 rounded-full bg-violet-600/10 text-violet-600 flex items-center justify-center shrink-0">
                <Globe className="h-6 w-6" />
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm text-muted-foreground">{t('events.organizer')}</p>
                <p className="font-semibold">{partnerLabel}</p>
                <p className="text-sm text-muted-foreground">
                  {t('event.partnerOrganizerNotice', {
                    defaultValue: 'Externer Partner – Buchung und Durchführung über {{partner}}',
                    partner: partnerLabel,
                  })}
                </p>
              </div>
              {partnerWebsite && (
                <Button variant="outline" size="sm" asChild>
                  <a href={partnerWebsite} target="_blank" rel="noopener noreferrer">
                    <ExternalLink className="h-4 w-4 mr-1" />
                    {t('event.partnerWebsite', { defaultValue: 'Website' })}
                  </a>
                </Button>
              )}
            </div>
          )}

          {/* Partner-Event: Terminauswahl. Jeder Termin öffnet die Buchung beim
              Partner mit genau diesem Termin vorausgewählt. */}
          {isPartner && hasPartnerSlots && (
            <div id="partner-slots" className="bg-card rounded-xl border p-6 scroll-mt-24">
              <div className="flex items-center gap-2 mb-1">
                <Calendar className="h-5 w-5 text-muted-foreground" />
                <h2 className="text-xl font-semibold">
                  {t('event.partnerSlotsTitle', { defaultValue: 'Termin wählen' })}
                </h2>
                <span className="text-sm text-muted-foreground">({partnerSlotList.length})</span>
              </div>
              <p className="text-sm text-muted-foreground mb-4">
                {t('event.partnerSlotsHint', {
                  defaultValue: 'Wähle einen Termin – die Buchung öffnet sich bei {{partner}} mit diesem Termin.',
                  partner: partnerLabel,
                })}
              </p>
              <div className="space-y-4">
                {partnerSlotDays.map((day) => (
                  <div key={day.dayKey}>
                    <p className="text-sm font-semibold mb-2">{formatPartnerSlotDay(day.date, lang)}</p>
                    <div className="grid gap-2 sm:grid-cols-2">
                      {day.slots.map((slot) => {
                        const places = partnerSlotPlacesLabel(slot, t)
                        const slotLanguages = partnerLanguageNames({ languages: slot.languages }, t)
                        const slotPrice = formatPartnerPriceFrom({ partnerInfo: { priceFrom: slot.priceFrom, currency: event.partnerInfo?.currency } }, t)
                        const content = (
                          <>
                            <div className="min-w-0">
                              <p className="font-semibold">
                                {formatEventTime(slot.start)}
                                {slot.end ? ` – ${formatEventTime(slot.end)}` : ''}
                              </p>
                              <p className="text-xs text-muted-foreground truncate">
                                {[places, slotLanguages, slotPrice].filter(Boolean).join(' · ')}
                              </p>
                            </div>
                            {!slot.isFull && (
                              <span className="shrink-0 inline-flex items-center gap-1 text-sm font-semibold text-violet-600 dark:text-violet-400">
                                {t('event.partnerBook', { defaultValue: 'Buchen' })}
                                <ExternalLink className="h-4 w-4" />
                              </span>
                            )}
                          </>
                        )
                        return slot.isFull ? (
                          <div
                            key={slot.externalId}
                            className="flex items-center justify-between gap-3 rounded-lg border px-3 py-2 opacity-50"
                          >
                            {content}
                          </div>
                        ) : (
                          <a
                            key={slot.externalId}
                            href={slot.safeBookingUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="flex items-center justify-between gap-3 rounded-lg border px-3 py-2 hover:border-violet-500 hover:bg-violet-50 dark:hover:bg-violet-900/20 transition-colors"
                          >
                            {content}
                          </a>
                        )
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Organizer - hide for external and partner events */}
          {creator && !isExternalEvent && !isPartner && (
            <div className="flex items-center gap-4 p-4 bg-card rounded-xl border">
              <Avatar className="h-12 w-12">
                <AvatarImage src={resolveImageUrl(creator.profileImage)} alt={creator.name} />
                <AvatarFallback className="gradient-bg text-white">
                  {getInitials(creator.name)}
                </AvatarFallback>
              </Avatar>
              {/* min-w-0: gleiche Ursache wie oben, hier im Flex-Kontext neben dem Avatar. */}
              <div className="flex-1 min-w-0">
                <p className="text-sm text-muted-foreground">{t('events.organizer')}</p>
                <p className="font-semibold">{creator.name}</p>
                {organizerReviewCount > 0 && (
                  <div className="flex items-center gap-1.5 mt-0.5 text-sm">
                    {organizerAverage !== null && (
                      <>
                        <Star className="h-4 w-4 fill-yellow-400 text-yellow-400" />
                        <span className="font-medium">
                          {new Intl.NumberFormat(numberLocale, {
                            minimumFractionDigits: 1,
                            maximumFractionDigits: 1,
                          }).format(organizerAverage)}
                        </span>
                        <span className="text-muted-foreground">·</span>
                      </>
                    )}
                    <span className="text-muted-foreground">
                      {t('reviews.organizerReviewCount', {
                        count: organizerReviewCount,
                        defaultValue_one: '{{count}} Bewertung',
                        defaultValue_other: '{{count}} Bewertungen',
                        defaultValue: '{{count}} Bewertungen',
                      })}
                    </span>
                  </div>
                )}
                <OrganizerStatusNotice
                  className="mt-1"
                  organizerType={event.organizerType}
                  organizerImprint={event.organizerImprint}
                />
              </div>
              <div className="flex gap-2">
                <Link href={localePath(`/user/${creatorId}`)}>

                  <Button variant="outline" size="sm">
                    <User className="h-4 w-4 mr-1" />
                    {t('common.profile')}
                  </Button>
                </Link>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => requireAuth(async () => {
                    try {
                      const chatRoom = await chatService.getOrCreateRoom(creatorId!)
                      const roomId = chatRoom._id || (chatRoom as any).id || (chatRoom as any).roomId
                      if (roomId) {
                        router.push(`/chat/${roomId}`)
                      }
                    } catch (error) {
                      toast({
                        variant: 'destructive',
                        title: t('common.error'),
                        description: t('chat.openFailed'),
                      })
                    }
                  })}
                >
                  <MessageCircle className="h-4 w-4 mr-1" />
                  {t('common.chat')}
                </Button>
              </div>
            </div>
          )}

          {/* Raffle Info Box — verschwindet nach der Ziehung komplett. Damit bleibt
              auf der Detailseite nichts mehr vom Gewinnspiel stehen; die Seite sieht
              aus wie bei jedem anderen Event. Die Teilnahmebedingungen bleiben unter
              /event/[id]/teilnahmebedingungen erreichbar, nur nicht mehr verlinkt. */}
          {event?.isRaffle && !isRaffleAlreadyDrawn && (
            <div className="bg-gradient-to-r from-amber-50 to-orange-50 dark:from-amber-950/20 dark:to-orange-950/20 border border-amber-200 dark:border-amber-800 rounded-xl p-4 space-y-3">
              {/* Badge */}
              <div className="flex items-center gap-2">
                <span className="bg-gradient-to-r from-amber-500 to-orange-500 text-white text-xs font-bold px-3 py-1 rounded-full">
                  🎰 {t('raffle.badge', { defaultValue: 'Gewinnspiel' })}
                </span>
                {raffleStatus?.raffleStatus === 'active' && (
                  <span className="text-xs text-green-600 font-medium">
                    {t('raffle.active', { defaultValue: 'Aktiv — noch teilnehmen!' })}
                  </span>
                )}
                {raffleStatus?.raffleStatus === 'drawing' && (
                  <span className="text-xs text-amber-600 font-medium animate-pulse">
                    {t('raffle.drawingSoon', { defaultValue: 'Ziehung steht bevor...' })}
                  </span>
                )}
                {raffleStatus?.raffleStatus === 'completed' && (
                  <span className="text-xs text-green-600 font-medium">
                    ✓ {t('raffle.completed', { defaultValue: 'Gewinner gezogen' })}
                  </span>
                )}
              </div>

              {/* Gewinn */}
              {event.rafflePrize && (
                <div className="flex items-start gap-2">
                  <Gift className="h-5 w-5 text-amber-500 mt-0.5 shrink-0" />
                  <div>
                    <p className="text-xs text-muted-foreground">{t('raffle.prize', { defaultValue: 'Gewinn' })}</p>
                    <p className="font-semibold">{event.rafflePrize}</p>
                  </div>
                </div>
              )}

              {/* Teilnehmer */}
              <div className="flex items-center gap-2">
                <Users className="h-5 w-5 text-amber-500 shrink-0" />
                <div>
                  <p className="text-xs text-muted-foreground">{t('raffle.participants', { defaultValue: 'Teilnehmer' })}</p>
                  <p className="font-semibold">{Math.max(0, raffleStatus?.totalParticipants || event.soldTickets || 0)}</p>
                </div>
              </div>

              {/* Ziehungsdatum */}
              {event.raffleDrawDate && (
                <div className="flex items-center gap-2">
                  <Calendar className="h-5 w-5 text-amber-500 shrink-0" />
                  <div>
                    <p className="text-xs text-muted-foreground">{t('raffle.drawDate', { defaultValue: 'Ziehung am' })}</p>
                    <p className="font-semibold">
                      {new Date(event.raffleDrawDate).toLocaleDateString('de-AT', {
                        day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit',
                      })}
                    </p>
                  </div>
                </div>
              )}

              {/* Anwesenheitspflicht — nur wenn vor Ort gezogen wird und die Ziehung
                  noch bevorsteht. Nach der Ziehung stünde hier im Futur ("wird
                  gezogen", "muss anwesend sein"), was längst stattgefunden hat. */}
              {isDrawOnSite && !isRaffleAlreadyDrawn && (
                <div className="flex items-start gap-2 pt-3 border-t border-amber-200 dark:border-amber-800">
                  <MapPin className="h-5 w-5 text-amber-500 mt-0.5 shrink-0" />
                  <div>
                    <p className="text-sm font-bold text-amber-700 dark:text-amber-300">
                      {t('raffle.attendanceTitle', { defaultValue: 'Anwesenheit erforderlich' })}
                    </p>
                    <p className="text-xs text-amber-800/90 dark:text-amber-200/90 leading-relaxed">
                      {t('raffle.attendanceText', {
                        eventName: event.name,
                        defaultValue:
                          'Der Gewinner wird ausschließlich vor Ort bei {{eventName}} gezogen und muss zum Zeitpunkt der Ziehung persönlich anwesend sein. Ist der gezogene Gewinner nicht anwesend, wird sofort ein neuer Gewinner gezogen.',
                      })}
                    </p>
                  </div>
                </div>
              )}

              {/* Gewinner anzeigen (wenn gezogen) */}
              {raffleStatus?.raffleStatus === 'completed' && raffleStatus?.raffleWinners?.length > 0 && (
                <div className="pt-2 border-t border-amber-200 dark:border-amber-800">
                  <p className="text-xs text-muted-foreground mb-2">
                    🏆 {t('raffle.winners', { defaultValue: 'Gewinner' })}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {raffleStatus.raffleWinners.map((winner: any) => (
                      <Link key={winner._id} href={localePath(`/user/${winner._id}`)}>
                        <div className="flex items-center gap-2 bg-white dark:bg-background rounded-full pl-1 pr-3 py-1 border">
                          <Avatar className="h-6 w-6">
                            <AvatarImage src={resolveImageUrl(winner.profileImage)} />
                            <AvatarFallback className="text-[10px]">{winner.name?.charAt(0)}</AvatarFallback>
                          </Avatar>
                          <span className="text-sm font-medium">{winner.name}</span>
                        </div>
                      </Link>
                    ))}
                  </div>
                </div>
              )}

              {/* Hinweis kein Kaufzwang */}
              <p className="text-[10px] text-muted-foreground">
                {t('raffle.disclaimer', { defaultValue: 'Die Teilnahme ist kostenlos. Es besteht kein Kaufzwang. Der Rechtsweg ist ausgeschlossen.' })}{' '}
                <Link href={localePath(`/event/${id}/teilnahmebedingungen`)} className="text-primary underline">
                  {t('raffle.termsLink', { defaultValue: 'Teilnahmebedingungen' })}
                </Link>
              </p>
            </div>
          )}

          {/* Description */}
          <div>
            <h2 className="text-xl font-semibold mb-3 flex items-center gap-2">
              <Info className="h-5 w-5" />
              {t('events.aboutEvent')}
            </h2>
            <MarkdownContent content={tr?.description || event.description} className="text-muted-foreground" />
          </div>

          {/* Additional Info */}
          {(() => {
            // offerings kommt inzwischen als echtes Array, restrictions bleibt Freitext.
            // toStringArray verkraftet beide Formen sowie den alten JSON-String.
            const offeringsArray = toStringArray(event.offerings)
            const restrictionsArray = toStringArray(tr?.restrictions || event.restrictions)

            if (offeringsArray.length === 0 && restrictionsArray.length === 0) return null

            return (
              <div className="grid md:grid-cols-2 gap-4">
                {offeringsArray.length > 0 && (
                  <div className="p-4 bg-green-50 dark:bg-green-900/20 rounded-xl">
                    <h3 className="font-semibold text-green-700 dark:text-green-300 mb-2">
                      {t('events.offerings')}
                    </h3>
                    <ul className="space-y-1">
                      {offeringsArray.map((item, i) => (
                        <li key={i} className="text-sm text-green-600 dark:text-green-400">
                          ✓ {item}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                {restrictionsArray.length > 0 && (
                  <div className="p-4 bg-orange-50 dark:bg-orange-900/20 rounded-xl">
                    <h3 className="font-semibold text-orange-700 dark:text-orange-300 mb-2">
                      {t('events.restrictions')}
                    </h3>
                    <ul className="space-y-1">
                      {restrictionsArray.map((item, i) => (
                        <li key={i} className="text-sm text-orange-600 dark:text-orange-400">
                          • {item}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )
          })()}

          {/* Images Gallery */}
          {(() => {
            // Support both locationImages array and images array
            const galleryImages = event.locationImages && event.locationImages.length > 0
              ? event.locationImages.map(img => img.url)
              : event.images || []

            if (galleryImages.length <= 1) return null

            return (
              <div>
                <h2 className="text-xl font-semibold mb-3">{t('events.images')}</h2>
                <div className="grid grid-cols-2 md:grid-cols-3 gap-2">
                  {galleryImages.map((img, i) => (
                    <img
                      key={i}
                      src={resolveImageUrl(img)}
                      alt={`${event.name} - ${t('events.image')} ${i + 1}`}
                      className="rounded-lg aspect-square object-cover cursor-pointer hover:opacity-90 transition-opacity"
                      onClick={() => {
                        setImageViewerIndex(i)
                        setImageViewerOpen(true)
                      }}
                      onError={(e) => {
                        (e.target as HTMLImageElement).style.display = 'none'
                      }}
                    />
                  ))}
                </div>
              </div>
            )
          })()}

          {/* Memories Section - Only for internal events (Partner-Events haben keine SYP-Tickets) */}
          {eventHasStarted && !isExternalEvent && !isPartner && (
            <div ref={memoriesRef} id="memories" className="bg-card rounded-xl border p-6">
              <div className="flex items-center justify-between flex-wrap gap-2 mb-4">
                <div className="flex items-center gap-2">
                  <Image className="w-5 h-5 text-muted-foreground" />
                  <h2 className="text-xl font-semibold">{t('memories.title')}</h2>
                  <span className="text-sm text-muted-foreground">({eventMemories.length})</span>
                </div>

                {/* Sortierung der Gesamtliste — vorher saß sie in der MemoryGallery */}
                {eventMemories.length > 0 && (
                  <div className="flex items-center bg-muted rounded-lg p-1">
                    <button
                      type="button"
                      onClick={() => setMemorySort('newest')}
                      className={cn(
                        'flex items-center gap-1 px-3 py-1.5 rounded-md text-sm transition-colors',
                        memorySort === 'newest'
                          ? 'bg-background text-foreground shadow-sm'
                          : 'text-muted-foreground hover:text-foreground'
                      )}
                    >
                      <Clock className="w-4 h-4" />
                      <span className="hidden sm:inline">{t('memories.sortNewest')}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setMemorySort('popular')}
                      className={cn(
                        'flex items-center gap-1 px-3 py-1.5 rounded-md text-sm transition-colors',
                        memorySort === 'popular'
                          ? 'bg-background text-foreground shadow-sm'
                          : 'text-muted-foreground hover:text-foreground'
                      )}
                    >
                      <TrendingUp className="w-4 h-4" />
                      <span className="hidden sm:inline">{t('memories.sortPopular')}</span>
                    </button>
                  </div>
                )}
              </div>

              {/*
               * Nur Hochladen für Ticket-Besitzer. Die eigenen Memories stehen
               * in der Gesamtliste darunter — mit Galerie erschienen sie doppelt.
               */}
              {userTicket?.ticketId && (
                <MemoryGallery
                  mode="uploadOnly"
                  ticketId={userTicket.ticketId}
                  eventId={eventId!}
                  eventTitle={event.name}
                  eventStartDate={event.eventDate}
                  canUpload={isOwner || event?.allowGuestMemories !== false}
                  isOrganizer={isOwner}
                  allowGuestMemories={event?.allowGuestMemories !== false}
                  isPublicEvent={event?.visibility === 'public'}
                  onUploaded={refreshEventMemories}
                />
              )}

              {/* Alle Event-Memories für ALLE sichtbar */}
              {sortedEventMemories.length > 0 ? (
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2 mt-4">
                  {sortedEventMemories.map((memory: any, index: number) => {
                    const memUrl = getMemoryUrl(memory)
                    const memType = getMemoryType(memory)
                    // Gleiche Auflösung wie im Viewer, sonst zeigte die Kachel
                    // ein „?" und das geöffnete Bild darüber den Namen.
                    const uploaderInfo = resolveUploader(memory, eventParticipants)
                    return (
                      <div
                        key={getMemoryId(memory)}
                        className="relative aspect-square rounded-lg overflow-hidden cursor-pointer group"
                        onClick={() => {
                          // Ohne Auswahl öffnen — die Reaktionszeile darunter
                          // setzt 'react' selbst.
                          setFullscreenMemoryAction(undefined)
                          setFullscreenMemoryIndex(index)
                        }}
                      >
                        {memType === 'video' ? (
                          <div className="relative w-full h-full bg-black">
                            <video
                              src={resolveImageUrl(memUrl)}
                              className="w-full h-full object-cover"
                              muted
                            />
                            <div className="absolute inset-0 flex items-center justify-center">
                              <div className="w-10 h-10 bg-white/30 rounded-full flex items-center justify-center">
                                <div className="w-0 h-0 border-l-[10px] border-l-white border-t-[6px] border-t-transparent border-b-[6px] border-b-transparent ml-1" />
                              </div>
                            </div>
                          </div>
                        ) : (
                          <img
                            src={resolveImageUrl(memUrl)}
                            alt={memory.caption || 'Memory'}
                            className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                            onError={(e) => {
                              (e.target as HTMLImageElement).style.display = 'none'
                            }}
                          />
                        )}
                        {isMemoryHighlighted(memory) && (
                          <div className="absolute top-2 right-2">
                            <Star className="w-5 h-5 text-yellow-400 fill-yellow-400" />
                          </div>
                        )}
                        <div className="absolute bottom-2 left-2">
                          <Avatar className="w-6 h-6 border-2 border-white">
                            <AvatarImage src={resolveImageUrl(uploaderInfo.profileImage)} />
                            <AvatarFallback className="text-xs">
                              {getInitials(uploaderInfo.name)}
                            </AvatarFallback>
                          </Avatar>
                        </div>
                        <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-4">
                          {/*
                           * Reaktionszeile als eigener Knopf: öffnet den Viewer
                           * mit bereits geöffneter Emoji-Auswahl. stopPropagation,
                           * damit nicht zusätzlich der Kachel-Klick greift, der
                           * den Viewer ohne Auswahl öffnet.
                           */}
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation()
                              setFullscreenMemoryAction('react')
                              setFullscreenMemoryIndex(index)
                            }}
                            aria-label={t('memories.react', { defaultValue: 'Reagieren' })}
                            className="flex items-center justify-center gap-1 text-white min-w-[44px] min-h-[44px]"
                          >
                            <Heart className="w-5 h-5" />
                            <span>{memory.reactions?.length || memory.likes?.length || 0}</span>
                          </button>
                          <div className="flex items-center gap-1 text-white">
                            <MessageCircle className="w-5 h-5" />
                            <span>{memory.comments?.length || 0}</span>
                          </div>
                        </div>
                      </div>
                    )
                  })}
                </div>
              ) : (
                // Für alle, auch Ticket-Besitzer: Deren leere Galerie mit
                // eigenem Hinweis gibt es auf der Eventseite nicht mehr.
                <div className="text-center py-8 bg-muted/30 rounded-lg mt-4">
                  <Image className="w-12 h-12 mx-auto text-muted-foreground mb-4" />
                  <p className="text-muted-foreground">{t('memories.noMemories')}</p>
                </div>
              )}
            </div>
          )}

          {/* Bewertungs-Prompt — immer wenn Event vorbei, auch bei 0 Bewertungen */}
          {!isExternalEvent && eventHasStarted && (
            <div id="reviews" className="p-6 bg-amber-50 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-800 rounded-xl text-center">
              <p className="text-3xl mb-3">⭐</p>
              <h3 className="text-lg font-semibold mb-1">
                {t('reviews.ratePrompt', { defaultValue: 'Warst du dabei? Bewerte das Event!' })}
              </h3>
              <p className="text-sm text-muted-foreground mb-4">
                {t('reviews.rateSubline', { defaultValue: 'Deine Bewertung hilft anderen bei der Entscheidung.' })}
              </p>
              <Button
                variant="gradient"
                onClick={() => {
                  document.getElementById('review-form')?.scrollIntoView({ behavior: 'smooth' })
                }}
              >
                {t('reviews.writeReview', { defaultValue: 'Jetzt bewerten' })}
              </Button>
            </div>
          )}

          {/* Reviews Section - Only for internal events */}
          {!isExternalEvent && (
            <EventReviews
              eventId={eventId!}
              eventEnded={isPastEvent}
            />
          )}

          {/* User's Purchased Ticket Section - Below Reviews */}
          {purchasedTicket && !isExternalEvent && (
            <Card className="border-2 border-green-500/50 bg-green-50/50 dark:bg-green-950/20">
              <CardContent className="p-4 space-y-4">
                {/* Ticket Header */}
                <div className="flex items-center gap-2">
                  <div className="p-2 bg-green-100 dark:bg-green-900 rounded-full">
                    <CheckCircle className="h-5 w-5 text-green-600" />
                  </div>
                  <div>
                    <p className="font-semibold text-green-700 dark:text-green-400">{t('tickets.youHaveTicket')}</p>
                    <p className="text-xs text-muted-foreground">
                      {t('tickets.purchasedOn')} {format(new Date(purchasedTicket.purchaseDate || purchasedTicket.createdAt), 'dd.MM.yyyy', { locale: t('common.locale') === 'de' ? de : enUS })}
                    </p>
                  </div>
                </div>

                {/* QR Code */}
                {(event as any)?.locationType !== 'online' && (purchasedTicket.status === 'valid' || purchasedTicket.status === 'active') && !purchasedTicket.isScanned && (
                  <div className="flex flex-col items-center py-4 bg-white rounded-lg">
                    <p className="text-sm font-medium mb-3">{t('tickets.yourQrCode')}</p>
                    <div className="p-3 bg-white rounded-lg shadow-sm border">
                      {purchasedTicket.qrCode && purchasedTicket.qrCode.startsWith('data:image') ? (
                        <img
                          src={purchasedTicket.qrCode}
                          alt="Ticket QR Code"
                          className="w-[180px] h-[180px] object-contain"
                        />
                      ) : (
                        <QRCode
                          id="event-ticket-qr-code"
                          value={JSON.stringify({
                            ticketId: purchasedTicket._id || purchasedTicket.id,
                            userId: purchasedTicket.userId || (typeof purchasedTicket.user === 'string' ? purchasedTicket.user : (purchasedTicket.user as any)?._id),
                            eventId: eventId,
                            verificationCode: purchasedTicket.verificationCode || '',
                          })}
                          size={180}
                          level="H"
                        />
                      )}
                    </div>
                    <p className="text-xs text-muted-foreground mt-2 text-center">
                      {t('tickets.showAtEntrance')}
                    </p>
                  </div>
                )}

                {/* Scanned Status */}
                {purchasedTicket.isScanned && (
                  <div className="flex items-center justify-center gap-2 p-3 bg-green-100 dark:bg-green-900/50 rounded-lg">
                    <CheckCircle className="h-5 w-5 text-green-600" />
                    <div className="text-center">
                      <p className="text-sm font-medium text-green-700 dark:text-green-300">{t('tickets.scanned')}</p>
                      {purchasedTicket.scannedAt && (
                        <p className="text-xs text-green-600 dark:text-green-400">
                          {format(new Date(purchasedTicket.scannedAt), 'dd.MM.yyyy HH:mm', { locale: t('common.locale') === 'de' ? de : enUS })}
                        </p>
                      )}
                    </div>
                  </div>
                )}

                {/* Ticket Info */}
                <div className="space-y-2 pt-2 border-t">
                  <div className="flex justify-between text-sm">
                    <span className="text-muted-foreground">{t('tickets.ticketId')}</span>
                    <span className="font-mono text-xs">
                      {((purchasedTicket._id || purchasedTicket.id) as string)?.slice(-8).toUpperCase()}
                    </span>
                  </div>
                  <div className="flex justify-between text-sm">
                    <span className="text-muted-foreground">{t('tickets.status')}</span>
                    <span className={cn(
                      "font-medium",
                      purchasedTicket.isScanned ? "text-green-600" :
                      purchasedTicket.status === 'cancelled' ? "text-red-600" :
                      "text-blue-600"
                    )}>
                      {purchasedTicket.isScanned ? t('tickets.used') :
                       purchasedTicket.status === 'cancelled' ? t('tickets.cancelled') :
                       t('tickets.valid')}
                    </span>
                  </div>
                  <div className="flex justify-between text-sm">
                    <span className="text-muted-foreground">{t('tickets.price')}</span>
                    <span>{formatPrice(purchasedTicket.totalAmount || purchasedTicket.price || 0)}</span>
                  </div>
                </div>

                {/* Action Buttons */}
                <div className="space-y-2 pt-2">
                  <Link href={`/ticket/${purchasedTicket._id || purchasedTicket.id}`} className="block">
                    <Button variant="gradient" className="w-full gap-2">
                      <Ticket className="h-4 w-4" />
                      {t('tickets.viewDetails')}
                    </Button>
                  </Link>

                  {/*
                   * Kalender-Export — steht im selben Block wie der QR-Code und
                   * ist damit an dieselbe Bedingung geknüpft: nur mit Ticket
                   * (`purchasedTicket && !isExternalEvent`, siehe oben).
                   * Schlichter Link; Content-Disposition kommt vom Backend.
                   *
                   * `ticketId` ist Pflicht: Ohne den Parameter liefert das
                   * Backend die .ics nur für öffentliche Events aus.
                   */}
                  <a
                    href={`${CONFIG.API_URL}/events/${eventId}/calendar.ics?ticketId=${purchasedTicket._id || purchasedTicket.id}`}
                    className="block"
                  >
                    <Button variant="outline" className="w-full gap-2">
                      <Calendar className="h-4 w-4" />
                      {t('tickets.addToCalendar', { defaultValue: 'In den Kalender' })}
                    </Button>
                  </a>

                  {/* Safety Companion Link */}
                  <Link href="/safety-companions" className="block">
                    <Button variant="outline" className="w-full gap-2 text-green-700 border-green-300 hover:bg-green-50 dark:text-green-400 dark:border-green-700 dark:hover:bg-green-950/30">
                      <ShieldCheck className="h-4 w-4" />
                      {t('safety.addSafetyCompanionButton')}
                    </Button>
                  </Link>

                  {/* Cancel Ticket Button */}
                  {!['cancelled', 'refunded'].includes(purchasedTicket.status as string) && (
                    <div className="space-y-1">
                      <Button
                        variant="destructive"
                        className="w-full gap-2"
                        onClick={() => setShowCancelConfirm(true)}
                        disabled={!canCancelTicket}
                      >
                        <XCircle className="h-4 w-4" />
                        {t('tickets.cancelTicket')}
                      </Button>
                      {!canCancelTicket && (
                        <p className="text-xs text-muted-foreground text-center">
                          {purchasedTicket.isScanned
                            ? t('tickets.cancelDisabledScanned')
                            : isPastEvent
                            ? t('tickets.cancelDisabledPastEvent')
                            : t('tickets.cancelDisabledInvalid')}
                        </p>
                      )}
                    </div>
                  )}
                </div>
              </CardContent>
            </Card>
          )}
        </div>

        {/* Sidebar - Ticket Purchase */}
        <div className="lg:col-span-1 min-w-0">
          <div id="ticket-section" className="sticky top-24 p-6 bg-card rounded-xl border shadow-lg space-y-4">
            {/* Date & Time */}
            <div className="space-y-3">
              <div className="flex items-center gap-3">
                {/* shrink-0 am Symbol, min-w-0 am Text: sonst staucht der Flex-Kontext
                    das Symbol und der Text bleibt trotzdem zu breit. */}
                <div className="p-2 bg-primary/10 rounded-lg shrink-0">
                  <Calendar className="h-5 w-5 text-primary" />
                </div>
                <div className="min-w-0">
                  <p className="text-sm text-muted-foreground">{t('events.date')}</p>
                  <p className="font-semibold">
                    {formatDate(event.eventDate)}
                    {isMultiDayEvent(event.eventDate, event.eventEndTime) && ` – ${formatDate(event.eventEndTime)}`}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-3">
                <div className="p-2 bg-primary/10 rounded-lg shrink-0">
                  <Clock className="h-5 w-5 text-primary" />
                </div>
                {/* Mit Öffnungszeiten je Tag ersetzen diese die eine Uhrzeit —
                    „10:00 - 16:00" über drei Tage wäre schlicht falsch. */}
                {/* Normalisiert geprüft: Bestünde der schedule nur aus kaputten
                    Einträgen, stünde sonst eine leere Überschrift da. */}
                {hasPartnerSlots ? (
                  /* Partner-Angebot mit Terminliste: keine einzelne Uhrzeit,
                     sondern wie viele Termine zur Wahl stehen. */
                  <div className="min-w-0">
                    <p className="text-sm text-muted-foreground">{t('event.partnerSlotsLabel', { defaultValue: 'Termine' })}</p>
                    <p className="font-semibold">
                      {t('event.partnerSlotsToChoose', {
                        defaultValue: '{{slots}} zur Auswahl',
                        slots: partnerSlotCountLabel(partnerSlotList.length, t),
                      })}
                    </p>
                  </div>
                ) : normalizeSchedule(event.schedule).length > 0 ? (
                  <div className="min-w-0 flex-1">
                    <p className="text-sm text-muted-foreground">
                      {t('dailyHours.openingHours', { defaultValue: 'Öffnungszeiten' })}
                    </p>
                    <OpeningHours schedule={event.schedule} />
                  </div>
                ) : (
                  <div className="min-w-0">
                    <p className="text-sm text-muted-foreground">{t('events.time')}</p>
                    <p className="font-semibold">
                      {formatEventTime(event.eventStartTime)}{event.eventEndTime ? ` - ${formatEventTime(event.eventEndTime)}` : ''}
                    </p>
                  </div>
                )}
              </div>
              <div className="flex items-center gap-3">
                <div className="p-2 bg-primary/10 rounded-lg shrink-0">
                  {(event as any).locationType === 'online' ? (
                    <span className="h-5 w-5 flex items-center justify-center">💻</span>
                  ) : (event as any).locationType === 'tba' ? (
                    <span className="h-5 w-5 flex items-center justify-center">📌</span>
                  ) : (
                    <MapPin className="h-5 w-5 text-primary" />
                  )}
                </div>
                {/* Der längste Wert der Seitenleiste: Nominatim-Adressen werden zwar
                    von shortenAddress gekürzt, bleiben aber lang. */}
                <div className="min-w-0 break-words">
                  <p className="text-sm text-muted-foreground">{t('events.location')}</p>
                  {(event as any).locationType === 'online' ? (
                    <p className="font-semibold">{t('event.online', { defaultValue: 'Online-Event' })}</p>
                  ) : (event as any).locationType === 'tba' ? (
                    <p className="font-semibold">{t('event.tba', { defaultValue: 'Standort folgt' })}</p>
                  ) : event.locationName ? (
                    /*
                     * Verlinkt wird auch ohne Koordinaten: getMapsSearchUrl fällt dann
                     * auf die Textsuche mit dem vollständigen Ortsnamen zurück. Vorher
                     * hing die Bedingung an den Koordinaten, wodurch dieser Fallback nie
                     * zum Zug kam — der Ort stand stumm als Text da.
                     */
                    <a
                      href={getMapsSearchUrl(event.locationName, event.location?.coordinates)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-semibold text-primary hover:underline"
                    >
                      {shortenAddress(event.locationName)}
                    </a>
                  ) : (
                    <p className="font-semibold">{shortenAddress(event.locationName)}</p>
                  )}
                </div>
              </div>
              {/* Tickets available - hide for external and partner events */}
              {!isExternalEvent && !isPartner && (
                <div className="flex items-center gap-3">
                  <div className="p-2 bg-primary/10 rounded-lg">
                    <Users className="h-5 w-5 text-primary" />
                  </div>
                  <div>
                    <p className="text-sm text-muted-foreground">{t('events.available')}</p>
                    <p className="font-semibold">
                      {isSoldOut ? t('events.soldOut') : `${availableTickets} Tickets`}
                    </p>
                  </div>
                </div>
              )}
              {/* Partner-Event: Angaben aus dem Feed (Preis, Dauer, Sprache, Alter, Plätze) */}
              {isPartner && (
                <>
                  {partnerPrice && (
                    <div className="flex items-center gap-3">
                      <div className="p-2 bg-primary/10 rounded-lg shrink-0">
                        <Ticket className="h-5 w-5 text-primary" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm text-muted-foreground">
                          {t('event.partnerPriceLabel', { defaultValue: 'Preis pro Person' })}
                        </p>
                        <p className="font-semibold">
                          {partnerPrice}
                          {event.partnerInfo?.priceIncludesVat !== false && (
                            <span className="text-sm font-normal text-muted-foreground">
                              {' '}{t('event.partnerPriceInclVat', { defaultValue: 'inkl. USt.' })}
                            </span>
                          )}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {t('event.partnerPriceGroupHint', { defaultValue: 'Der Preis richtet sich nach der Gruppengröße.' })}
                        </p>
                      </div>
                    </div>
                  )}
                  {partnerDuration && (
                    <div className="flex items-center gap-3">
                      <div className="p-2 bg-primary/10 rounded-lg shrink-0">
                        <Timer className="h-5 w-5 text-primary" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm text-muted-foreground">{t('event.partnerDuration', { defaultValue: 'Dauer' })}</p>
                        <p className="font-semibold">{partnerDuration}</p>
                      </div>
                    </div>
                  )}
                  {partnerLanguages && (
                    <div className="flex items-center gap-3">
                      <div className="p-2 bg-primary/10 rounded-lg shrink-0">
                        <Languages className="h-5 w-5 text-primary" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm text-muted-foreground">{t('event.partnerLanguage', { defaultValue: 'Sprache' })}</p>
                        <p className="font-semibold">{partnerLanguages}</p>
                      </div>
                    </div>
                  )}
                  {!!event.minimumAge && event.minimumAge > 0 && (
                    <div className="flex items-center gap-3">
                      <div className="p-2 bg-primary/10 rounded-lg shrink-0">
                        <ShieldCheck className="h-5 w-5 text-primary" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm text-muted-foreground">{t('events.minimumAge')}</p>
                        <p className="font-semibold">
                          {t('event.partnerMinAge', { defaultValue: 'ab {{age}} Jahren', age: event.minimumAge })}
                        </p>
                      </div>
                    </div>
                  )}
                  {partnerPlaces && (
                    <div className="flex items-center gap-3">
                      <div className="p-2 bg-primary/10 rounded-lg shrink-0">
                        <Users className="h-5 w-5 text-primary" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm text-muted-foreground">{t('event.partnerPlaces', { defaultValue: 'Freie Plätze' })}</p>
                        <p className="font-semibold">{partnerPlaces}</p>
                      </div>
                    </div>
                  )}
                  {/* Mit Terminliste stehen die freien Plätze je Termin; hier die Gruppengröße. */}
                  {!partnerPlaces && !!event.partnerInfo?.maxPlaces && event.partnerInfo.maxPlaces > 0 && (
                    <div className="flex items-center gap-3">
                      <div className="p-2 bg-primary/10 rounded-lg shrink-0">
                        <Users className="h-5 w-5 text-primary" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm text-muted-foreground">{t('event.partnerGroupSizeLabel', { defaultValue: 'Gruppengröße' })}</p>
                        <p className="font-semibold">
                          {t('event.partnerGroupSize', {
                            defaultValue: 'bis zu {{count}} Personen je Termin',
                            count: event.partnerInfo.maxPlaces,
                          })}
                        </p>
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>

            <hr />

            {/* Partner-Event: Buchung beim Partner statt SYP-Ticketkauf */}
            {isPartner ? (
              <div className="space-y-4">
                <div className="p-4 bg-violet-50 dark:bg-violet-900/20 rounded-xl">
                  <div className="flex items-center gap-2 mb-2">
                    <ExternalLink className="h-5 w-5 text-violet-600" />
                    <span className="font-semibold text-violet-700 dark:text-violet-300">
                      {t('event.partnerEventTitle', { defaultValue: 'Partner-Event' })}
                    </span>
                  </div>
                  <p className="text-sm text-violet-700/90 dark:text-violet-300/90">
                    {t('event.partnerBookingInfo', {
                      defaultValue: 'Dieses Event wird von {{partner}} veranstaltet. Die Buchung erfolgt direkt bei {{partner}}, nicht über Share Your Party.',
                      partner: partnerLabel,
                    })}
                  </p>
                </div>

                {hasPartnerSlots ? (
                  <Button
                    variant="gradient"
                    size="lg"
                    className="w-full gap-2"
                    onClick={openBooking}
                  >
                    <Calendar className="h-5 w-5" />
                    {t('event.partnerSlotsTitle', { defaultValue: 'Termin wählen' })}
                  </Button>
                ) : bookingUrl ? (
                  <Button
                    variant="gradient"
                    size="lg"
                    className="w-full gap-2"
                    onClick={openBooking}
                  >
                    <ExternalLink className="h-5 w-5" />
                    {t('event.partnerBookAt', { defaultValue: 'Bei {{partner}} buchen', partner: partnerLabel })}
                  </Button>
                ) : (
                  <p className="text-sm text-center text-muted-foreground">
                    {t('event.partnerNoBookingLink', { defaultValue: 'Buchung derzeit nur direkt beim Veranstalter möglich.' })}
                  </p>
                )}

                {/* Nur Admins: Partner-Events pflegt der Feed-Sync, der Eigentümer
                    (Systemkonto) darf weder bearbeiten noch löschen. */}
                {isAdmin && (
                  <div className="space-y-2 pt-4 border-t">
                    <Button variant="outline" className="w-full" asChild>
                      <Link href={`/edit-event/${id}`}>{t('events.editEvent')}</Link>
                    </Button>
                    <Button
                      variant="outline"
                      className="w-full gap-2 text-red-600 border-red-300 hover:bg-red-50 dark:text-red-400 dark:border-red-700 dark:hover:bg-red-950/30"
                      onClick={() => setShowDeleteDialog(true)}
                    >
                      <Trash2 className="h-4 w-4" />
                      {t('events.deleteEvent', { defaultValue: 'Event löschen' })}
                    </Button>
                  </div>
                )}
              </div>
            ) : isExternalEvent ? (
              <div className="space-y-4">
                <div className="p-4 bg-blue-50 dark:bg-blue-900/20 rounded-xl">
                  <div className="flex items-center gap-2 mb-2">
                    <ExternalLink className="h-5 w-5 text-blue-600" />
                    <span className="font-semibold text-blue-700 dark:text-blue-300">
                      {t('event.externalEvent', { defaultValue: 'Externes Event' })}
                    </span>
                  </div>
                  <p className="text-sm text-blue-600 dark:text-blue-400">
                    {t('event.externalEventDescription', {
                      defaultValue: 'Dieses Event wird von Ticketmaster angeboten. Tickets können nur auf der Ticketmaster-Website gekauft werden.'
                    })}
                  </p>
                </div>

                {externalUrl && (
                  <Button
                    variant="gradient"
                    size="lg"
                    className="w-full gap-2"
                    onClick={() => window.open(externalUrl, '_blank', 'noopener,noreferrer')}
                  >
                    <ExternalLink className="h-5 w-5" />
                    {t('event.viewOnTicketmaster', { defaultValue: 'Auf Ticketmaster ansehen' })}
                  </Button>
                )}
              </div>
            ) : (
              <>
                {/* Price / Ticket Tiers */}
                {event.ticketTiers && event.ticketTiers?.length > 0 ? (
                  <div className="space-y-2 mb-4">
                    <p className="text-sm font-medium text-muted-foreground mb-2">
                      {t('events.selectTicketType', { defaultValue: 'Tickettyp wählen' })}
                    </p>
                    {event.ticketTiers?.map((tier: any) => {
                      const isTierSoldOut = tier.quantity != null && tier.soldCount >= tier.quantity
                      const isSelected = selectedTierId === tier._id
                      return (
                        <div
                          key={tier._id}
                          onClick={() => !isTierSoldOut && setSelectedTierId(tier._id)}
                          className={`p-3 rounded-lg border-2 transition-colors ${
                            isTierSoldOut
                              ? 'opacity-50 cursor-not-allowed border-muted'
                              : isSelected
                              ? 'border-primary cursor-pointer bg-primary/5'
                              : 'border-muted cursor-pointer hover:border-primary/50'
                          }`}
                        >
                          <div className="flex items-center justify-between">
                            <div className="flex items-center gap-2">
                              <div className={`w-4 h-4 rounded-full border-2 flex-shrink-0 ${
                                isSelected && !isTierSoldOut
                                  ? 'border-primary bg-primary'
                                  : 'border-muted-foreground'
                              }`} />
                              <span className={`font-medium text-sm ${isTierSoldOut ? 'line-through' : ''}`}>
                                {tier.name}
                              </span>
                            </div>
                            <span className="font-bold text-sm">
                              {tier.price === 0 ? t('events.free') : formatPrice(tier.price)}
                            </span>
                          </div>
                          {tier.description && (
                            <p className="text-xs text-muted-foreground mt-1 ml-6 truncate">
                              {tier.description}
                            </p>
                          )}
                          {isTierSoldOut && (
                            <p className="text-xs text-red-500 mt-1 ml-6">
                              {t('events.soldOut')}
                            </p>
                          )}
                        </div>
                      )
                    })}
                  </div>
                ) : (
                  <div className="flex items-center justify-between mb-4">
                    <span className="text-muted-foreground">{t('events.price')}</span>
                    <span className="text-xl font-bold">
                      {Number(event.price) > 0 ? formatPrice(event.price) : t('events.free')}
                    </span>
                  </div>
                )}

                {/* Purchase Button — für ALLE sichtbar, auch für Creator/Admin */}
                {purchasedTicket ? (
                  <Button variant="gradient" className="w-full gap-2" asChild>
                    <Link href={`/ticket/${purchasedTicket._id || purchasedTicket.id}`}>
                      <CheckCircle className="h-5 w-5" />
                      {t('tickets.viewTicket', { defaultValue: 'Ticket anzeigen' })}
                    </Link>
                  </Button>
                ) : isSoldOut ? (
                  <Button variant="secondary" className="w-full" disabled>
                    {t('events.soldOut')}
                  </Button>
                ) : (
                  <>
                    {slotData && slotData.slots.length > 0 && (
                      <div className="mb-4">
                        <SlotPicker
                          slots={slotData.slots}
                          durationMinutes={slotData.slotDurationMinutes}
                          value={selectedSlotStart}
                          onChange={setSelectedSlotStart}
                        />
                      </div>
                    )}
                    {isDoorPayment && (
                      <div className="flex items-start gap-2 p-3 bg-orange-50 dark:bg-orange-950/20 rounded-lg border border-orange-200 dark:border-orange-800 mb-2">
                        <Info className="h-4 w-4 text-orange-500 flex-shrink-0 mt-0.5" />
                        <p className="text-xs text-orange-700 dark:text-orange-300">
                          {t('event.doorPaymentInfo', {
                            defaultValue: 'Die Tickets für dieses Event werden ausschließlich an der Abendkasse verkauft. Du zahlst das Ticket vor Ort.'
                          })}
                        </p>
                      </div>
                    )}
                    {isAuthenticated && userBalance > 0 && !isDoorPayment && displayPrice > 0 && (
                      <div className="flex items-center justify-between p-3 bg-green-50 dark:bg-green-950/20 rounded-lg border border-green-200 dark:border-green-800 mb-2">
                        <div className="flex items-center gap-2">
                          <input
                            type="checkbox"
                            id="useBalance"
                            checked={useBalance}
                            onChange={(e) => setUseBalance(e.target.checked)}
                            className="rounded border-green-300 text-green-600 focus:ring-green-500"
                          />
                          <label htmlFor="useBalance" className="text-sm text-green-700 dark:text-green-300">
                            {t('tickets.useBalance', { defaultValue: 'Guthaben einsetzen' })}
                          </label>
                        </div>
                        <span className="text-sm font-medium text-green-700 dark:text-green-300">
                          {(userBalance / 100).toFixed(2).replace('.', ',')} €
                        </span>
                      </div>
                    )}
                    {/* Nach der Ziehung fällt der Gewinnspiel-Zweig weg und der reguläre
                        Ticket-Button greift — das Event findet weiter statt und bleibt
                        buchbar, nur eben ohne Gewinnspiel-Aufmachung. */}
                    {event?.isRaffle && !isRaffleAlreadyDrawn ? (
                      <>
                        {rafflePartnerName && (
                          <label className="mb-3 flex items-start gap-2 rounded-lg border p-3 text-xs text-muted-foreground cursor-pointer">
                            <input
                              type="checkbox"
                              checked={rafflePartnerConsent}
                              onChange={(e) => setRafflePartnerConsent(e.target.checked)}
                              className="mt-0.5 h-4 w-4 shrink-0 rounded border-input"
                            />
                            <span>
                              {t('raffle.partnerConsent', {
                                partner: rafflePartnerName,
                                defaultValue:
                                  'Ich bin einverstanden, dass mein Name und meine E-Mail-Adresse an {{partner}} zu Werbezwecken weitergegeben werden (freiwillig, jederzeit widerrufbar unter office@shareyourparty.de).',
                              })}{' '}
                              <span className="block mt-1">
                                {t('raffle.partnerConsentOptional', {
                                  defaultValue: 'Für die Teilnahme am Gewinnspiel ist das nicht erforderlich.',
                                })}
                              </span>
                            </span>
                          </label>
                        )}
                        <Button
                          variant="default"
                          className="w-full bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-600 hover:to-orange-600 text-white font-bold"
                          onClick={handlePurchaseTicket}
                          loading={isPurchasing}
                          disabled={
                            isPurchasing ||
                            ((event?.ticketTiers?.length ?? 0) > 0 && !selectedTierId)
                          }
                        >
                          🎰 {t('raffle.ctaButton', { defaultValue: 'Am Gewinnspiel teilnehmen' })}
                        </Button>
                        {isDrawOnSite && (
                          <p className="mt-2 text-center text-xs text-muted-foreground">
                            {t('raffle.attendanceHint', {
                              defaultValue: 'Ziehung vor Ort — Anwesenheit erforderlich',
                            })}
                          </p>
                        )}
                      </>
                    ) : (
                      <Button
                        variant="gradient"
                        size="lg"
                        className="w-full gap-2"
                        onClick={handlePurchaseTicket}
                        loading={isPurchasing}
                        disabled={
                          isPurchasing ||
                          ((event?.ticketTiers?.length ?? 0) > 0 && !selectedTierId)
                        }
                      >
                        <Ticket className="h-5 w-5" />
                        {isDoorPayment || Number(event.price) === 0
                          ? t('tickets.imIn', { defaultValue: 'Bin dabei' })
                          : t('tickets.buyTicket')}
                      </Button>
                    )}
                  </>
                )}

                {/* Als Post teilen — nur für interne Events, da post.eventId auf ein
                    echtes Event referenziert (Ticketmaster-IDs sind keine ObjectIds). */}
                {!isExternalEvent && eventId && event?.name && (
                  <Button
                    variant="outline"
                    className="w-full gap-2 mt-2"
                    onClick={() => router.push(localePath(
                      `/feed?shareEvent=${eventId}&shareEventTitle=${encodeURIComponent(event.name)}`
                    ))}
                  >
                    <PenSquare className="h-4 w-4" />
                    {t('event.shareAsPost', { defaultValue: 'Als Post teilen' })}
                  </Button>
                )}

                {/* Verwaltungs-Buttons — zusätzlich, nur für Creator/Admin */}
                {(isOwner || isAdmin) && (
                  <div className="space-y-2 pt-4 border-t">
                    <Button variant="outline" className="w-full" asChild>
                      <Link href={`/edit-event/${id}`}>{t('events.editEvent')}</Link>
                    </Button>
                    <Button variant="gradient" className="w-full gap-2" asChild>
                      <Link href={`/scan/${eventId}`}>
                        <ScanLine className="h-4 w-4" />
                        {t('tickets.scanTickets')}
                      </Link>
                    </Button>
                    <Button variant="outline" className="w-full gap-2" asChild>
                      <Link href={`/scan/${eventId}/statistics?name=${encodeURIComponent(event?.name || '')}`}>
                        <Users className="h-4 w-4" />
                        {t('tickets.scanStatistics')}
                      </Link>
                    </Button>
                    <Button variant="outline" className="w-full gap-2" asChild>
                      <Link href={`/scan/${eventId}/access`}>
                        <KeyRound className="h-4 w-4" />
                        {t('tickets.scanAccess', { defaultValue: 'Scan-Berechtigungen' })}
                      </Link>
                    </Button>
                    {/* Wie in MyEvents: nur der Eigentümer (nicht Admins, die
                        Promo-Route lässt sie nicht zu) und nur freigegebene Events. */}
                    {isOwner && event.status === 'Approved' && (
                      <Button variant="outline" className="w-full gap-2" onClick={() => setShowQrDialog(true)}>
                        <QrCode className="h-4 w-4" />
                        {t('promo.qrButton', { defaultValue: 'QR-Code zum Aufhängen' })}
                      </Button>
                    )}
                    <Button variant="outline" className="w-full gap-2" asChild>
                      <Link href={`/event/${id}/guests`}>
                        <Users className="h-4 w-4" />
                        {t('manageGuests.title', { defaultValue: 'Gästeliste' })}
                      </Link>
                    </Button>
                    {!isEventOver(event.eventEndTime, event.eventStartTime || event.eventDate) && (
                      <Button
                        variant="outline"
                        className="w-full gap-2 text-amber-500 border-amber-200 hover:bg-amber-50 dark:hover:bg-amber-950/20"
                        onClick={() => setShowBoostModal(true)}
                      >
                        <Zap className="h-4 w-4" />
                        {(event as any).boostStatus === 'active' ? 'Boost aktiv' : 'Event boosten'}
                      </Button>
                    )}
                    {(isOwner || isAdmin) && event?.isRaffle && (raffleStatus?.raffleStatus === 'active' || raffleStatus?.raffleStatus === 'drawing') && (
                      <Button
                        variant="gradient"
                        className="w-full"
                        onClick={handleDrawRaffle}
                        disabled={drawLoading}
                      >
                        {drawLoading && <Loader2 className="h-4 w-4 animate-spin mr-2" />}
                        🎰 {t('raffle.drawNow', { defaultValue: 'Gewinner jetzt ziehen' })}
                      </Button>
                    )}
                    <Button
                      variant="outline"
                      className="w-full gap-2 text-red-600 border-red-300 hover:bg-red-50 dark:text-red-400 dark:border-red-700 dark:hover:bg-red-950/30"
                      onClick={() => setShowDeleteDialog(true)}
                    >
                      <Trash2 className="h-4 w-4" />
                      {t('events.deleteEvent', { defaultValue: 'Event löschen' })}
                    </Button>
                    {(event as any).eventSeriesId && (
                      <Button
                        variant="outline"
                        className="w-full gap-2 text-red-600 border-red-300 hover:bg-red-50 dark:text-red-400 dark:border-red-700 dark:hover:bg-red-950/30"
                        onClick={() => setShowDeleteSeriesDialog(true)}
                      >
                        <Trash2 className="h-4 w-4" />
                        {t('events.deleteEventSeries', { defaultValue: 'Event Serie löschen' })}
                      </Button>
                    )}
                  </div>
                )}
              </>
            )}

            {/* Partner-Events zeigen das Mindestalter oben in den Infozeilen. */}
            {!isPartner && event.minimumAge && event.minimumAge > 0 && (
              <p className="text-sm text-center text-muted-foreground">
                {t('events.minimumAge')}: {event.minimumAge} {t('events.years')}
              </p>
            )}
          </div>
        </div>
      </div>

      {/* Sticky Raffle Bar */}
      {/* bottom-32 = Bottombar (64px) + Sticky-CTA (~57px); auf Desktop (keine der beiden
          Leisten) bündig unten.
          z-40 hält die Leiste unter Dialogen/Modals (z-50), aber über dem Seiteninhalt.
          overflow-hidden + truncate: ein langer rafflePrize hat die Zeile sonst über den
          Viewport hinaus gedehnt und die Seite horizontal scrollbar gemacht. */}
      {showStickyRaffleBar && (
        <div className="fixed bottom-32 md:bottom-0 left-0 right-0 z-40 overflow-hidden bg-gradient-to-r from-amber-500 via-orange-500 to-amber-500 text-white shadow-lg border-t border-amber-400">
          <div className="max-w-4xl mx-auto px-3 py-2 flex items-center gap-2">
            <div className="flex-1 min-w-0">
              <p className="font-bold text-xs truncate">
                🎁 {event.rafflePrize || t('raffle.prizeFallback', { defaultValue: 'Tolle Preise zu gewinnen!' })}
              </p>
              <p className="text-[10px] text-white/80 truncate">
                {t('raffle.stickySubline', { defaultValue: 'Nimm kostenlos am Gewinnspiel teil.' })}
              </p>
            </div>
            <Button
              variant="secondary"
              size="sm"
              className="shrink-0 h-8 px-3 rounded-full bg-white text-amber-600 hover:bg-white/90 font-bold text-xs"
              onClick={() => {
                document.getElementById('ticket-section')?.scrollIntoView({ behavior: 'smooth' })
              }}
            >
              🎰 {t('raffle.participateNow', { defaultValue: 'Jetzt teilnehmen' })}
            </Button>
            <button
              onClick={() => setShowRaffleBanner(false)}
              aria-label={t('common.close', { defaultValue: 'Schließen' })}
              className="shrink-0 text-white/70 hover:text-white p-1 text-sm"
            >
              ✕
            </button>
          </div>
        </div>
      )}

      {/* Sticky CTA für Partner-Events — nur Mobile: Preis ab und Buchungsbutton zum Partner. */}
      {showPartnerStickyCta && (
        <div className="fixed bottom-16 left-0 right-0 z-30 md:hidden bg-background/95 backdrop-blur border-t px-4 py-2.5">
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs text-muted-foreground leading-none truncate">{partnerLabel}</p>
              <p className="font-bold text-sm truncate">
                {partnerPrice ?? t('event.priceOnWebsite', { defaultValue: 'Preis auf Website' })}
              </p>
            </div>
            <Button
              variant="gradient"
              size="sm"
              className="shrink-0 gap-1.5 font-bold"
              onClick={openBooking}
            >
              {hasPartnerSlots ? <Calendar className="h-4 w-4" /> : <ExternalLink className="h-4 w-4" />}
              {hasPartnerSlots
                ? t('event.partnerSlotsTitle', { defaultValue: 'Termin wählen' })
                : t('event.partnerBook', { defaultValue: 'Buchen' })}
            </Button>
          </div>
        </div>
      )}

      {/* Sticky CTA — nur Mobile, zusätzlich zum Button im Ticket-Bereich.
          z-30: unter dem Raffle-Banner (z-40) und unter Dialogen (z-50).
          Zustände und Texte spiegeln exakt den Ticket-Bereich weiter oben. */}
      {showStickyCta && (
        <div className="fixed bottom-16 left-0 right-0 z-30 md:hidden bg-background/95 backdrop-blur border-t px-4 py-2.5">
          <div className="flex items-center justify-between gap-3">
            {/* Preis-Info links */}
            <div className="min-w-0">
              {isSoldOut ? (
                <p className="font-bold text-sm text-muted-foreground truncate">
                  {t('events.soldOut')}
                </p>
              ) : isDoorPayment ? (
                <p className="font-bold text-sm truncate">
                  {t('event.doorPayment', { defaultValue: 'Abendkasse' })}
                </p>
              ) : lowestTicketPrice > 0 ? (
                <>
                  {(event.ticketTiers?.length ?? 0) > 0 && (
                    <p className="text-xs text-muted-foreground leading-none">
                      {t('event.priceFrom', { defaultValue: 'ab' })}
                    </p>
                  )}
                  <p className="font-bold text-sm truncate">{formatPrice(lowestTicketPrice)}</p>
                </>
              ) : (
                <p className={cn(
                  "font-bold text-sm truncate",
                  event.isRaffle && !isRaffleAlreadyDrawn ? "text-amber-600" : "text-green-600"
                )}>
                  {t('events.free')}
                </p>
              )}
            </div>

            {/* CTA rechts */}
            {purchasedTicket ? (
              <Button variant="outline" size="sm" className="shrink-0 gap-1.5" asChild>
                <Link href={`/ticket/${purchasedTicket._id || purchasedTicket.id}`}>
                  <CheckCircle className="h-4 w-4" />
                  {t('tickets.viewTicket', { defaultValue: 'Ticket anzeigen' })}
                </Link>
              </Button>
            ) : isSoldOut ? (
              <Button variant="secondary" size="sm" className="shrink-0" disabled>
                {t('events.soldOut')}
              </Button>
            ) : event.isRaffle && !isRaffleAlreadyDrawn ? (
              // Zweiter Teilnahme-Einstieg (mobile Sticky-Leiste). Nach der Ziehung
              // greift auch hier der reguläre Ticket-Button aus dem else-Zweig.
              <Button
                size="sm"
                className="shrink-0 bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-600 hover:to-orange-600 text-white font-bold"
                onClick={handlePurchaseTicket}
                loading={isPurchasing}
                disabled={
                  isPurchasing ||
                  ((event?.ticketTiers?.length ?? 0) > 0 && !selectedTierId)
                }
              >
                🎰 {t('raffle.ctaButton', { defaultValue: 'Am Gewinnspiel teilnehmen' })}
              </Button>
            ) : (
              <Button
                variant="gradient"
                size="sm"
                className="shrink-0 gap-1.5 font-bold"
                onClick={handlePurchaseTicket}
                loading={isPurchasing}
                disabled={
                  isPurchasing ||
                  ((event?.ticketTiers?.length ?? 0) > 0 && !selectedTierId)
                }
              >
                <Ticket className="h-4 w-4" />
                {isDoorPayment || Number(event.price) === 0
                  ? t('tickets.imIn', { defaultValue: 'Bin dabei' })
                  : t('tickets.buyTicket')}
              </Button>
            )}
          </div>
        </div>
      )}

      {/* Image Viewer Modal */}
      <ImageViewer
        images={[
          resolveImageUrl(event.locationImages?.[0]?.url || event.thumbnailUrl || event.images?.[0]) || '',
          ...(event.locationImages && event.locationImages.length > 0
            ? event.locationImages.slice(1).map(img => resolveImageUrl(img.url) || '')
            : (event.images || []).slice(1).map(img => resolveImageUrl(img) || '')
          )
        ].filter(Boolean)}
        initialIndex={imageViewerIndex}
        isOpen={imageViewerOpen}
        onClose={() => setImageViewerOpen(false)}
        alt={event.name}
      />

      {/* Cancel Confirmation Dialog */}
      {showBoostModal && event && (
        <BoostModal
          eventId={eventId!}
          eventName={event.name}
          boostStatus={(event as any).boostStatus}
          boostBudget={(event as any).boostBudget}
          boostDailyBudget={(event as any).boostDailyBudget}
          boostEndDate={(event as any).boostEndDate}
          boostRadius={(event as any).boostRadius}
          boostImpressions={(event as any).boostImpressions}
          open={showBoostModal}
          onClose={() => setShowBoostModal(false)}
        />
      )}

      {showQrDialog && event && (
        <EventQrDialog
          eventId={eventId!}
          eventName={event.name}
          open={showQrDialog}
          onClose={() => setShowQrDialog(false)}
        />
      )}

      {showCancelConfirm && purchasedTicket && (
        <div
          className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50"
          onClick={() => setShowCancelConfirm(false)}
        >
          <Card className="max-w-md w-full" onClick={e => e.stopPropagation()}>
            <CardContent className="p-6 space-y-4">
              <h3 className="text-lg font-bold">{t('tickets.cancelTitle')}</h3>

              {isRefundPreviewLoading ? (
                <div className="flex items-center justify-center py-4">
                  <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
                  <span className="ml-2 text-muted-foreground">{t('tickets.calculatingRefund')}</span>
                </div>
              ) : refundPreview ? (
                <div className="space-y-2 p-4 bg-muted/50 rounded-lg">
                  <p className="text-sm">
                    Möchtest du dein Ticket für <strong>{event?.name}</strong> wirklich stornieren?
                  </p>
                  <div className="space-y-1 mt-3">
                    <div className="flex justify-between text-sm">
                      <span>Erstattungsbetrag:</span>
                      <span className="font-bold text-green-600">{formatPrice(refundPreview.refundAmount)}</span>
                    </div>
                    <div className="flex justify-between text-sm text-muted-foreground">
                      <span>Bezahlt:</span>
                      <span>{formatPrice(refundAmounts.paid)}</span>
                    </div>
                    <div className="flex justify-between text-sm text-muted-foreground">
                      <span>{t('tickets.retainedFees', { defaultValue: 'Einbehaltene Gebühren' })}:</span>
                      <span>{formatPrice(refundAmounts.retainedFees)}</span>
                    </div>
                  </div>
                  <p className="text-xs text-muted-foreground mt-2">
                    Die Erstattung erfolgt innerhalb von 5-10 Werktagen.
                  </p>
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">
                  Möchtest du dein Ticket für <strong>{event?.name}</strong> wirklich stornieren?
                  Die Erstattung erfolgt innerhalb von 5-10 Werktagen.
                </p>
              )}

              <div className="flex gap-2">
                <Button
                  variant="outline"
                  className="flex-1"
                  onClick={() => setShowCancelConfirm(false)}
                >
                  {t('common.no')}
                </Button>
                <Button
                  variant="destructive"
                  className="flex-1"
                  onClick={() => cancelMutation.mutate(
                    purchasedTicket._id || purchasedTicket.id || ''
                  )}
                  disabled={cancelMutation.isPending}
                >
                  {cancelMutation.isPending && <Loader2 className="h-4 w-4 animate-spin mr-2" />}
                  {t('tickets.confirmCancel')}
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Stripe Payment Modal */}
      <PaymentWrapper
        isOpen={isPaymentOpen}
        onClose={closePayment}
        clientSecret={paymentData.clientSecret}
        paymentIntentId={paymentData.paymentIntentId}
        eventName={paymentData.eventName}
        amount={paymentData.amount}
        eventId={paymentData.eventId}
        organizerType={event?.organizerType}
        organizerImprint={event?.organizerImprint}
      />

      {/* Delete Event Confirmation Dialog */}
      <AlertDialog open={showDeleteDialog} onOpenChange={setShowDeleteDialog}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {t('events.deleteEventTitle', { defaultValue: 'Event löschen?' })}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {t('events.deleteEventMessage', { defaultValue: 'Möchtest du dieses Event wirklich löschen? Diese Aktion kann nicht rückgängig gemacht werden.' })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isDeleting} onClick={() => setShowDeleteDialog(false)}>
              {t('common.cancel')}
            </AlertDialogCancel>
            <AlertDialogAction
              className="bg-red-500 hover:bg-red-600"
              onClick={handleDeleteEvent}
              disabled={isDeleting}
            >
              {isDeleting
                ? t('common.loading')
                : t('common.delete')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={showDeleteSeriesDialog} onOpenChange={setShowDeleteSeriesDialog}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('events.deleteSeriesTitle', { defaultValue: 'Event Serie löschen?' })}</AlertDialogTitle>
            <AlertDialogDescription>
              {t('events.deleteSeriesMessage', { defaultValue: 'Möchtest du die gesamte Event-Serie wirklich löschen? Alle Events dieser Serie werden unwiderruflich gelöscht.' })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isDeletingSeries} onClick={() => setShowDeleteSeriesDialog(false)}>
              {t('common.cancel')}
            </AlertDialogCancel>
            <AlertDialogAction
              className="bg-red-500 hover:bg-red-600"
              onClick={handleDeleteEventSeries}
              disabled={isDeletingSeries}
            >
              {isDeletingSeries ? t('common.loading') : 'Alle löschen'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <PurchaseQuestionsDialog
        open={questionsDialogOpen}
        onOpenChange={setQuestionsDialogOpen}
        questions={(event?.questions as any) || []}
        submitting={isPurchasing}
        onSubmit={(answers) => {
          setPendingAnswers(answers)
          setQuestionsDialogOpen(false)
          executePurchase(answers)
        }}
      />

      {/*
       * Vollbild-Ansicht der Event-Memories.
       *
       * Hier stand bis zuletzt eine Eigenbau-Lightbox ganz ohne Interaktion:
       * Zähler, Medium, Uploader-Chip — kein 👍, kein Smile, keine Kommentare.
       * Reagieren ging deshalb nur über MemoryGallery, und die rendert nur für
       * Ticket-Besitzer. Jetzt öffnet überall derselbe MemoryViewer.
       *
       * `ticketId` kommt pro Memory aus GET /events/:id/memories — das Backend
       * hängt sie an jede Memory an (event.service.ts), und Reaktionen laufen
       * über /tickets/:ticketId/memories/:memoryId/reactions.
       */}
      {fullscreenMemoryIndex !== null && sortedEventMemories[fullscreenMemoryIndex] && (() => {
        const memory = sortedEventMemories[fullscreenMemoryIndex]
        const isOwn = isOwnEventMemory(memory)

        return (
          <MemoryViewer
            memory={memory}
            ticketId={memory.ticketId || ''}
            eventId={eventId!}
            eventTitle={event.name}
            memoryIndex={fullscreenMemoryIndex}
            totalCount={sortedEventMemories.length}
            onNavigate={(index) => setFullscreenMemoryIndex(index)}
            initialAction={fullscreenMemoryAction}
            onClose={() => {
              setFullscreenMemoryIndex(null)
              setFullscreenMemoryAction(undefined)
            }}
            userReaction={getUserReaction(
              (memory.reactions || []) as Reaction[],
              currentUserId ?? undefined,
            )}
            reactionCount={memory.reactions?.length || 0}
            isPublicEvent={event.visibility === 'public'}
            // Bisher nur in der MemoryGallery — dort ebenfalls nur für eigene.
            onDelete={isOwn ? () => {
              if (confirm(t('memories.deleteConfirm'))) {
                deleteMemoryMutation.mutate(memory)
              }
            } : undefined}
            onToggleHighlight={isOwn ? () => highlightMemoryMutation.mutate(memory) : undefined}
            isHighlighted={isMemoryHighlighted(memory)}
            photoTags={memory.photoTags}
            /*
             * Ohne diese Liste konnte der Viewer den Uploader nicht auflösen:
             * Die Memories dieses Endpunkts tragen nur dessen _id. Die anderen
             * Einstiegspunkte (MemoryGallery, EventMemories) reichen sie längst
             * durch — hier fehlte sie. Dieselbe Liste dient dem Markieren.
             */
            participants={eventParticipants}
            canTag={eventHasStarted && isOwn}
            onAddTag={(taggedUserId, x, y) =>
              tagMemoryMutation.mutate({ memory, userId: taggedUserId, x, y })
            }
            // Melden wie in EventMemories: nur fremde Erinnerungen und nur
            // angemeldet (POST /reports verlangt ein Konto; Gäste sehen den
            // Knopf an keiner Stelle).
            onReport={currentUserId && !isOwn ? () => setReportingMemory(memory) : undefined}
            onMemoryUpdate={(updated) => {
              // Optimistisch auch in der Kachel-Liste nachziehen, damit Zahl und
              // eigene Reaktion dort sofort stimmen und nicht erst nach dem Refetch.
              // Schlüssel wie bei der Abfrage oben: eventId, nicht der Routenparameter.
              queryClient.setQueryData(['eventMemories', eventId], (old: any[] | undefined) =>
                (old || []).map((m) =>
                  getMemoryId(m) === getMemoryId(updated) ? { ...m, ...updated } : m,
                ),
              )
            }}
          />
        )
      })()}

      {/*
        * ticketId und memoryId kommen aus der gemeldeten Erinnerung selbst
        * (GET /events/:id/memories liefert beide an jeder Erinnerung) — nicht
        * aus dem Ticket des Meldenden.
        */}
      {reportingMemory && (
        <ReportModal
          open={!!reportingMemory}
          onClose={() => setReportingMemory(null)}
          contentType="memory"
          ticketId={reportingMemory.ticketId}
          eventId={eventId!}
          memoryId={getMemoryId(reportingMemory)}
        />
      )}

    </div>
  )
}

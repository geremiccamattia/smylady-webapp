'use client'

import { useEffect, useRef, useState } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { Trans, useTranslation } from 'react-i18next'
import { ArrowRight, Check, Euro, Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import CaseStudiesSection from '@/components/creator-events/CaseStudiesSection'
import type { CaseStudy } from '@/services/cases'
import { Label } from '@/components/ui/label'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { useToast } from '@/hooks/use-toast'
import { useLocalePath } from '@/hooks/useLocalePath'
import { cn } from '@/lib/utils'
import { apiClient } from '@/services/api'
import { getMarketingConsent } from '@/components/CookieConsent'

const L = 'influencerEvents.landing'

// Markenverlauf #ff6b9d → #9b59b6 — für Flächen ohne Text (Sticker-Hintergrund,
// Nummern, Balken, aktive Umschalter mit kurzem Text).
const BRAND_GRADIENT = 'bg-gradient-to-br from-party-pink to-party-purple'
// Für Flächen mit weißem Fließtext/Button-Text: Startfarbe pink-600 statt
// #ff6b9d, damit Weiß auf dem Verlauf mind. 4,5:1 erreicht. Endfarbe bleibt Marke.
const CTA_GRADIENT = 'bg-gradient-to-br from-pink-600 to-party-purple'
const GRADIENT_TEXT = 'bg-gradient-to-br from-pink-500 to-purple-600 bg-clip-text text-transparent'
const FOCUS_RING =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background'
const KICKER = 'inline-flex items-center gap-2.5 text-xs font-bold uppercase tracking-[0.12em] text-pink-600'
const KICKER_BAR = 'h-[3px] w-[26px] rounded-full bg-gradient-to-r from-party-pink to-party-purple'
const SECTION_TITLE = 'text-[2rem] md:text-[2.6rem] lg:text-[3.1rem] font-extrabold leading-[1.08] tracking-tight'

type PackageKey = 'pilot' | 'growth' | 'custom'
type ReportKey = 'pilot' | 'growth'
type RequesterType = 'brand' | 'agency'
type EventTypeKey = 'popup' | 'launch' | 'opening' | 'brandEvent' | 'other'

const PACKAGE_OPTIONS: { value: PackageKey; key: string }[] = [
  { value: 'pilot', key: 'interestPilot' },
  { value: 'growth', key: 'interestGrowth' },
  { value: 'custom', key: 'interestCustom' },
]

const EVENT_TYPE_OPTIONS: { value: EventTypeKey; key: string }[] = [
  { value: 'popup', key: 'eventTypePopup' },
  { value: 'launch', key: 'eventTypeLaunch' },
  { value: 'opening', key: 'eventTypeOpening' },
  { value: 'brandEvent', key: 'eventTypeBrandEvent' },
  { value: 'other', key: 'eventTypeOther' },
]

const MARQUEE_KEYS = ['item1', 'item2', 'item3', 'item4', 'item5', 'item6']

type BarTone = 'brand' | 'purple' | 'orange'
const BAR_TONE_CLASS: Record<BarTone, string> = {
  brand: BRAND_GRADIENT,
  purple: 'bg-[#8a4fc4]',
  orange: 'bg-orange-500',
}

const REPORTS: Record<ReportKey, { bars: { width: number; tone: BarTone }[] }> = {
  pilot: {
    bars: [
      { width: 92, tone: 'brand' },
      { width: 64, tone: 'purple' },
      { width: 50, tone: 'orange' },
    ],
  },
  growth: {
    bars: [
      { width: 100, tone: 'brand' },
      { width: 78, tone: 'purple' },
      { width: 61, tone: 'orange' },
      { width: 47, tone: 'brand' },
      { width: 35, tone: 'purple' },
    ],
  },
}

const CASES = [
  {
    key: 'case1',
    src: '/images/creator-events/creator-events-evening-gowns.webp',
    objectPosition: 'object-[50%_30%]',
  },
  {
    key: 'case2',
    src: '/images/creator-events/creator-events-unboxing-filming.webp',
    // Hochformat: Handy (oben) und Produkt in der Hand (Mitte) bleiben im Ausschnitt.
    objectPosition: 'object-[50%_25%]',
  },
  {
    key: 'case3',
    src: '/images/creator-events/creator-events-open-sign.webp',
    objectPosition: 'object-center',
  },
]

const FAQ_KEYS = [1, 2, 3, 4, 5, 6]

// Nummern der Paketpunkte je Paket (Schlüssel pricing.<plan>Item<n>).
const PLAN_ITEMS: Record<'pilot' | 'growth', number[]> = {
  pilot: [1, 2, 3, 4, 5],
  growth: [1, 2, 3, 4],
}

interface FormState {
  requesterType: RequesterType
  name: string
  company: string
  website: string
  email: string
  interest: PackageKey
  eventType: EventTypeKey
  eventSentence: string
}

const INITIAL_FORM: FormState = {
  requesterType: 'brand',
  name: '',
  company: '',
  website: '',
  email: '',
  interest: 'pilot',
  eventType: 'popup',
  eventSentence: '',
}

function prefersReducedMotion() {
  return typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

function CheckIcon({ className }: { className?: string }) {
  return <Check aria-hidden="true" className={cn('h-[18px] w-[18px] shrink-0', className)} strokeWidth={2.6} />
}

interface CreatorEventsPageProps {
  /**
   * Case Studies aus WordPress. Kommen aus der server-seitigen page.tsx —
   * diese Komponente ist 'use client' und darf nicht selbst am CMS hängen.
   * Standard ist ein leeres Array, dann entfällt der Abschnitt.
   */
  cases?: CaseStudy[]
}

export default function CreatorEventsPage({ cases = [] }: CreatorEventsPageProps) {
  const { t, i18n } = useTranslation()
  const { toast } = useToast()
  const localePath = useLocalePath()

  const [form, setForm] = useState<FormState>(INITIAL_FORM)
  const [submitted, setSubmitted] = useState(false)
  const [isLoading, setIsLoading] = useState(false)
  const [report, setReport] = useState<ReportKey>('pilot')
  const [barsVisible, setBarsVisible] = useState(false)
  const marqueeRef = useRef<HTMLDivElement>(null)

  const lt = (key: string) => t(`${L}.${key}`)

  // Balkenanimation: bei jedem Wechsel von 0 auf Zielbreite.
  useEffect(() => {
    setBarsVisible(false)
    let inner = 0
    const outer = requestAnimationFrame(() => {
      inner = requestAnimationFrame(() => setBarsVisible(true))
    })
    return () => {
      cancelAnimationFrame(outer)
      cancelAnimationFrame(inner)
    }
  }, [report])

  // Laufband: nur ohne prefers-reduced-motion, reagiert auch auf Änderungen der Einstellung.
  useEffect(() => {
    const track = marqueeRef.current
    if (!track || typeof track.animate !== 'function') return
    const media = window.matchMedia('(prefers-reduced-motion: reduce)')
    let animation: Animation | null = null
    const apply = () => {
      animation?.cancel()
      animation = null
      if (!media.matches) {
        animation = track.animate(
          [{ transform: 'translateX(0)' }, { transform: 'translateX(-50%)' }],
          { duration: 26000, iterations: Infinity, easing: 'linear' }
        )
      }
    }
    apply()
    media.addEventListener('change', apply)
    return () => {
      media.removeEventListener('change', apply)
      animation?.cancel()
    }
  }, [])

  const scrollToInquiry = (pkg?: PackageKey) => {
    if (pkg) setForm((prev) => ({ ...prev, interest: pkg }))
    document
      .getElementById('anfrage')
      ?.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth' })
  }

  const updateField = <K extends keyof FormState>(field: K, value: FormState[K]) => {
    setForm((prev) => ({ ...prev, [field]: value }))
  }

  // Die Nachricht landet im (deutschsprachigen) Admin Panel — daher immer mit den
  // deutschen Bezeichnungen, unabhängig von der Seitensprache.
  // Das Admin Panel zeigt in der Tabelle nur die ersten 40 Zeichen — deshalb
  // stehen Paket und Art des Events in Zeile 1.
  const eventTypeLabelDe = () =>
    i18n.getFixedT('de')(`${L}.form.${EVENT_TYPE_OPTIONS.find((o) => o.value === form.eventType)!.key}`)

  const buildMessage = () => {
    const deT = i18n.getFixedT('de')
    const de = (key: string) => deT(`${L}.form.${key}`)
    const lines = [
      `${de('interestLabel')}: ${de(PACKAGE_OPTIONS.find((o) => o.value === form.interest)!.key)} · ${de('eventTypeLabel')}: ${eventTypeLabelDe()}`,
      `${de('requesterMessageLabel')}: ${de(form.requesterType === 'agency' ? 'requesterAgency' : 'requesterBrand')}`,
      `${de('websiteLabel')}: ${form.website.trim()}`,
    ]
    const sentence = form.eventSentence.trim()
    if (sentence) lines.push(`Event: ${sentence}`)
    return lines.join('\n')
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()

    if (!form.name.trim() || !form.email.trim() || !form.company.trim() || !form.website.trim()) {
      toast({
        variant: 'destructive',
        title: t('influencerEvents.requiredError', { defaultValue: 'Bitte fülle alle Pflichtfelder aus.' }),
      })
      return
    }

    setIsLoading(true)
    try {
      await apiClient.post('/influencer/business-inquiry', {
        name: form.name.trim(),
        email: form.email.trim(),
        company: form.company.trim(),
        promotion: eventTypeLabelDe(),
        message: buildMessage(),
        trackingConsent: getMarketingConsent(),
      })
      setSubmitted(true)
    } catch (error: any) {
      toast({
        variant: 'destructive',
        title: t('influencerEvents.submitError', { defaultValue: 'Anfrage konnte nicht gesendet werden.' }),
        description: error.response?.data?.message || '',
      })
    } finally {
      setIsLoading(false)
    }
  }

  const ctaButtonClass = cn(
    'inline-flex min-h-[54px] items-center justify-center gap-2.5 rounded-xl px-7 py-3.5 text-base font-extrabold text-white',
    'shadow-[0_14px_34px_rgba(219,39,119,0.32)] transition hover:-translate-y-0.5 hover:brightness-105 motion-reduce:transition-none motion-reduce:hover:translate-y-0',
    CTA_GRADIENT,
    FOCUS_RING
  )

  const renderCta = (pkg: PackageKey, className?: string) => (
    <button type="button" onClick={() => scrollToInquiry(pkg)} className={cn(ctaButtonClass, className)}>
      {lt('hero.cta')}
      <ArrowRight aria-hidden="true" className="h-[18px] w-[18px]" strokeWidth={2.4} />
    </button>
  )

  const reportData = REPORTS[report]
  const reportPrefix = `report.${report}`

  const inputClass =
    'h-12 rounded-xl border-slate-200 bg-white text-base text-slate-950 placeholder:text-slate-500 focus-visible:ring-ring'

  return (
    <div className="mx-auto max-w-[1200px] pb-16">
      {/* 1 · Hero */}
      <section className="relative mt-4 overflow-hidden rounded-3xl bg-background px-4 py-12 md:px-10 md:py-16">
        <div aria-hidden="true" className="pointer-events-none absolute -right-24 -top-24 h-96 w-96 rounded-full bg-party-pink/20 blur-3xl" />
        <div aria-hidden="true" className="pointer-events-none absolute -bottom-24 -left-24 h-96 w-96 rounded-full bg-party-purple/15 blur-3xl" />
        <div className="relative grid items-center gap-12 lg:grid-cols-[1.05fr_0.95fr] lg:gap-14">
          <div>
            <span className="inline-flex items-center gap-2 rounded-full border border-primary/40 bg-primary/10 px-4 py-2 text-[0.7rem] font-bold uppercase tracking-[0.12em] text-pink-700 sm:text-xs">
              <span aria-hidden="true" className="h-2 w-2 shrink-0 rounded-full bg-pink-500" />
              {lt('hero.badge')}
            </span>
            <h1 className="mb-5 mt-6 text-[2.5rem] font-extrabold leading-[1.08] tracking-tight sm:text-5xl lg:text-[4.2rem]">
              {lt('hero.title1')}
              <br />
              {lt('hero.title2')} <span className={GRADIENT_TEXT}>{lt('hero.titleHighlight')}</span>
            </h1>
            <p className="max-w-[545px] text-lg leading-relaxed text-muted-foreground">
              <Trans
                i18nKey={`${L}.hero.sub`}
                components={{ b: <strong className="font-semibold text-foreground" /> }}
              />
            </p>
            <div className="mb-6 mt-8 flex flex-wrap items-center gap-4">
              {renderCta('pilot', 'w-full sm:w-auto')}
              <span className="text-sm font-semibold text-muted-foreground">{lt('hero.note')}</span>
            </div>
            <ul className="flex flex-wrap gap-x-5 gap-y-2 text-sm font-semibold text-muted-foreground">
              {['point1', 'point2', 'point3'].map((key) => (
                <li key={key} className="flex items-center gap-2">
                  <CheckIcon className="h-[17px] w-[17px] text-pink-600" />
                  {lt(`hero.${key}`)}
                </li>
              ))}
            </ul>
          </div>

          <div className="relative mb-8 pt-5 lg:mb-0">
            <div className="absolute right-3 top-0 z-10 rotate-[4deg] rounded-2xl bg-gradient-to-br from-pink-600 to-party-purple px-4 py-3 text-center leading-tight text-white shadow-xl">
              <span className="block text-[0.66rem] font-bold uppercase tracking-[0.12em] opacity-95">
                {lt('hero.stickerSmall')}
              </span>
              <b className="block text-lg">{lt('hero.stickerBig')}</b>
            </div>
            <figure className="relative m-0 h-[380px] rotate-[1.6deg] overflow-hidden rounded-[26px] border-[6px] border-white shadow-[0_30px_70px_rgba(155,89,182,0.30)] lg:h-[520px]">
              <Image
                src="/images/creator-events/creator-events-photographers.webp"
                alt={lt('hero.imageAlt')}
                fill
                priority
                sizes="(min-width: 1024px) 560px, 100vw"
                className="object-cover"
              />
            </figure>
            <div
              aria-label={lt('hero.flowAria')}
              className="absolute -bottom-7 left-3 z-10 w-[272px] -rotate-2 rounded-[18px] border border-slate-200 bg-white px-5 py-4 text-slate-950 shadow-xl lg:-left-6 lg:bottom-8"
            >
              <span className="text-[0.7rem] font-extrabold uppercase tracking-[0.12em] text-pink-600">
                {lt('hero.flowLabel')}
              </span>
              <ol className="mt-3 grid gap-2.5 text-[0.94rem] font-bold">
                {[1, 2, 3].map((n) => (
                  <li key={n} className="flex items-center gap-3">
                    <span aria-hidden="true" className={cn('grid h-[26px] w-[26px] shrink-0 place-items-center rounded-full text-xs font-extrabold text-white', CTA_GRADIENT)}>
                      {n}
                    </span>
                    {lt(`steps.step${n}Title`)}
                  </li>
                ))}
              </ol>
            </div>
          </div>
        </div>
      </section>

      {/* Laufband */}
      <div aria-hidden="true" className="overflow-hidden py-4">
        <div className={cn('-rotate-[0.6deg] overflow-hidden rounded-xl py-3.5 text-white', CTA_GRADIENT)}>
          <div ref={marqueeRef} className="flex w-max text-[0.95rem] font-extrabold uppercase tracking-[0.06em]">
            {[0, 1].map((copy) =>
              MARQUEE_KEYS.map((key) => (
                <span key={`${copy}-${key}`} className="flex items-center whitespace-nowrap">
                  <span className="px-[18px]">{lt(`marquee.${key}`)}</span>
                  <span className="text-amber-200">✦</span>
                </span>
              ))
            )}
          </div>
        </div>
      </div>

      {/* 2 · Problem */}
      <section id="problem" className="mt-16 grid items-start gap-12 px-2 lg:grid-cols-2 lg:gap-16">
        <div>
          <span className={KICKER}>
            <span aria-hidden="true" className={KICKER_BAR} />
            {lt('pain.kicker')}
          </span>
          <h2 className={cn(SECTION_TITLE, 'mb-7 mt-3.5')}>
            {lt('pain.title1')}
            <br />
            {lt('pain.title2')}
          </h2>
          <ul>
            {[1, 2, 3].map((n) => (
              <li key={n} className="flex gap-5 border-t border-border py-6 last:border-b">
                <span className="pt-0.5 font-extrabold text-pink-600">{`0${n}`}</span>
                <div>
                  <h3 className="mb-1 text-lg font-bold leading-snug">{lt(`pain.item${n}Title`)}</h3>
                  <p className="text-muted-foreground">{lt(`pain.item${n}Desc`)}</p>
                </div>
              </li>
            ))}
          </ul>
        </div>
        <aside className="rounded-[26px] bg-slate-950 p-7 text-slate-50 md:p-10 lg:sticky lg:top-24">
          <span className="text-xs font-extrabold uppercase tracking-[0.12em] text-pink-300">
            {lt('pain.answerLabel')}
          </span>
          <h3 className="mb-3.5 mt-3 text-[1.75rem] font-extrabold leading-tight tracking-tight">
            {lt('pain.answerTitle')}{' '}
            <span className="bg-gradient-to-br from-[#ff8fb5] to-purple-400 bg-clip-text text-transparent">
              {lt('pain.answerTitleHighlight')}
            </span>
          </h3>
          <p className="mb-6 text-slate-400">{lt('pain.answerDesc')}</p>
          <ul className="grid gap-3 font-semibold">
            {[1, 2, 3, 4].map((n) => (
              <li key={n} className="flex items-start gap-3">
                <CheckIcon className="mt-1 text-pink-300" />
                {lt(`pain.answerPoint${n}`)}
              </li>
            ))}
          </ul>
          {renderCta('pilot', 'mt-8 focus-visible:ring-offset-slate-950')}
        </aside>
      </section>

      {/* 3 · Lösung in 3 Schritten */}
      <section id="ablauf" className="mt-20 rounded-3xl border border-border bg-muted/50 px-4 py-14 md:px-10 md:py-16">
        <div className="mb-12 max-w-[740px]">
          <span className={KICKER}>
            <span aria-hidden="true" className={KICKER_BAR} />
            {lt('steps.kicker')}
          </span>
          <h2 className={cn(SECTION_TITLE, 'mt-3.5')}>
            {lt('steps.title1')}
            <br />
            {lt('steps.title2')}
          </h2>
        </div>
        <div className="grid gap-6 md:grid-cols-3">
          {[1, 2, 3].map((n) => (
            <article key={n} className="relative rounded-2xl border border-border bg-background px-7 py-8">
              <span className="text-[3.4rem] font-extrabold leading-none text-transparent [-webkit-text-stroke:1.6px_#ec4899]">
                {`0${n}`}
              </span>
              <h3 className="mb-2.5 mt-5 text-[1.34rem] font-bold leading-tight">{lt(`steps.step${n}Title`)}</h3>
              <p className="text-muted-foreground">{lt(`steps.step${n}Desc`)}</p>
              {n < 3 && (
                <span
                  aria-hidden="true"
                  className={cn('absolute -right-[22px] top-11 z-10 hidden h-10 w-10 place-items-center rounded-full text-white md:grid', BRAND_GRADIENT)}
                >
                  <ArrowRight className="h-[18px] w-[18px]" strokeWidth={2.4} />
                </span>
              )}
            </article>
          ))}
        </div>

        <div className="mt-14">
          <h3 className="mb-5 text-[1.3rem] font-bold">{lt('steps.casesTitle')}</h3>
          <div className="grid gap-6 md:grid-cols-3">
            {CASES.map((item) => (
              <article key={item.key} className="overflow-hidden rounded-2xl border border-border bg-background">
                <div className="relative h-56 w-full">
                  <Image
                    src={item.src}
                    alt={lt(`steps.${item.key}ImageAlt`)}
                    fill
                    sizes="(min-width: 768px) 380px, 100vw"
                    className={cn('object-cover', item.objectPosition)}
                  />
                </div>
                <div className="px-6 pb-6 pt-5">
                  <span className="text-xs font-extrabold uppercase tracking-[0.12em] text-pink-600">
                    {lt(`steps.${item.key}Label`)}
                  </span>
                  <h4 className="mb-2 mt-2 text-lg font-bold leading-snug">{lt(`steps.${item.key}Title`)}</h4>
                  <p className="text-[0.96rem] text-muted-foreground">{lt(`steps.${item.key}Desc`)}</p>
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* Case Studies aus WordPress — rendert sich selbst weg, wenn nichts ankommt */}
      <CaseStudiesSection cases={cases} />

      {/* 4 · Report */}
      <section id="report" className="mt-20 grid items-center gap-12 px-2 lg:grid-cols-[0.9fr_1.1fr] lg:gap-16">
        <div>
          <span className={KICKER}>
            <span aria-hidden="true" className={KICKER_BAR} />
            {lt('report.kicker')}
          </span>
          <h2 className={cn(SECTION_TITLE, 'mb-4 mt-3.5')}>
            {lt('report.title')} <span className={GRADIENT_TEXT}>{lt('report.titleHighlight')}</span>
          </h2>
          <p className="mb-6 text-[1.08rem] text-muted-foreground">{lt('report.desc')}</p>
          <div
            role="group"
            aria-label={lt('report.toggleAria')}
            className="mb-6 inline-flex gap-1.5 rounded-full border border-border bg-muted p-1.5"
          >
            {(['pilot', 'growth'] as ReportKey[]).map((key) => {
              const active = report === key
              return (
                <button
                  key={key}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setReport(key)}
                  className={cn(
                    'min-h-11 rounded-full px-5 py-2.5 text-sm font-bold transition-colors motion-reduce:transition-none',
                    active ? cn(CTA_GRADIENT, 'text-white') : 'text-muted-foreground hover:text-foreground',
                    FOCUS_RING
                  )}
                >
                  {lt(key === 'pilot' ? 'report.togglePilot' : 'report.toggleGrowth')}
                </button>
              )
            })}
          </div>
          <ul className="grid gap-3.5">
            {[1, 2, 3].map((n) => (
              <li key={`${report}-${n}`} className="flex gap-3">
                <CheckIcon className="mt-1 text-pink-600" />
                <div>
                  <b className="block">{lt(`${reportPrefix}.point${n}Title`)}</b>
                  <span className="text-[0.96rem] text-muted-foreground">{lt(`${reportPrefix}.point${n}Desc`)}</span>
                </div>
              </li>
            ))}
          </ul>
          {renderCta('pilot', 'mt-8')}
        </div>

        <div
          aria-label={lt('report.dashAria')}
          role="group"
          className="rounded-[26px] border border-border bg-background p-5 shadow-[0_20px_50px_rgba(2,8,23,0.10)] md:p-8"
        >
          <div className="mb-5 flex items-start justify-between gap-4 border-b border-border pb-5">
            <div>
              <h3 className="text-lg font-bold">{lt('report.dashTitle')}</h3>
              <p className="mt-1 text-sm text-muted-foreground">{lt(`${reportPrefix}.sub`)}</p>
            </div>
            <span className="shrink-0 rounded-full bg-pink-100 px-3 py-1.5 text-[0.68rem] font-extrabold uppercase tracking-[0.1em] text-pink-700">
              {lt('report.exampleBadge')}
            </span>
          </div>
          <div className="mb-6 grid grid-cols-2 gap-3.5 md:grid-cols-4">
            {[1, 2, 3, 4].map((n) => (
              <div key={`${report}-${n}`} className="rounded-2xl border border-border bg-muted/60 px-3.5 py-4">
                <b className="block text-[1.45rem] font-extrabold tracking-tight">{lt(`${reportPrefix}.metric${n}Value`)}</b>
                <span className="text-xs font-semibold text-muted-foreground">{lt(`${reportPrefix}.metric${n}Label`)}</span>
              </div>
            ))}
          </div>
          <p className="mb-3.5 text-xs font-extrabold uppercase tracking-[0.12em] text-muted-foreground">
            {lt('report.barsTitle')}
          </p>
          <div className="mb-6 grid gap-4">
            {reportData.bars.map((bar, index) => (
              <div
                key={`${report}-${index}`}
                className="grid grid-cols-[82px_1fr_56px] items-center gap-3.5 text-sm font-semibold md:grid-cols-[96px_1fr_64px]"
              >
                <span>{lt(`${reportPrefix}.bar${index + 1}Name`)}</span>
                <div className="h-3.5 overflow-hidden rounded-full border border-border bg-muted">
                  <div
                    className={cn(
                      'h-full rounded-full transition-[width] duration-700 ease-[cubic-bezier(.2,.8,.2,1)] motion-reduce:transition-none',
                      BAR_TONE_CLASS[bar.tone]
                    )}
                    style={{ width: barsVisible ? `${bar.width}%` : '0%' }}
                  />
                </div>
                <span className="text-right">{lt(`${reportPrefix}.bar${index + 1}Value`)}</span>
              </div>
            ))}
          </div>
          <div className="rounded-2xl bg-slate-950 px-5 py-4 text-[0.96rem] text-slate-50">
            <b className="text-pink-300">{lt('report.insightLabel')}</b> {lt(`${reportPrefix}.insight`)}
          </div>
          <p className="mt-4 text-sm text-muted-foreground">{lt('report.foot')}</p>
        </div>
      </section>

      {/* 5 · Pakete */}
      <section id="pakete" className="mt-20 rounded-3xl bg-slate-950 px-4 py-14 text-slate-50 md:px-10 md:py-20">
        <div className="mx-auto mb-12 max-w-[740px] text-center">
          <span className={cn(KICKER, 'justify-center text-pink-300')}>
            <span aria-hidden="true" className={KICKER_BAR} />
            {lt('pricing.kicker')}
          </span>
          <h2 className={cn(SECTION_TITLE, 'my-3.5')}>
            {lt('pricing.title1')}
            <br />
            {lt('pricing.title2')}
          </h2>
          <p className="text-[1.08rem] text-slate-400">{lt('pricing.desc')}</p>
        </div>
        <div className="mx-auto grid max-w-[980px] items-stretch gap-7 md:grid-cols-2">
          {(['pilot', 'growth'] as const).map((plan) => {
            const featured = plan === 'pilot'
            return (
              <article
                key={plan}
                className={cn(
                  'relative flex flex-col rounded-[26px] px-7 py-9 md:px-9 md:py-10',
                  featured
                    ? 'bg-white text-slate-950 shadow-[0_30px_70px_rgba(0,0,0,0.45)]'
                    : 'border border-slate-800 bg-slate-900'
                )}
              >
                {featured && (
                  <span className={cn('absolute -top-[15px] left-8 rounded-full px-3.5 py-1.5 text-[0.7rem] font-extrabold uppercase tracking-[0.12em] text-white', CTA_GRADIENT)}>
                    {lt('pricing.recommended')}
                  </span>
                )}
                <span className={cn('text-xs font-extrabold uppercase tracking-[0.12em]', featured ? 'text-pink-600' : 'text-orange-300')}>
                  {lt(`pricing.${plan}Label`)}
                </span>
                <h3 className="mb-2 mt-3 text-[1.85rem] font-extrabold leading-tight tracking-tight">{lt(`pricing.${plan}Title`)}</h3>
                <p className={cn('mb-6', featured ? 'text-slate-600' : 'text-slate-400')}>{lt(`pricing.${plan}For`)}</p>
                <div
                  className={cn(
                    'mb-6 flex items-center gap-3.5 rounded-2xl border-[1.5px] border-dashed px-4 py-4',
                    featured ? 'border-pink-300 bg-pink-50' : 'border-pink-300/60 bg-pink-500/10'
                  )}
                >
                  <span aria-hidden="true" className={cn('grid h-11 w-11 shrink-0 place-items-center rounded-xl text-white', CTA_GRADIENT)}>
                    <Euro className="h-5 w-5" strokeWidth={2.2} />
                  </span>
                  <div>
                    <b className="block leading-tight">{lt('pricing.priceTitle')}</b>
                    <span className={cn('block text-sm leading-snug', featured ? 'text-slate-600' : 'text-slate-300')}>
                      {lt('pricing.priceSub')}
                    </span>
                  </div>
                </div>
                <ul className="mb-8 grid gap-3 border-t border-slate-400/35 pt-5 text-[0.98rem] font-semibold">
                  {PLAN_ITEMS[plan].map((n) => (
                    <li key={n} className="flex items-start gap-3">
                      <CheckIcon className={cn('mt-1', featured ? 'text-pink-600' : 'text-pink-300')} />
                      <span>
                        <Trans i18nKey={`${L}.pricing.${plan}Item${n}`} components={{ b: <strong /> }} />
                      </span>
                    </li>
                  ))}
                </ul>
                {renderCta(plan, cn('mt-auto w-full', featured ? 'focus-visible:ring-offset-white' : 'focus-visible:ring-offset-slate-900'))}
              </article>
            )
          })}
        </div>
        <p className="mx-auto mt-8 max-w-[760px] text-center text-[0.95rem] text-slate-400">{lt('pricing.note')}</p>
      </section>

      {/* 6 · FAQ */}
      <section id="faq" className="mt-20 px-2">
        <div className="mx-auto mb-12 max-w-[740px] text-center">
          <span className={cn(KICKER, 'justify-center')}>
            <span aria-hidden="true" className={KICKER_BAR} />
            {lt('faq.kicker')}
          </span>
          <h2 className={cn(SECTION_TITLE, 'mt-3.5')}>{lt('faq.title')}</h2>
        </div>
        <div className="mx-auto max-w-[820px]">
          {FAQ_KEYS.map((n) => (
            <details key={n} className="group border-t border-border last:border-b">
              <summary
                className={cn(
                  'flex min-h-11 cursor-pointer list-none items-center justify-between gap-5 rounded-md px-1 py-6 text-[1.08rem] font-bold [&::-webkit-details-marker]:hidden',
                  FOCUS_RING
                )}
              >
                {lt(`faq.q${n}`)}
                <span
                  aria-hidden="true"
                  className="grid h-[34px] w-[34px] shrink-0 place-items-center rounded-full border-[1.5px] border-border transition-transform duration-200 group-open:rotate-45 group-open:border-transparent group-open:bg-gradient-to-br group-open:from-pink-600 group-open:to-party-purple group-open:text-white motion-reduce:transition-none"
                >
                  <Plus className="h-4 w-4" strokeWidth={2.4} />
                </span>
              </summary>
              <p className="max-w-[700px] px-1 pb-6 pr-11 text-muted-foreground">{lt(`faq.a${n}`)}</p>
            </details>
          ))}
        </div>
      </section>

      {/* 7 · Anfrage */}
      <section
        id="anfrage"
        className={cn('mt-20 scroll-mt-20 overflow-hidden rounded-3xl px-4 py-14 text-white md:px-10 md:py-20', CTA_GRADIENT)}
      >
        <div className="grid items-start gap-12 lg:grid-cols-[0.92fr_1.08fr] lg:gap-16">
          <div>
            <span className="inline-flex items-center gap-2.5 text-xs font-bold uppercase tracking-[0.12em] text-white">
              <span aria-hidden="true" className="h-[3px] w-[26px] rounded-full bg-amber-200" />
              {lt('inquiry.kicker')}
            </span>
            <h2 className="mb-5 mt-3.5 text-[2.1rem] font-extrabold leading-[1.08] tracking-tight md:text-[2.8rem] lg:text-[3.3rem]">
              {lt('inquiry.title')} <span className="text-amber-200">{lt('inquiry.titleHighlight')}</span>
            </h2>
            <p className="mb-7 max-w-[460px] text-[1.08rem] text-pink-50">{lt('inquiry.desc')}</p>
            <ol className="grid gap-4 font-semibold">
              {[1, 2, 3].map((n) => (
                <li key={n} className="flex items-start gap-3.5">
                  <span aria-hidden="true" className="grid h-[26px] w-[26px] shrink-0 place-items-center rounded-full bg-white text-xs font-extrabold text-pink-600">
                    {n}
                  </span>
                  <span>{lt(`inquiry.step${n}`)}</span>
                </li>
              ))}
            </ol>
            <p className="mt-8 text-pink-50">
              {lt('inquiry.browsePrefix')}{' '}
              <Link
                href={localePath('/')}
                className="inline-flex min-h-11 items-center font-bold text-white underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
              >
                {lt('inquiry.browseLink')}
              </Link>
            </p>
          </div>

          <div className="rounded-[26px] bg-white p-6 text-slate-950 shadow-[0_34px_80px_rgba(90,10,40,0.35)] md:p-9">
            {submitted ? (
              <div className="py-10 text-center">
                <div className={cn('mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-full', CTA_GRADIENT)}>
                  <Check className="h-8 w-8 text-white" />
                </div>
                <h3 className="mb-2 text-xl font-bold">
                  {t('influencerEvents.successTitle', { defaultValue: 'Anfrage gesendet!' })}
                </h3>
                <p className="text-sm text-slate-600">
                  {t('influencerEvents.successDesc', {
                    defaultValue:
                      'Danke für deine Anfrage! Wir haben sie erhalten und melden uns bei dir. Bei Fragen erreichst du uns unter office@shareyourparty.de.',
                  })}
                </p>
              </div>
            ) : (
              <>
                <h3 className="mb-1.5 text-[1.35rem] font-bold">{lt('form.title')}</h3>
                <p className="mb-5 text-[0.95rem] text-slate-600">{lt('form.desc')}</p>
                <div role="group" aria-label={lt('form.requesterAria')} className="mb-5 grid grid-cols-2 gap-1.5 rounded-full bg-slate-100 p-1.5">
                  {(['brand', 'agency'] as RequesterType[]).map((type) => {
                    const active = form.requesterType === type
                    return (
                      <button
                        key={type}
                        type="button"
                        aria-pressed={active}
                        onClick={() => updateField('requesterType', type)}
                        className={cn(
                          'min-h-[46px] rounded-full px-3 text-sm font-bold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-white',
                          active ? cn(CTA_GRADIENT, 'text-white') : 'text-slate-600 hover:text-slate-950'
                        )}
                      >
                        {lt(type === 'brand' ? 'form.requesterBrand' : 'form.requesterAgency')}
                      </button>
                    )
                  })}
                </div>

                <form onSubmit={handleSubmit} className="influencer-event">
                  <div className="grid gap-4 md:grid-cols-2">
                    <div className="grid gap-2 md:col-span-2">
                      <Label htmlFor="ie-name" className="font-bold">{lt('form.nameLabel')} *</Label>
                      <Input
                        id="ie-name"
                        autoComplete="name"
                        value={form.name}
                        onChange={(e) => updateField('name', e.target.value)}
                        className={inputClass}
                        required
                      />
                    </div>
                    <div className="grid gap-2">
                      <Label htmlFor="ie-company" className="font-bold">{lt('form.companyLabel')} *</Label>
                      <Input
                        id="ie-company"
                        autoComplete="organization"
                        placeholder={lt('form.companyPlaceholder')}
                        value={form.company}
                        onChange={(e) => updateField('company', e.target.value)}
                        className={inputClass}
                        required
                      />
                    </div>
                    <div className="grid gap-2">
                      <Label htmlFor="ie-website" className="font-bold">{lt('form.websiteLabel')} *</Label>
                      <Input
                        id="ie-website"
                        type="text"
                        inputMode="url"
                        autoComplete="url"
                        placeholder={lt('form.websitePlaceholder')}
                        value={form.website}
                        onChange={(e) => updateField('website', e.target.value)}
                        className={inputClass}
                        required
                      />
                    </div>
                    <div className="grid gap-2">
                      <Label htmlFor="ie-email" className="font-bold">{lt('form.emailLabel')} *</Label>
                      <Input
                        id="ie-email"
                        type="email"
                        autoComplete="email"
                        placeholder={lt('form.emailPlaceholder')}
                        value={form.email}
                        onChange={(e) => updateField('email', e.target.value)}
                        className={inputClass}
                        required
                      />
                    </div>
                    <div className="grid gap-2">
                      <Label htmlFor="ie-interest" className="font-bold">{lt('form.interestLabel')}</Label>
                      <Select value={form.interest} onValueChange={(value) => updateField('interest', value as PackageKey)}>
                        <SelectTrigger id="ie-interest" className={cn(inputClass, 'focus:ring-ring')}>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {PACKAGE_OPTIONS.map((option) => (
                            <SelectItem key={option.value} value={option.value}>
                              {lt(`form.${option.key}`)}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="grid gap-2 md:col-span-2">
                      <Label htmlFor="ie-event-type" className="font-bold">{lt('form.eventTypeLabel')}</Label>
                      <Select value={form.eventType} onValueChange={(value) => updateField('eventType', value as EventTypeKey)}>
                        <SelectTrigger id="ie-event-type" className={cn(inputClass, 'focus:ring-ring')}>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {EVENT_TYPE_OPTIONS.map((option) => (
                            <SelectItem key={option.value} value={option.value}>
                              {lt(`form.${option.key}`)}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="grid gap-2 md:col-span-2">
                      <Label htmlFor="ie-sentence" className="font-bold">{lt('form.sentenceLabel')}</Label>
                      <textarea
                        id="ie-sentence"
                        value={form.eventSentence}
                        onChange={(e) => updateField('eventSentence', e.target.value)}
                        placeholder={lt('form.sentencePlaceholder')}
                        rows={3}
                        className="min-h-[84px] w-full resize-y rounded-xl border border-slate-200 bg-white px-3 py-2 text-base text-slate-950 placeholder:text-slate-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                      />
                    </div>
                  </div>

                  <Button
                    type="submit"
                    disabled={isLoading}
                    className={cn('mt-5 min-h-[54px] w-full rounded-xl text-base font-extrabold text-white hover:opacity-90', CTA_GRADIENT)}
                  >
                    {isLoading
                      ? t('common.loading', { defaultValue: 'Wird gesendet...' })
                      : `${t('influencerEvents.submit', { defaultValue: 'Anfrage senden' })} →`}
                  </Button>
                </form>
              </>
            )}
          </div>
        </div>
      </section>
    </div>
  )
}

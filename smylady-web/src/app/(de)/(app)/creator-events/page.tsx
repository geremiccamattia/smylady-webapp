import type { Metadata } from 'next'
import { localeAlternates } from '@/lib/seo'
import CreatorEventsPage from '@/views/CreatorEventsPage'
import { fetchCaseStudiesSafe } from '@/services/cases'

export async function generateMetadata(): Promise<Metadata> {
  const url = 'https://shareyourparty.de/creator-events'
  return {
    title: 'Share Your Party — Creator für dein Event. Report inklusive.',
    description: 'Dein Event ist gut. Aber keiner sieht es. Share Your Party bringt Creator auf dein Event — Content, Gäste und danach ein Performance-Report. Für Marken und Agenturen in Wien.',
    alternates: localeAlternates('/creator-events', 'de'),
    openGraph: {
      title: 'Share Your Party — Creator für dein Event. Report inklusive.',
      description: 'Dein Event ist gut. Aber keiner sieht es. Share Your Party bringt Creator auf dein Event — Content, Gäste und danach ein Performance-Report. Für Marken und Agenturen in Wien.',
      url,
      type: 'website',
    },
  }
}

const jsonLd = {
  '@context': 'https://schema.org',
  '@type': 'Service',
  name: 'Creator-Marketing für Unternehmen',
  description:
    'Wir verbinden deine Marke mit Creators, die deine Zielgruppe wirklich erreichen — von Experience Marketing bis Social Media Content.',
  provider: {
    '@type': 'Organization',
    name: 'Share Your Party',
    url: 'https://shareyourparty.de',
    areaServed: {
      '@type': 'City',
      name: 'Wien',
    },
  },
  areaServed: {
    '@type': 'City',
    name: 'Wien',
  },
  hasOfferCatalog: {
    '@type': 'OfferCatalog',
    name: 'Creator Marketing Services',
    itemListElement: [
      {
        '@type': 'Offer',
        itemOffered: {
          '@type': 'Service',
          name: 'Experience Marketing',
        },
      },
      {
        '@type': 'Offer',
        itemOffered: {
          '@type': 'Service',
          name: 'Social Media Content',
        },
      },
      {
        '@type': 'Offer',
        itemOffered: {
          '@type': 'Service',
          name: 'Creator Events',
        },
      },
      {
        '@type': 'Offer',
        itemOffered: {
          '@type': 'Service',
          name: 'Produkt- & Location-Reviews',
        },
      },
    ],
  },
}

export default async function CreatorEventsRoute() {
  // Server-seitig geholt und als Prop durchgereicht: CreatorEventsPage ist
  // 'use client' (Kontaktformular) und darf nicht selbst am CMS hängen.
  // fetchCaseStudiesSafe schluckt Fehler und liefert dann ein leeres Array —
  // der Abschnitt entfällt, die Seite bleibt bestehen.
  const cases = await fetchCaseStudiesSafe('de')

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
      <CreatorEventsPage cases={cases} />
    </>
  )
}

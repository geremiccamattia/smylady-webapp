/**
 * Unternehmer-Bestätigung bei der Markenregistrierung (POST /brands/me,
 * Feld businessConfirmation.text).
 *
 * Muss exakt mit dem Backend übereinstimmen; vorläufig, vor Live mit dem
 * Anwalt abstimmen. Backend: src/modules/brand/brand-registration-confirmation.ts.
 * Bewusst nicht in den Locale-Dateien: Das Backend nimmt nur genau diese
 * Wortlaute an (sonst 400 BRAND_BUSINESS_CONFIRMATION_UNKNOWN_TEXT).
 */
export const BRAND_BUSINESS_CONFIRMATION_TEXTS = {
  de: 'Ich registriere diese Marke im Rahmen meiner unternehmerischen Tätigkeit.',
  en: 'I am registering this brand in the course of my business activity.',
} as const

/** Der Wortlaut in der Sprache der Seite. */
export function brandBusinessConfirmationText(language: string | undefined): string {
  return language === 'en' ? BRAND_BUSINESS_CONFIRMATION_TEXTS.en : BRAND_BUSINESS_CONFIRMATION_TEXTS.de
}

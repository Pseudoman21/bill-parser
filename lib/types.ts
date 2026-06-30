export interface BillField {
  key: string
  label: string
  value: string | null
  hint?: string
}

export interface ParsedBill {
  billerName: string
  fields: BillField[]
  rawText: string
}

export interface Biller {
  id: string
  name: string
  shortName: string
  color: string
  /** Tesseract path: parse raw OCR text */
  parse: (text: string) => BillField[]
  /** Gemini path: structured prompt to send with the image(s) */
  geminiPrompt: string
  /** Gemini path: map the JSON response to BillField[] */
  fromGemini: (json: Record<string, string | null>) => BillField[]
}

import type { BillField, Biller } from '../types'

// ── Field metadata (defines display order and labels) ───────────────────────
const FIELD_META: Array<{ key: string; label: string; hint?: string; static?: string }> = [
  {
    key: 'soaType',
    label: 'SOA Type',
    static: 'ALECO SOA',
    hint: 'Select "ALECO SOA" in GCash',
  },
  {
    key: 'accountNumber',
    label: 'Account Number',
    hint: 'The 10000... barcode number at the bottom of the bill (9–20 digits)',
  },
  {
    key: 'accountName',
    label: 'Account Name',
    hint: 'Consumer name as printed on the bill',
  },
  {
    key: 'invoiceNumber',
    label: 'Invoice Number (MMYYYY)',
    hint: 'Bill Month + Year combined, e.g. 052026',
  },
  {
    key: 'billYear',
    label: 'Bill Year (YYYY)',
    hint: 'e.g. 2026',
  },
  {
    key: 'billMonth',
    label: 'Bill Month (MM)',
    hint: 'e.g. 05 for May',
  },
  {
    key: 'deliveryDate',
    label: 'Delivery Date (Date Printed)',
    hint: 'The "Printed:" date on the bill — format: yyyy-MM-dd',
  },
  {
    key: 'billAmount',
    label: 'Bill Amount (before due date)',
    hint: 'Amount payable on or before the due date',
  },
  {
    key: 'dueDate',
    label: 'Due Date',
  },
  {
    key: 'amountAfterDue',
    label: 'Amount (after due date)',
  },
]

// ── Gemini prompt ────────────────────────────────────────────────────────────
const GEMINI_PROMPT = `You are reading an ALECO (Albay Electric Cooperative) utility bill from the Philippines. The bill may span multiple image pages.

Extract the following fields exactly as needed for GCash bill payment. Return ONLY a valid JSON object — no markdown, no explanation, nothing else.

{
  "accountNumber": "The barcode/reference number printed at the bottom of the bill. It starts with 10000 and is 14–15 digits long. This is used as the Account Number in GCash.",
  "accountName": "The full name of the consumer/customer as printed on the bill.",
  "billMonth": "Two-digit month (MM) of the billing period. Example: '05' for May.",
  "billYear": "Four-digit year (YYYY) of the billing period. Example: '2026'.",
  "invoiceNumber": "Bill month and year combined as MMYYYY. Example: '052026' for May 2026.",
  "deliveryDate": "The date the bill was PRINTED, formatted as yyyy-MM-dd. Look for a line that says 'Printed:' on the bill. Example: '2026-05-29'.",
  "billAmount": "The total amount payable BEFORE or ON the due date. Look for 'TOTAL PAYABLE' (first occurrence) or 'CPB Amount Due' plus Buffer Fund. Return digits and decimal point only, no currency symbols. Example: '1356.48'.",
  "amountAfterDue": "The total amount payable AFTER the due date. Digits and decimal only. Example: '1386.64'.",
  "dueDate": "The payment due date exactly as printed, e.g. 'JUNE 07, 2026'."
}

Important rules:
- accountNumber must be the long barcode number (10000...), NOT the consumer number if they differ
- billMonth and billYear come from the BILLING PERIOD, not the printed date
- invoiceNumber is always billMonth + billYear with no separator
- deliveryDate is the PRINTED date (not the due date), formatted as yyyy-MM-dd
- billAmount is the amount if paid on time (before due date), including buffer fund if applicable
- If a field is not found, use null`

// ── fromGemini mapper ────────────────────────────────────────────────────────
function fromGemini(json: Record<string, string | null>): BillField[] {
  return FIELD_META.map(({ key, label, hint, static: staticVal }) => {
    let value: string | null = staticVal ?? json[key] ?? null

    // Reformat "LAST, FIRST" → "First Last" (title case)
    if (key === 'accountName' && value) {
      const parts = value.split(',').map(s => s.trim())
      const reordered = parts.length === 2 ? `${parts[1]} ${parts[0]}` : value
      value = reordered.toLowerCase().replace(/\b\w/g, c => c.toUpperCase())
    }

    // Format bill amount with peso sign
    if ((key === 'billAmount' || key === 'amountAfterDue') && value) {
      value = `₱ ${value.replace(/^[₱PHP\s]+/i, '')}`
    }

    return { key, label, hint, value }
  })
}

// ── Tesseract fallback (regex-based) ────────────────────────────────────────
function extract(text: string, patterns: RegExp[]): string | null {
  for (const p of patterns) {
    const m = text.match(p)
    if (m?.[1]) return m[1].trim()
  }
  return null
}

function extractAll(text: string, pattern: RegExp): string[] {
  const results: string[] = []
  const re = new RegExp(pattern.source, pattern.flags.includes('g') ? pattern.flags : pattern.flags + 'g')
  let m: RegExpExecArray | null
  while ((m = re.exec(text)) !== null) {
    if (m[1]) results.push(m[1].trim())
  }
  return results
}

function parseFallback(rawText: string): BillField[] {
  const text = rawText.replace(/[ \t]+/g, ' ')

  const accountNumber = extract(text, [
    /\b(1000[0-9]{10,})\b/,
    /consumer\s*no[.:\s#]*([0-9]{5,})/i,
    /account\s*no[.:\s#]*([0-9]{5,})/i,
  ])

  const accountName = extract(text, [
    /consumer\s*name[.:\s]+([A-Z][^\n,]{3,})/i,
    /customer\s*name[.:\s]+([A-Z][^\n,]{3,})/i,
  ])

  const totalPayable = extractAll(text, /total\s+payable\s*[:\s]+(?:php|₱)?\s*([\d,]+\.?\d{0,2})/i)
  const billAmount = totalPayable[0] ?? extract(text, [
    /cpb\s+amount\s*due\s*[:\s]+(?:php|₱)?\s*([\d,]+\.?\d{0,2})/i,
    /current\s+bill\s*[:\s]+(?:php|₱)?\s*([\d,]+\.?\d{0,2})/i,
  ])
  const amountAfterDue = totalPayable[1] ?? extract(text, [
    /total\s+amt\.?\s*after\s+due\s*[:\s]+(?:php|₱)?\s*([\d,]+\.?\d{0,2})/i,
  ])

  const dueDate = extract(text, [
    /due\s+date\s*[:\s]+([A-Z][A-Z]+ \d{1,2},?\s+\d{4})/i,
    /due\s+date\s*[:\s]+([A-Z][a-z]+ \d{1,2},?\s+\d{4})/i,
  ])

  const printedRaw = extract(text, [/printed[.:\s]+(\d{2}\/\d{2}\/\d{4})/i])
  let deliveryDate: string | null = null
  if (printedRaw) {
    const [m, d, y] = printedRaw.split('/')
    deliveryDate = `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`
  }

  // Derive bill month/year from due date or billing period
  const billPeriodRaw = extract(text, [
    /billing\s+(?:period|month)[.:\s]+([A-Z][a-z]+ \d{4})/i,
    /for\s+the\s+month\s+of[.:\s]+([A-Z][a-z]+ \d{4})/i,
  ])
  let billMonth: string | null = null
  let billYear: string | null = null
  let invoiceNumber: string | null = null
  if (billPeriodRaw) {
    const d = new Date(billPeriodRaw)
    if (!isNaN(d.getTime())) {
      billMonth = String(d.getMonth() + 1).padStart(2, '0')
      billYear = String(d.getFullYear())
      invoiceNumber = billMonth + billYear
    }
  }

  const json: Record<string, string | null> = {
    accountNumber,
    accountName,
    billMonth,
    billYear,
    invoiceNumber,
    deliveryDate,
    billAmount,
    amountAfterDue,
    dueDate,
  }

  return fromGemini(json)
}

// ── Biller export ────────────────────────────────────────────────────────────
export const alecoBiller: Biller = {
  id: 'aleco',
  name: 'ALECO – Albay Electric Cooperative',
  shortName: 'ALECO',
  color: '#16a34a',
  parse: parseFallback,
  geminiPrompt: GEMINI_PROMPT,
  fromGemini,
}

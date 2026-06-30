import type { BillField, Biller } from '../types'

const LABEL_MAP: Record<string, string> = {
  accountNumber:  'Account Number',
  accountName:    'Account Name',
  billerName:     'Biller',
  billAmount:     'Amount Due',
  amountAfterDue: 'Amount After Due Date',
  dueDate:        'Due Date',
  billingPeriod:  'Billing Period',
  invoiceNumber:  'Invoice / Reference Number',
  deliveryDate:   'Date Printed',
  address:        'Address',
}

const PROMPT = `You are reading a bill, invoice, or payment document from any provider.

Extract all relevant payment and account information. Return ONLY a valid JSON object — no markdown, no explanation, nothing else.

Use exactly these field names where applicable:
{
  "accountNumber": "Account, reference, or customer number",
  "accountName": "Customer or account holder full name. If printed as 'LAST, FIRST' reformat to 'First Last'.",
  "billerName": "Name of the company or utility issuing this bill",
  "billAmount": "Amount due on or before the due date. Digits and decimal point only, no currency symbols.",
  "amountAfterDue": "Amount due after the due date, if shown. Digits and decimal point only.",
  "dueDate": "Payment due date exactly as printed",
  "billingPeriod": "The billing period or month this bill covers",
  "invoiceNumber": "Invoice, bill, or reference number",
  "deliveryDate": "Date the bill was printed or issued, formatted as yyyy-MM-dd",
  "address": "Customer address if shown"
}

Only include fields actually present in the document. Omit fields not found.`

function fromGemini(json: Record<string, string | null>): BillField[] {
  return Object.entries(json)
    .filter(([, v]) => v !== null && v !== '')
    .map(([key, value]) => {
      let v = value as string
      if ((key === 'billAmount' || key === 'amountAfterDue') && v) {
        v = `₱ ${v.replace(/^[₱PHP\s]+/i, '')}`
      }
      const label = LABEL_MAP[key] ?? key.replace(/([A-Z])/g, ' $1').replace(/^./, s => s.toUpperCase()).trim()
      return { key, label, value: v }
    })
}

export const freeformBiller: Biller = {
  id: 'freeform',
  name: 'Free Form Bill',
  shortName: 'Free Form',
  color: '#2563eb',
  parse: () => [],
  geminiPrompt: PROMPT,
  fromGemini,
}

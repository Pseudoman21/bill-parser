'use client'

import { useState } from 'react'
import type { BillField } from '@/lib/types'

export default function CopyField({ field }: { field: BillField }) {
  const [copied, setCopied] = useState(false)

  if (!field.value) return null

  const copy = () => {
    navigator.clipboard.writeText(field.value!).then(() => {
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    })
  }

  return (
    <div className="field-card group" onClick={copy}>
      <div className="min-w-0 flex-1">
        <p className="text-xs font-medium text-gray-400 mb-0.5">{field.label}</p>
        <p className="text-sm font-semibold text-gray-900 break-all">{field.value}</p>
        {field.hint && <p className="text-xs text-gray-400 mt-0.5">{field.hint}</p>}
      </div>
      <button
        onClick={(e) => {
          e.stopPropagation()
          copy()
        }}
        className={`copy-btn flex-shrink-0 ${copied ? 'copied' : ''}`}
        aria-label={`Copy ${field.label}`}
      >
        {copied ? (
          <>
            <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M5 13l4 4L19 7" />
            </svg>
            Copied
          </>
        ) : (
          <>
            <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z" />
            </svg>
            Copy
          </>
        )}
      </button>
    </div>
  )
}

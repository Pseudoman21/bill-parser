'use client'

import { useState, useRef, useCallback, useEffect } from 'react'
import type { ParsedBill, Biller } from '@/lib/types'
import { billers } from '@/lib/billers'
import { scanWithOpenRouter } from '@/lib/openrouter'
import CopyField from './CopyField'

type Step = 'idle' | 'collecting' | 'processing' | 'done' | 'error'

const LS_KEY = 'bill_parser_openrouter_key'

export default function BillScanner() {
  const [selectedBiller, setSelectedBiller] = useState<Biller>(billers[0])
  const [step, setStep] = useState<Step>('idle')
  const [files, setFiles] = useState<File[]>([])
  const [previews, setPreviews] = useState<string[]>([])
  const [result, setResult] = useState<ParsedBill | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [allCopied, setAllCopied] = useState(false)

  // API key — env var wins, else localStorage
  // process.env is inlined at build time so it's safe in SSR
  const envKey = process.env.NEXT_PUBLIC_OPEN_ROUTER_API_KEY ?? ''
  const [lsKey, setLsKey] = useState('')  // populated client-side in useEffect
  const [showKeyPanel, setShowKeyPanel] = useState(false)
  const [keyInput, setKeyInput] = useState('')
  const [keySaved, setKeySaved] = useState(false)

  useEffect(() => {
    const stored = localStorage.getItem(LS_KEY) ?? ''
    setLsKey(stored)
    setKeyInput(stored)
  }, [])

  const apiKey = envKey || lsKey

  const saveKey = () => {
    const k = keyInput.trim()
    localStorage.setItem(LS_KEY, k)
    setLsKey(k)
    setKeySaved(true)
    setTimeout(() => { setKeySaved(false); setShowKeyPanel(false) }, 1200)
  }

  const clearKey = () => {
    localStorage.removeItem(LS_KEY)
    setLsKey('')
    setKeyInput('')
  }

  const reset = () => {
    setStep('idle')
    setFiles([])
    setPreviews(prev => { prev.forEach(URL.revokeObjectURL); return [] })
    setResult(null)
    setError(null)
    setAllCopied(false)
  }

  const addFiles = useCallback((incoming: File[]) => {
    const imgs = incoming.filter(f => f.type.startsWith('image/'))
    if (!imgs.length) return
    setFiles(prev => [...prev, ...imgs])
    setPreviews(prev => [...prev, ...imgs.map(f => URL.createObjectURL(f))])
    setStep('collecting')
  }, [])

  const removeFile = (i: number) => {
    URL.revokeObjectURL(previews[i])
    const nextFiles = files.filter((_, idx) => idx !== i)
    setFiles(nextFiles)
    setPreviews(prev => prev.filter((_, idx) => idx !== i))
    if (nextFiles.length === 0) setStep('idle')
  }

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    addFiles(Array.from(e.target.files ?? []))
    e.target.value = ''
  }

  const scanAll = useCallback(async () => {
    if (!files.length || !apiKey) return
    setStep('processing')
    try {
      const fields = await scanWithOpenRouter(files, selectedBiller, apiKey)
      setResult({ billerName: selectedBiller.name, fields, rawText: '' })
      setStep('done')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Scan failed. Please try again.')
      setStep('error')
    }
  }, [files, selectedBiller, apiKey])

  const copyPaymentDetails = () => {
    if (!result) return
    // Copy the GCash-relevant fields in fill order
    const gcashKeys = ['soaType', 'accountNumber', 'accountName', 'invoiceNumber', 'billYear', 'billMonth', 'deliveryDate', 'billAmount']
    const text = result.fields
      .filter(f => gcashKeys.includes(f.key) && f.value)
      .map(f => `${f.label}: ${f.value}`)
      .join('\n')
    navigator.clipboard.writeText(text).then(() => {
      setAllCopied(true)
      setTimeout(() => setAllCopied(false), 2000)
    })
  }

  const fileRef    = useRef<HTMLInputElement>(null)
  const cameraRef  = useRef<HTMLInputElement>(null)
  const addFileRef = useRef<HTMLInputElement>(null)
  const addCamRef  = useRef<HTMLInputElement>(null)

  const visibleFields = result?.fields.filter(f => f.value) ?? []
  const missingFields = result?.fields.filter(f => !f.value) ?? []

  return (
    <div className="min-h-screen bg-gray-50 pb-20">

      {/* Header */}
      <header className="bg-white border-b border-gray-200 sticky top-0 z-10">
        <div className="max-w-lg mx-auto px-4 py-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <span className="text-2xl">🧾</span>
            <h1 className="text-lg font-bold text-gray-900">Bill Parser</h1>
          </div>
          <div className="flex items-center gap-2">
            <select
              value={selectedBiller.id}
              onChange={e => { const b = billers.find(b => b.id === e.target.value); if (b) setSelectedBiller(b); if (step === 'done') reset() }}
              className="text-sm font-medium border border-gray-200 rounded-lg px-3 py-2 bg-white text-gray-700 focus:outline-none focus:ring-2 focus:ring-purple-500"
            >
              {billers.map(b => <option key={b.id} value={b.id}>{b.shortName}</option>)}
            </select>
            <button
              onClick={() => setShowKeyPanel(true)}
              className="w-9 h-9 flex items-center justify-center rounded-lg border border-gray-200 bg-white hover:bg-gray-50 relative"
              title="API key settings"
            >
              <svg className="w-4 h-4 text-gray-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                  d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
              </svg>
              {apiKey && <span className="absolute -top-1 -right-1 w-2.5 h-2.5 bg-green-500 rounded-full border border-white" />}
            </button>
          </div>
        </div>
        <div className="max-w-lg mx-auto px-4 pb-2">
          <span className={`inline-flex items-center gap-1.5 text-xs font-medium px-2 py-1 rounded-full
            ${apiKey ? 'bg-purple-100 text-purple-700' : 'bg-amber-100 text-amber-700'}`}>
            <span className="w-1.5 h-1.5 rounded-full bg-current" />
            {apiKey ? 'Nemotron Omni 30B (OpenRouter)' : 'No API key — tap ⚙ to add'}
          </span>
        </div>
      </header>

      <main className="max-w-lg mx-auto px-4 pt-5 space-y-5">

        {/* Biller badge */}
        <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full text-sm font-medium text-white"
          style={{ backgroundColor: selectedBiller.color }}>
          <span className="w-2 h-2 rounded-full bg-white/70" />
          {selectedBiller.name}
        </div>

        {/* No key warning */}
        {!apiKey && (
          <button onClick={() => setShowKeyPanel(true)}
            className="w-full flex items-center gap-3 p-4 bg-amber-50 border border-amber-200 rounded-xl text-left hover:bg-amber-100 transition-colors">
            <span className="text-2xl flex-shrink-0">🔑</span>
            <div>
              <p className="text-sm font-semibold text-amber-800">OpenRouter API key required</p>
              <p className="text-xs text-amber-600">Tap to enter your key from openrouter.ai</p>
            </div>
            <svg className="w-4 h-4 text-amber-400 ml-auto flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
            </svg>
          </button>
        )}

        {/* IDLE */}
        {step === 'idle' && (
          <div className="border-2 border-dashed border-gray-300 rounded-2xl bg-white hover:border-purple-400 hover:bg-purple-50 transition-colors"
            onDrop={e => { e.preventDefault(); addFiles(Array.from(e.dataTransfer.files)) }}
            onDragOver={e => e.preventDefault()}>
            <div className="p-10 text-center space-y-3">
              <div className="text-5xl">📷</div>
              <p className="font-semibold text-gray-700">Upload or drop bill photos</p>
              <p className="text-sm text-gray-400">Multiple photos OK — one page per photo</p>
              <div className="flex gap-3 justify-center pt-2">
                <button onClick={() => cameraRef.current?.click()}
                  className="px-4 py-2 bg-purple-600 text-white text-sm font-medium rounded-xl hover:bg-purple-700 transition-colors">
                  Take Photo
                </button>
                <button onClick={() => fileRef.current?.click()}
                  className="px-4 py-2 bg-white text-gray-700 text-sm font-medium rounded-xl border border-gray-200 hover:bg-gray-50 transition-colors">
                  Choose File
                </button>
              </div>
            </div>
          </div>
        )}

        {/* COLLECTING */}
        {step === 'collecting' && (
          <div className="space-y-4">
            <p className="text-sm font-medium text-gray-600">
              {files.length} photo{files.length !== 1 ? 's' : ''} ready
              <span className="text-gray-400 font-normal"> — add more if bill spans multiple pages</span>
            </p>
            <div className="grid grid-cols-3 gap-2">
              {previews.map((src, i) => (
                <div key={i} className="relative rounded-xl overflow-hidden border border-gray-200 aspect-[3/4] bg-gray-100">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={src} alt={`Page ${i + 1}`} className="w-full h-full object-cover" />
                  <div className="absolute top-1 left-1 bg-black/50 text-white text-xs font-bold px-1.5 py-0.5 rounded">{i + 1}</div>
                  <button onClick={() => removeFile(i)}
                    className="absolute top-1 right-1 bg-red-500 text-white text-xs w-5 h-5 rounded-full flex items-center justify-center">✕</button>
                </div>
              ))}
              <div className="rounded-xl border-2 border-dashed border-gray-300 aspect-[3/4] flex flex-col items-center justify-center gap-2 hover:border-purple-400 hover:bg-purple-50 transition-colors">
                <button onClick={() => addCamRef.current?.click()} className="text-xs text-purple-600 font-medium">📷 Camera</button>
                <button onClick={() => addFileRef.current?.click()} className="text-xs text-gray-500">+ File</button>
              </div>
            </div>
            <button onClick={scanAll} disabled={!apiKey}
              className={`w-full py-3.5 font-semibold text-sm rounded-xl transition-colors
                ${apiKey ? 'bg-purple-600 text-white hover:bg-purple-700 active:bg-purple-800' : 'bg-gray-100 text-gray-400 cursor-not-allowed'}`}>
              ✨ Scan {files.length} Photo{files.length !== 1 ? 's' : ''} with AI
            </button>
            <button onClick={reset} className="w-full py-2 text-sm text-gray-500 hover:text-gray-700">Start over</button>
          </div>
        )}

        {/* Hidden inputs */}
        <input ref={fileRef}    type="file" accept="image/*" multiple className="hidden" onChange={handleFileChange} />
        <input ref={cameraRef}  type="file" accept="image/*" capture="environment" className="hidden" onChange={handleFileChange} />
        <input ref={addFileRef} type="file" accept="image/*" multiple className="hidden" onChange={handleFileChange} />
        <input ref={addCamRef}  type="file" accept="image/*" capture="environment" className="hidden" onChange={handleFileChange} />

        {/* ERROR */}
        {step === 'error' && error && (
          <div className="bg-red-50 border border-red-200 rounded-xl p-4 flex items-start gap-3">
            <span className="text-red-500 text-lg mt-0.5">⚠️</span>
            <div>
              <p className="text-sm font-medium text-red-800">{error}</p>
              <button onClick={() => setStep('collecting')} className="text-sm text-red-600 underline mt-1">Try again</button>
            </div>
          </div>
        )}

        {/* PROCESSING */}
        {step === 'processing' && (
          <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-8 flex flex-col items-center gap-4">
            <div className="w-12 h-12 border-4 border-purple-500 border-t-transparent rounded-full animate-spin" />
            <div className="text-center">
              <p className="font-semibold text-gray-800">Reading your bill…</p>
              <p className="text-sm text-gray-500 mt-1">Reading {files.length > 1 ? `${files.length} photos` : 'photo'} of your bill</p>
            </div>
          </div>
        )}

        {/* DONE */}
        {step === 'done' && result && (
          <div className="space-y-4">
            {/* Thumbnail strip */}
            <div className="flex gap-2 overflow-x-auto pb-1">
              {previews.map((src, i) => (
                <div key={i} className="flex-shrink-0 w-14 rounded-lg overflow-hidden border border-purple-200" style={{ height: '4.5rem' }}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={src} alt={`Page ${i + 1}`} className="w-full h-full object-cover" />
                </div>
              ))}
            </div>

            <div className="bg-purple-50 border border-purple-200 rounded-xl p-3 flex items-center gap-2">
              <span className="text-purple-600">✓</span>
              <p className="text-sm font-medium text-purple-800">
                Found {visibleFields.length} field{visibleFields.length !== 1 ? 's' : ''}
                {files.length > 1 ? ` across ${files.length} photos` : ''}
              </p>
            </div>

            <button onClick={copyPaymentDetails}
              className={`w-full py-3.5 rounded-xl font-semibold text-sm transition-colors
                ${allCopied ? 'bg-green-600 text-white' : 'bg-blue-600 text-white hover:bg-blue-700 active:bg-blue-800'}`}>
              {allCopied ? '✓ Copied!' : 'Copy Payment Details'}
            </button>

            <div className="space-y-2">
              <p className="text-xs font-semibold text-gray-400 uppercase tracking-wider px-1">Extracted Fields</p>
              {visibleFields.map(f => <CopyField key={f.key} field={f} />)}
            </div>

            {missingFields.length > 0 && (
              <div className="bg-amber-50 border border-amber-200 rounded-xl p-3">
                <p className="text-xs font-medium text-amber-800 mb-1">Not detected:</p>
                <p className="text-xs text-amber-700">{missingFields.map(f => f.label).join(' · ')}</p>
              </div>
            )}

            <button onClick={reset}
              className="w-full py-3 rounded-xl font-medium text-sm text-gray-600 bg-white border border-gray-200 hover:bg-gray-50 transition-colors">
              Scan Another Bill
            </button>
          </div>
        )}
      </main>

      {/* API Key panel */}
      {showKeyPanel && (
        <div className="fixed inset-0 z-50 flex items-end justify-center">
          <div className="absolute inset-0 bg-black/40" onClick={() => setShowKeyPanel(false)} />
          <div className="relative w-full max-w-lg bg-white rounded-t-2xl shadow-xl p-6 space-y-5">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-gray-900">OpenRouter API Key</h2>
              <button onClick={() => setShowKeyPanel(false)} className="text-gray-400 hover:text-gray-600 text-xl">✕</button>
            </div>

            {envKey ? (
              <div className="bg-green-50 border border-green-200 rounded-xl p-4 flex items-start gap-3">
                <span className="text-green-600 mt-0.5">✓</span>
                <div>
                  <p className="text-sm font-semibold text-green-800">Key loaded from .env.local</p>
                  <p className="text-xs text-green-700 mt-0.5">No manual entry needed.</p>
                  <p className="text-xs text-green-600 font-mono mt-1">{envKey.slice(0, 8)}{'•'.repeat(12)}</p>
                </div>
              </div>
            ) : (
              <>
                <div className="space-y-2">
                  <label className="text-sm font-medium text-gray-700">Paste your API key</label>
                  <input
                    type="password"
                    value={keyInput}
                    onChange={e => setKeyInput(e.target.value)}
                    placeholder="sk-or-…"
                    className="w-full px-4 py-3 rounded-xl border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-purple-500 font-mono"
                  />
                  <p className="text-xs text-gray-400">Saved on this device only.</p>
                </div>
                <div className="space-y-2">
                  <button onClick={saveKey} disabled={!keyInput.trim()}
                    className={`w-full py-3 rounded-xl font-semibold text-sm transition-colors
                      ${keySaved ? 'bg-green-600 text-white' : keyInput.trim() ? 'bg-purple-600 text-white hover:bg-purple-700' : 'bg-gray-100 text-gray-400 cursor-not-allowed'}`}>
                    {keySaved ? '✓ Saved!' : 'Save Key'}
                  </button>
                  {lsKey && (
                    <button onClick={clearKey}
                      className="w-full py-2.5 rounded-xl text-sm text-red-600 border border-red-200 hover:bg-red-50 transition-colors">
                      Remove Key
                    </button>
                  )}
                </div>
              </>
            )}

            <div className="border-t border-gray-100 pt-4 space-y-2">
              <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider">How to get a free key</p>
              <ol className="text-sm text-gray-600 space-y-1 list-decimal list-inside">
                <li>Go to <span className="font-mono text-purple-700">openrouter.ai</span></li>
                <li>Sign in and go to <strong>Keys</strong></li>
                <li>Click <strong>Create Key</strong></li>
                <li>Copy and paste it above</li>
              </ol>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

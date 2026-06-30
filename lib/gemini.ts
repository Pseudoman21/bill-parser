import type { BillField, Biller } from './types'

const MODEL = 'gemini-2.0-flash'

// Resize + compress before sending — phone cameras produce 10–20 MB images
// which blow through Gemini's per-request token budget. 1024px / JPEG 85%
// is plenty for reading bill text and cuts size by ~95%.
function compressImage(file: File): Promise<{ mimeType: string; data: string }> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    const url = URL.createObjectURL(file)
    img.onload = () => {
      const MAX = 1024
      let { width, height } = img
      if (width > MAX || height > MAX) {
        const scale = Math.min(MAX / width, MAX / height)
        width = Math.round(width * scale)
        height = Math.round(height * scale)
      }
      const canvas = document.createElement('canvas')
      canvas.width = width
      canvas.height = height
      canvas.getContext('2d')!.drawImage(img, 0, 0, width, height)
      URL.revokeObjectURL(url)
      const dataUrl = canvas.toDataURL('image/jpeg', 0.85)
      resolve({ mimeType: 'image/jpeg', data: dataUrl.split(',')[1] })
    }
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Failed to load image')) }
    img.src = url
  })
}

export async function scanWithGemini(
  files: File[],
  biller: Biller,
  apiKey: string
): Promise<BillField[]> {
  // Compress all images before sending
  const imageParts = await Promise.all(files.map(compressImage))

  const parts = [
    // All images first (Gemini reads them left-to-right as pages)
    ...imageParts.map((img) => ({
      inlineData: { mimeType: img.mimeType, data: img.data },
    })),
    // Then the structured extraction prompt
    { text: biller.geminiPrompt },
  ]

  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent?key=${apiKey}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts }],
        generationConfig: { responseMimeType: 'application/json' },
      }),
    }
  )

  if (!res.ok) {
    const body = await res.json().catch(() => ({}))
    const msg: string = body?.error?.message ?? ''
    const status = res.status

    if (status === 400) {
      // Often means wrong key format (e.g. AQ. token instead of AIza key)
      throw new Error(
        'Invalid API key format. Make sure your key from aistudio.google.com starts with "AIza".'
      )
    }
    if (status === 403) {
      throw new Error(
        'API key rejected. Check that the key is from aistudio.google.com and has Gemini API access.'
      )
    }
    if (status === 429) {
      // Could be per-minute quota (wait) or daily quota (get new key)
      const isExhausted = msg.toLowerCase().includes('quota') || msg.toLowerCase().includes('exhausted')
      throw new Error(
        isExhausted
          ? 'Daily quota exceeded for this key. Get a fresh key from aistudio.google.com.'
          : 'Too many requests. Wait a few seconds and try again.'
      )
    }
    throw new Error(msg || `Gemini error ${status}`)
  }

  const body = await res.json()
  const text: string = body?.candidates?.[0]?.content?.parts?.[0]?.text ?? ''

  let parsed: Record<string, string | null> = {}
  try {
    parsed = JSON.parse(text)
  } catch {
    throw new Error('Gemini returned an unexpected response. Please try again.')
  }

  return biller.fromGemini(parsed)
}

import type { BillField, Biller } from './types'

const MODEL = 'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free'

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

export async function scanWithOpenRouter(
  files: File[],
  biller: Biller,
  apiKey: string
): Promise<BillField[]> {
  const imageParts = await Promise.all(files.map(compressImage))

  const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: MODEL,
      messages: [
        {
          role: 'user',
          content: [
            ...imageParts.map((img) => ({
              type: 'image_url',
              image_url: { url: `data:${img.mimeType};base64,${img.data}` },
            })),
            { type: 'text', text: biller.geminiPrompt },
          ],
        },
      ],
    }),
  })

  if (!res.ok) {
    const body = await res.json().catch(() => ({}))
    const msg: string = body?.error?.message ?? ''
    const status = res.status
    if (status === 401) throw new Error('Invalid API key. Check your OpenRouter key.')
    if (status === 429) throw new Error('Free model rate limit reached. Wait 1–2 minutes and try again.')
    if (status === 402) throw new Error('OpenRouter credits exhausted. Add credits at openrouter.ai.')
    throw new Error(msg || `OpenRouter error ${status}`)
  }

  const body = await res.json()
  const text: string = body?.choices?.[0]?.message?.content ?? ''

  if (!text) throw new Error('No response from model. Please try again.')

  let parsed: Record<string, string | null> = {}
  try {
    const jsonMatch = text.match(/\{[\s\S]*\}/)
    parsed = JSON.parse(jsonMatch ? jsonMatch[0] : text)
  } catch {
    throw new Error('Model returned an unexpected response. Please try again.')
  }

  return biller.fromGemini(parsed)
}

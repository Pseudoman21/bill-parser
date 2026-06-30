export async function preprocessImageToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    const url = URL.createObjectURL(file)

    img.onload = () => {
      // Cap size so OCR stays fast; thermal receipts are tall+narrow so keep aspect
      const maxDim = 2400
      let { width, height } = img
      if (width > maxDim || height > maxDim) {
        const scale = Math.min(maxDim / width, maxDim / height)
        width = Math.round(width * scale)
        height = Math.round(height * scale)
      }

      const canvas = document.createElement('canvas')
      canvas.width = width
      canvas.height = height
      const ctx = canvas.getContext('2d')!
      ctx.drawImage(img, 0, 0, width, height)
      URL.revokeObjectURL(url)

      const imageData = ctx.getImageData(0, 0, width, height)
      const d = imageData.data
      const n = width * height

      // ── Step 1: grayscale ───────────────────────────────────────────────
      const gray = new Float32Array(n)
      for (let i = 0; i < n; i++) {
        gray[i] = 0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2]
      }

      // ── Step 2: build integral image for O(1) local-average lookup ──────
      // integral[y*(width+1)+x] = sum of gray values in rect (0,0)→(x-1,y-1)
      const integral = new Float64Array((width + 1) * (height + 1))
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          integral[(y + 1) * (width + 1) + (x + 1)] =
            gray[y * width + x] +
            integral[y * (width + 1) + (x + 1)] +
            integral[(y + 1) * (width + 1) + x] -
            integral[y * (width + 1) + x]
        }
      }

      // ── Step 3: adaptive threshold ──────────────────────────────────────
      // For each pixel compare it to the mean of its neighbourhood.
      // Thermal-receipt text (dark ink on white paper) → pixel < local_mean - C
      // Background fabric has similar brightness to its own neighbourhood → passes
      const R = Math.round(Math.min(width, height) * 0.04) // ~4% of shorter side
      const C = 12 // constant offset; tweak if needed

      const boxSum = (x1: number, y1: number, x2: number, y2: number) => {
        // inclusive rectangle [x1,y1]→[x2,y2]
        return (
          integral[(y2 + 1) * (width + 1) + (x2 + 1)] -
          integral[y1 * (width + 1) + (x2 + 1)] -
          integral[(y2 + 1) * (width + 1) + x1] +
          integral[y1 * (width + 1) + x1]
        )
      }

      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          const x1 = Math.max(0, x - R)
          const y1 = Math.max(0, y - R)
          const x2 = Math.min(width - 1, x + R)
          const y2 = Math.min(height - 1, y + R)
          const area = (x2 - x1 + 1) * (y2 - y1 + 1)
          const localMean = boxSum(x1, y1, x2, y2) / area
          const val = gray[y * width + x] < localMean - C ? 0 : 255
          const idx = (y * width + x) * 4
          d[idx] = d[idx + 1] = d[idx + 2] = val
          d[idx + 3] = 255
        }
      }

      ctx.putImageData(imageData, 0, 0)
      resolve(canvas.toDataURL('image/png'))
    }

    img.onerror = () => {
      URL.revokeObjectURL(url)
      reject(new Error('Failed to load image'))
    }
    img.src = url
  })
}

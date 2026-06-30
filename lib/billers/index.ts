import { alecoBiller } from './aleco'
import type { Biller } from '../types'

export const billers: Biller[] = [alecoBiller]

export function getBiller(id: string): Biller | undefined {
  return billers.find((b) => b.id === id)
}

import { alecoBiller } from './aleco'
import { freeformBiller } from './freeform'
import type { Biller } from '../types'

export const billers: Biller[] = [freeformBiller, alecoBiller]

export function getBiller(id: string): Biller | undefined {
  return billers.find((b) => b.id === id)
}

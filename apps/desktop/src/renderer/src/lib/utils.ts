import { clsx, type ClassValue } from 'clsx'
import { twMerge } from 'tailwind-merge'

/** shadcn/ui class helper: conditional classes, with later Tailwind utilities winning conflicts. */
export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs))
}

/** True on macOS, where shortcuts use ⌘ instead of Ctrl. */
export const isMac = typeof navigator !== 'undefined' && /Mac/i.test(navigator.platform)
export const modKey = isMac ? '⌘' : 'Ctrl'

/** Read and write a per-device UI preference; storage can be unavailable, so never throw. */
export function loadPref<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(`bullet:${key}`)
    return raw === null ? fallback : (JSON.parse(raw) as T)
  } catch {
    return fallback
  }
}
export function savePref(key: string, value: unknown): void {
  try {
    localStorage.setItem(`bullet:${key}`, JSON.stringify(value))
  } catch {
    // preference simply is not remembered
  }
}

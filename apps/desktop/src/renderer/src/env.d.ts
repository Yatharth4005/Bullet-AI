/// <reference types="vite/client" />
import type { BulletApi } from '../../shared/types.ts'

declare global {
  interface Window {
    bullet: BulletApi
    /** Development hooks used by the smoke harness. */
    __bulletNav: (projectId: string) => void
    __bulletTab: (tab: string) => void
  }
}

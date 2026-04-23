import { create } from 'zustand'
import type { ExportOptions } from '../../../shared/types'

interface ExportState {
  isOpen: boolean
  progress: { done: number; total: number } | null
  lastOptions: Partial<ExportOptions>

  openDialog: () => void
  closeDialog: () => void
  setProgress: (p: { done: number; total: number } | null) => void
  setLastOptions: (o: Partial<ExportOptions>) => void
}

export const useExportStore = create<ExportState>((set) => ({
  isOpen: false,
  progress: null,
  lastOptions: {
    format: 'jpeg',
    quality: 90,
    stripExif: false,
    filenameTemplate: '{date}_{original}'
  },

  openDialog: () => set({ isOpen: true }),
  closeDialog: () => set({ isOpen: false, progress: null }),
  setProgress: (p) => set({ progress: p }),
  setLastOptions: (o) => set((s) => ({ lastOptions: { ...s.lastOptions, ...o } }))
}))

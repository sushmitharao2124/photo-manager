import { create } from 'zustand'

interface SearchState {
  query: string
  isSearching: boolean
  resultIds: string[] | null
  searchMode: 'semantic' | 'text'
  vllmConnected: boolean
  vllmModel: string | null

  setQuery: (q: string) => void
  setSearching: (v: boolean) => void
  setResultIds: (ids: string[] | null) => void
  setSearchMode: (m: 'semantic' | 'text') => void
  setVllmStatus: (connected: boolean, model: string | null) => void
}

export const useSearchStore = create<SearchState>((set) => ({
  query: '',
  isSearching: false,
  resultIds: null,
  searchMode: 'text',
  vllmConnected: false,
  vllmModel: null,

  setQuery: (q) => set({ query: q }),
  setSearching: (v) => set({ isSearching: v }),
  setResultIds: (ids) => set({ resultIds: ids }),
  setSearchMode: (m) => set({ searchMode: m }),
  setVllmStatus: (connected, model) => set({ vllmConnected: connected, vllmModel: model })
}))

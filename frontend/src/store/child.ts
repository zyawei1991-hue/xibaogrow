import { create } from 'zustand'
import { persist } from 'zustand/middleware'

interface ChildState {
  currentChildId: string | null
  setCurrentChild: (id: string | null) => void
}

export const useChildStore = create<ChildState>()(
  persist(
    (set) => ({
      currentChildId: null,
      setCurrentChild: (id) => set({ currentChildId: id }),
    }),
    { name: 'xibaogrow-child' }
  )
)

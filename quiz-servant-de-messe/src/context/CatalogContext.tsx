import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { DEFAULT_SETTINGS } from '@/lib/config'
import { errorMessage } from '@/lib/errors'
import type { AppSettings, Category } from '@/lib/types'
import { loadCatalog } from '@/services/catalog'

interface CatalogState {
  categories: Category[]
  settings: AppSettings
  loading: boolean
  error: string | null
  /** Faux = banque embarquée (mode démonstration hors ligne). */
  fromServer: boolean
  reload: () => void
  categoryById: (id: string | null | undefined) => Category | undefined
}

const CatalogContext = createContext<CatalogState | null>(null)

export function CatalogProvider({ children }: { children: ReactNode }) {
  const [categories, setCategories] = useState<Category[]>([])
  const [settings, setSettings] = useState<AppSettings>({ ...DEFAULT_SETTINGS })
  const [fromServer, setFromServer] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [tick, setTick] = useState(0)

  useEffect(() => {
    let active = true
    setLoading(true)
    loadCatalog()
      .then((c) => {
        if (!active) return
        setCategories(c.categories)
        setSettings(c.settings)
        setFromServer(c.fromServer)
        setError(null)
      })
      .catch((e) => {
        if (active) setError(errorMessage(e, 'Impossible de charger les catégories.'))
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [tick])

  const reload = useCallback(() => setTick((t) => t + 1), [])

  const value = useMemo<CatalogState>(
    () => ({
      categories,
      settings,
      loading,
      error,
      fromServer,
      reload,
      categoryById: (id) => (id ? categories.find((c) => c.id === id) : undefined),
    }),
    [categories, settings, loading, error, fromServer, reload],
  )
  return <CatalogContext.Provider value={value}>{children}</CatalogContext.Provider>
}

export function useCatalog(): CatalogState {
  const ctx = useContext(CatalogContext)
  if (!ctx) throw new Error('useCatalog doit être utilisé dans <CatalogProvider>')
  return ctx
}

import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { SUPABASE_ANON_KEY, SUPABASE_URL, isSupabaseConfigured } from './config'
import { UserFacingError } from './errors'

/** Client Supabase, ou null si aucun projet n'est configuré (mode démonstration hors ligne). */
export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
      realtime: { params: { eventsPerSecond: 5 } },
    })
  : null

export function requireSupabase(): SupabaseClient {
  if (!supabase) {
    throw new UserFacingError('Cette fonctionnalité nécessite la connexion au serveur (Supabase), qui n’est pas configurée.')
  }
  return supabase
}

/** Appelle une fonction SQL (RPC) et renvoie ses données, ou lève l'erreur du serveur. */
export async function rpc<T>(fn: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await requireSupabase().rpc(fn, args)
  if (error) throw error
  return data as T
}

import { useCallback, useEffect, useState } from 'react'
import { supabase } from './supabase'

/** Lit et modifie les lignes de l'étudiant dans une table (protégées par RLS). */
export function useRows<T extends { id: number }>(table: string, order: string, ascending = true) {
  const [rows, setRows] = useState<T[] | null>(null)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    const res = await supabase.from(table).select('*').order(order, { ascending }).limit(1000)
    setError(res.error?.message ?? '')
    setRows((res.data ?? []) as T[])
  }, [table, order, ascending])

  useEffect(() => {
    load()
  }, [load])

  async function run(query: PromiseLike<{ error: { message: string } | null }>) {
    const res = await query
    if (res.error) setError(res.error.message)
    else await load()
    return !res.error
  }

  return {
    rows: rows ?? [],
    loading: rows === null,
    error,
    add: (values: object | object[]) => run(supabase.from(table).insert(values)),
    update: (id: number, values: object) => run(supabase.from(table).update(values).eq('id', id)),
    remove: (id: number) => run(supabase.from(table).delete().eq('id', id)),
  }
}

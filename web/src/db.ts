import { supabase } from './supabase'
import type { QuoteLine } from './types'

export interface Shop {
  name: string
  info: string
}

export interface SavedQuote {
  id: string
  quote_no: string
  customer: string
  discount: number
  valid_days: number
  lines: QuoteLine[]
  total: number
  created_at: string
  updated_at: string
}

const db = () => {
  if (!supabase) throw new Error('Supabase is not configured')
  return supabase
}

export async function loadShop(userId: string): Promise<Shop> {
  const { data, error } = await db().from('profiles').select('shop_name, shop_info').eq('id', userId).maybeSingle()
  if (error) throw error
  return { name: data?.shop_name ?? '', info: data?.shop_info ?? '' }
}

export async function saveShop(userId: string, shop: Shop) {
  const { error } = await db()
    .from('profiles')
    .upsert({ id: userId, shop_name: shop.name, shop_info: shop.info, updated_at: new Date().toISOString() })
  if (error) throw error
}

export async function listQuotes(): Promise<SavedQuote[]> {
  const { data, error } = await db().from('quotes').select('*').order('updated_at', { ascending: false }).limit(50)
  if (error) throw error
  return data as SavedQuote[]
}

export async function saveQuote(
  q: Omit<SavedQuote, 'id' | 'created_at' | 'updated_at'>,
  id: string | null,
): Promise<string> {
  const row = { ...q, updated_at: new Date().toISOString() }
  const res = id
    ? await db().from('quotes').update(row).eq('id', id).select('id').single()
    : await db().from('quotes').insert(row).select('id').single()
  if (res.error) throw res.error
  return res.data.id as string
}

export async function deleteQuote(id: string) {
  const { error } = await db().from('quotes').delete().eq('id', id)
  if (error) throw error
}

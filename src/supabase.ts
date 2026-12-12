import { createClient, type User } from '@supabase/supabase-js'
import type { Account, Category, Plan, State, Transaction } from './model'

const url = import.meta.env.VITE_SUPABASE_URL?.trim()
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY?.trim()

export const supabase = url && anonKey
  ? createClient(url, anonKey, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } })
  : null
export type { User }

export async function loadCloudState(userId: string): Promise<State> {
  if (!supabase) throw new Error('Supabase is not configured.')
  const [profileResult, accountResult, categoryResult, transactionResult, planResult] = await Promise.all([
    supabase.from('users_profile').select('currency').eq('id', userId).maybeSingle(),
    supabase.from('accounts').select('id,name,type,opening_balance').eq('user_id', userId).order('created_at'),
    supabase.from('categories').select('id,name,kind,color,icon,monthly_cap').eq('user_id', userId).order('created_at'),
    supabase.from('transactions').select('id,account_id,category_id,amount_cents,kind,occurred_at,note').eq('user_id', userId).order('occurred_at', { ascending: false }),
    supabase.from('planned_entries').select('id,category_id,amount_cents,kind,cadence,next_due_date,status,note').eq('user_id', userId).order('next_due_date'),
  ])
  for (const result of [profileResult, accountResult, categoryResult, transactionResult, planResult]) {
    if (result.error) throw result.error
  }
  return {
    currency: profileResult.data?.currency ?? 'INR',
    accounts: (accountResult.data ?? []).map(row => ({ id: row.id, name: row.name, type: row.type, openingBalance: Number(row.opening_balance) })) as Account[],
    categories: (categoryResult.data ?? []).map(row => ({ id: row.id, name: row.name, kind: row.kind, color: row.color, icon: row.icon, monthlyCap: Number(row.monthly_cap) / 100 })) as Category[],
    transactions: (transactionResult.data ?? []).map(row => ({ id: row.id, accountId: row.account_id ?? '', categoryId: row.category_id ?? '', amount: Number(row.amount_cents), kind: row.kind, occurredAt: row.occurred_at, note: row.note })) as Transaction[],
    plans: (planResult.data ?? []).map(row => ({ id: row.id, categoryId: row.category_id ?? '', amount: Number(row.amount_cents), kind: row.kind, cadence: row.cadence, nextDueDate: row.next_due_date, status: row.status, note: row.note })) as Plan[],
  }
}

export async function saveCloudState(userId: string, state: State) {
  if (!supabase) return
  const profile = await supabase.from('users_profile').upsert({ id: userId, currency: state.currency })
  if (profile.error) throw profile.error
  if (state.accounts.length) {
    const result = await supabase.from('accounts').upsert(state.accounts.map((row) => ({ id: row.id, user_id: userId, name: row.name, type: row.type, opening_balance: row.openingBalance })))
    if (result.error) throw result.error
  }
  if (state.categories.length) {
    const result = await supabase.from('categories').upsert(state.categories.map((row) => ({ id: row.id, user_id: userId, name: row.name, kind: row.kind, color: row.color, icon: row.icon, monthly_cap: Math.round(row.monthlyCap * 100) })))
    if (result.error) throw result.error
  }
  if (state.transactions.length) {
    const result = await supabase.from('transactions').upsert(state.transactions.map((row) => ({ id: row.id, user_id: userId, account_id: row.accountId || null, category_id: row.categoryId || null, amount_cents: row.amount, kind: row.kind, occurred_at: row.occurredAt, note: row.note })))
    if (result.error) throw result.error
  }
  if (state.plans.length) {
    const result = await supabase.from('planned_entries').upsert(state.plans.map((row) => ({ id: row.id, user_id: userId, category_id: row.categoryId || null, amount_cents: row.amount, kind: row.kind, cadence: row.cadence, next_due_date: row.nextDueDate, status: row.status, note: row.note })))
    if (result.error) throw result.error
  }
}

export async function deleteCloudRow(table: 'transactions' | 'planned_entries', userId: string, id: string) {
  if (!supabase) return
  const result = await supabase.from(table).delete().eq('user_id', userId).eq('id', id)
  if (result.error) throw result.error
}

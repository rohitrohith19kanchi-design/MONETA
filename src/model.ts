export type Kind = 'expense' | 'income'
export type Cadence = 'weekly' | 'monthly' | 'yearly' | 'once'
export type Horizon = 'weekly' | 'monthly' | 'yearly'
export type Category = { id: string; name: string; kind: Kind; color: string; icon: string; monthlyCap: number }
export type Account = { id: string; name: string; type: string; openingBalance: number }
export type Transaction = { id: string; accountId: string; categoryId: string; amount: number; kind: Kind; occurredAt: string; note: string }
export type Plan = { id: string; categoryId: string; amount: number; kind: Kind; cadence: Cadence; nextDueDate: string; status: 'active' | 'paused' | 'completed'; note: string }
export type State = { currency: string; categories: Category[]; accounts: Account[]; transactions: Transaction[]; plans: Plan[] }

function makeSeed(): State {
  const accountId = crypto.randomUUID()
  const categories = [
    { id: crypto.randomUUID(), name: 'Housing', kind: 'expense' as const, color: '#6b8f85', icon: '⌂', monthlyCap: 24000 },
    { id: crypto.randomUUID(), name: 'Food & dining', kind: 'expense' as const, color: '#d49b63', icon: '◒', monthlyCap: 12000 },
    { id: crypto.randomUUID(), name: 'Transport', kind: 'expense' as const, color: '#6e84b5', icon: '↗', monthlyCap: 6000 },
    { id: crypto.randomUUID(), name: 'Everyday', kind: 'expense' as const, color: '#bd7881', icon: '✳', monthlyCap: 8000 },
    { id: crypto.randomUUID(), name: 'Health', kind: 'expense' as const, color: '#68a58b', icon: '♡', monthlyCap: 5000 },
    { id: crypto.randomUUID(), name: 'Income', kind: 'income' as const, color: '#347c68', icon: '↙', monthlyCap: 0 },
    { id: crypto.randomUUID(), name: 'Other', kind: 'expense' as const, color: '#8e84a8', icon: '＋', monthlyCap: 5000 },
  ]
  const byName = (name: string) => categories.find(category => category.name === name)!.id
  const today = new Date().toISOString().slice(0,10)
  return {
  currency: 'INR',
  accounts: [{ id: accountId, name: 'Main account', type: 'checking', openingBalance: 0 }],
  categories,
  transactions: [
    { id: crypto.randomUUID(), accountId, categoryId: byName('Income'), amount: 8500000, kind: 'income', occurredAt: today, note: 'Monthly salary' },
    { id: crypto.randomUUID(), accountId, categoryId: byName('Housing'), amount: 2200000, kind: 'expense', occurredAt: today, note: 'Rent' },
    { id: crypto.randomUUID(), accountId, categoryId: byName('Food & dining'), amount: 68000, kind: 'expense', occurredAt: today, note: 'Lunch' },
    { id: crypto.randomUUID(), accountId, categoryId: byName('Transport'), amount: 31000, kind: 'expense', occurredAt: today, note: 'Metro card' },
  ],
  plans: [
    { id: crypto.randomUUID(), categoryId: byName('Housing'), amount: 2200000, kind: 'expense', cadence: 'monthly', nextDueDate: today, status: 'active', note: 'Rent' },
    { id: crypto.randomUUID(), categoryId: byName('Food & dining'), amount: 250000, kind: 'expense', cadence: 'weekly', nextDueDate: today, status: 'active', note: 'Groceries' },
    { id: crypto.randomUUID(), categoryId: byName('Health'), amount: 180000, kind: 'expense', cadence: 'monthly', nextDueDate: today, status: 'active', note: 'Health cover' },
  ],
  }
}
export const seed: State = makeSeed()
export function createEmptyState(): State { const state = makeSeed(); return { ...state, transactions: [], plans: [] } }

const DB = 'moneta-local-v1'
const STORE = 'state'
export async function loadState(userId = 'local'): Promise<State> {
  if (!('indexedDB' in window)) return userId === 'local' ? makeSeed() : createEmptyState()
  return new Promise((resolve) => {
    const request = indexedDB.open(DB, 1)
    request.onupgradeneeded = () => request.result.createObjectStore(STORE)
    request.onsuccess = () => {
      const db = request.result, store = db.transaction(STORE, 'readonly').objectStore(STORE), get = store.get(`state:${userId}`)
      get.onsuccess = () => {
        if (get.result) { resolve(get.result); return }
        if (userId === 'local') {
          const legacy = store.get('current')
          legacy.onsuccess = () => resolve(legacy.result ?? makeSeed())
          legacy.onerror = () => resolve(makeSeed())
        } else resolve(createEmptyState())
      }
      get.onerror = () => resolve(userId === 'local' ? makeSeed() : createEmptyState())
    }
    request.onerror = () => resolve(userId === 'local' ? makeSeed() : createEmptyState())
  })
}
export type CloudDelete = { table: 'transactions' | 'planned_entries'; id: string }
export async function queueCloudDelete(userId: string, item: CloudDelete) {
  await mutateLocalStore((store) => store.put(item, `delete:${userId}:${item.table}:${item.id}`))
}
export async function getCloudDeletes(userId: string): Promise<CloudDelete[]> {
  if (!('indexedDB' in window)) return []
  return new Promise(resolve => {
    const request = indexedDB.open(DB, 1)
    request.onsuccess = () => {
      const store = request.result.transaction(STORE, 'readonly').objectStore(STORE), keys = store.getAllKeys()
      keys.onsuccess = () => {
        const matching = keys.result.filter((key): key is string => typeof key === 'string' && key.startsWith(`delete:${userId}:`))
        if (!matching.length) { resolve([]); return }
        const rows: CloudDelete[] = []; let remaining = matching.length
        for (const key of matching) {
          const get = store.get(key)
          get.onsuccess = () => { if (get.result) rows.push(get.result as CloudDelete); if (--remaining === 0) resolve(rows) }
          get.onerror = () => { if (--remaining === 0) resolve(rows) }
        }
      }
      keys.onerror = () => resolve([])
    }
    request.onerror = () => resolve([])
  })
}
export async function clearCloudDelete(userId: string, item: CloudDelete) {
  await mutateLocalStore(store => store.delete(`delete:${userId}:${item.table}:${item.id}`))
}
function mutateLocalStore(action: (store: IDBObjectStore) => IDBRequest) {
  if (!('indexedDB' in window)) return Promise.resolve()
  return new Promise<void>(resolve => {
    const request = indexedDB.open(DB, 1)
    request.onsuccess = () => {
      const tx = request.result.transaction(STORE, 'readwrite')
      action(tx.objectStore(STORE))
      tx.oncomplete = () => resolve()
      tx.onerror = () => resolve()
    }
    request.onerror = () => resolve()
  })
}
export async function saveState(state: State, userId = 'local') {
  if (!('indexedDB' in window)) return
  await new Promise<void>((resolve) => {
    const request = indexedDB.open(DB, 1)
    request.onupgradeneeded = () => request.result.createObjectStore(STORE)
    request.onsuccess = () => {
      const tx = request.result.transaction(STORE, 'readwrite')
      tx.objectStore(STORE).put(state, `state:${userId}`)
      tx.oncomplete = () => resolve()
      tx.onerror = () => resolve()
    }
    request.onerror = () => resolve()
  })
}

const annualFrequency: Record<Cadence, number> = { weekly: 52.1429, monthly: 12, yearly: 1, once: 1 }
export function annualized(amount: number, cadence: Cadence) { return amount * annualFrequency[cadence] }
export function toHorizon(annual: number, horizon: Horizon) { return horizon === 'weekly' ? annual / 52.1429 : horizon === 'monthly' ? annual / 12 : annual }
export function periodBounds(horizon: Horizon, from = new Date()) {
  const start = new Date(from), end = new Date(from)
  if (horizon === 'weekly') { const day = (start.getDay() + 6) % 7; start.setDate(start.getDate() - day); end.setTime(start.getTime()); end.setDate(end.getDate() + 7) }
  else if (horizon === 'monthly') { start.setDate(1); end.setMonth(start.getMonth() + 1, 1) }
  else { start.setMonth(0, 1); end.setFullYear(start.getFullYear() + 1, 0, 1) }
  start.setHours(0,0,0,0); end.setHours(0,0,0,0)
  return { start: start.toISOString().slice(0,10), end: end.toISOString().slice(0,10) }
}
export function money(cents: number, currency: string) { return new Intl.NumberFormat('en-IN', { style: 'currency', currency, maximumFractionDigits: 2 }).format(cents / 100) }

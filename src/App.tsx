import { useEffect, useMemo, useState } from 'react'
import { Activity, ArrowDownLeft, ArrowUpRight, Bell, CalendarDays, ChartNoAxesCombined, Check, ChevronDown, CreditCard, LayoutDashboard, ListFilter, Menu, Plus, Search, Settings, ShieldCheck, Sparkles, Target, Trash2, Wallet, X } from 'lucide-react'
import { annualized, clearCloudDelete, getCloudDeletes, loadState, money, periodBounds, queueCloudDelete, saveState, seed, toHorizon, type Cadence, type Category, type CloudDelete, type Horizon, type Kind, type Plan, type State, type Transaction } from './model'
import AuthScreen from './AuthScreen'
import { deleteCloudRow, loadCloudState, saveCloudState, supabase, type User } from './supabase'

type Page = 'Overview' | 'Planned' | 'Transactions' | 'Analytics' | 'Settings'
const nav: { name: Page; icon: typeof LayoutDashboard }[] = [
  { name: 'Overview', icon: LayoutDashboard }, { name: 'Planned', icon: CalendarDays }, { name: 'Transactions', icon: CreditCard }, { name: 'Analytics', icon: ChartNoAxesCombined }, { name: 'Settings', icon: Settings },
]
const uid = () => crypto.randomUUID()

export default function App() {
  const [data, setData] = useState<State>(seed)
  const [user, setUser] = useState<User | null>(null)
  const [authReady, setAuthReady] = useState(!supabase)
  const [localMode, setLocalMode] = useState(!supabase)
  const [loadedKey, setLoadedKey] = useState('')
  const [cloudReadyKey, setCloudReadyKey] = useState('')
  const [syncStatus, setSyncStatus] = useState<'local' | 'loading' | 'synced' | 'syncing' | 'offline' | 'error'>('local')
  const [syncError, setSyncError] = useState('')
  const [page, setPage] = useState<Page>('Overview')
  const [horizon, setHorizon] = useState<Horizon>('monthly')
  const [modal, setModal] = useState<'transaction' | 'plan' | 'category' | null>(null)
  const [query, setQuery] = useState('')
  const [kind, setKind] = useState<Kind>('expense')
  const [notice, setNotice] = useState('')
  const [mobileMenu, setMobileMenu] = useState(false)

  const activeKey = user?.id ?? 'local'
  useEffect(() => {
    if (!supabase) return
    let alive = true
    supabase.auth.getSession().then(({ data: result }) => { if (alive) { setUser(result.session?.user ?? null); setAuthReady(true) } })
    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user ?? null)
      if (session) setLocalMode(false)
    })
    return () => { alive = false; listener.subscription.unsubscribe() }
  }, [])
  useEffect(() => {
    let alive = true
    setLoadedKey(''); setSyncError('')
    const hydrate = async () => {
      setSyncStatus(user ? 'loading' : 'local')
      const cached = await loadState(activeKey)
      if (user && supabase) {
        try {
          const cloud = await loadCloudState(user.id)
          if (!alive) return
          await saveState(cloud, activeKey)
          setData(cloud); setCloudReadyKey(activeKey); setSyncStatus('synced')
        } catch (cause) {
          if (!alive) return
          setData(cached); setSyncStatus(navigator.onLine ? 'error' : 'offline')
          setSyncError(cause instanceof Error ? cause.message : 'Could not reach Supabase. Your local copy is available.')
        }
      } else if (alive) { setData(cached); setSyncStatus('local') }
      if (alive) setLoadedKey(activeKey)
    }
    void hydrate()
    return () => { alive = false }
  }, [activeKey, user])
  useEffect(() => {
    if (loadedKey !== activeKey) return
    void saveState(data, activeKey)
    if (!user || !supabase || cloudReadyKey !== activeKey) { if (!user) setSyncStatus('local'); return }
    const timer = window.setTimeout(async () => {
      if (!navigator.onLine) { setSyncStatus('offline'); return }
      setSyncStatus('syncing')
      try { await saveCloudState(user.id, data); setSyncStatus('synced'); setSyncError('') }
      catch (cause) { setSyncStatus('error'); setSyncError(cause instanceof Error ? cause.message : 'Sync failed. Your local copy is safe.') }
    }, 500)
    return () => window.clearTimeout(timer)
  }, [data, activeKey, user, loadedKey, cloudReadyKey])
  useEffect(() => {
    if (!user || !supabase) return
    const retry = () => { void (async () => {
      try {
        const deletions = await getCloudDeletes(user.id)
        for (const deletion of deletions) { await deleteCloudRow(deletion.table,user.id,deletion.id); await clearCloudDelete(user.id,deletion) }
        const cloud = await loadCloudState(user.id)
        setData(current => mergeForReconnect(cloud, current)); setCloudReadyKey(user.id); setSyncStatus('syncing')
      } catch { setSyncStatus('offline') }
    })() }
    window.addEventListener('online', retry)
    return () => window.removeEventListener('online', retry)
  }, [user])
  useEffect(() => { if (!notice) return; const id = setTimeout(() => setNotice(''), 2600); return () => clearTimeout(id) }, [notice])
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'n' && !['INPUT','TEXTAREA'].includes((e.target as HTMLElement)?.tagName)) { e.preventDefault(); setKind('expense'); setModal('transaction') }
      if (e.key === '/' && !['INPUT','TEXTAREA'].includes((e.target as HTMLElement)?.tagName)) { e.preventDefault(); document.getElementById('search')?.focus() }
      if (e.key === 'Escape') setModal(null)
    }
    window.addEventListener('keydown', onKey); return () => window.removeEventListener('keydown', onKey)
  }, [])

  const bounds = useMemo(() => periodBounds(horizon), [horizon])
  const inPeriod = data.transactions.filter(t => t.occurredAt >= bounds.start && t.occurredAt < bounds.end)
  const expenses = inPeriod.filter(t => t.kind === 'expense').reduce((n,t) => n+t.amount, 0)
  const income = inPeriod.filter(t => t.kind === 'income').reduce((n,t) => n+t.amount, 0)
  const planned = data.plans.filter(p => p.status === 'active' && p.kind === 'expense').reduce((n,p) => n+toHorizon(annualized(p.amount,p.cadence),horizon),0)
  const balance = data.accounts.reduce((n,a) => n+a.openingBalance,0) + data.transactions.reduce((n,t) => n+(t.kind === 'income' ? t.amount : -t.amount),0)
  const visibleTransactions = data.transactions.filter(t => {
    const c = data.categories.find(x => x.id === t.categoryId)?.name ?? ''
    return `${t.note} ${c}`.toLowerCase().includes(query.toLowerCase())
  }).sort((a,b) => b.occurredAt.localeCompare(a.occurredAt))
  const set = (updater: (s: State) => State) => setData(prev => updater(prev))
  const addTransaction = (form: Omit<Transaction,'id'>) => { set(s => ({...s,transactions:[{...form,accountId:s.accounts[0]?.id??form.accountId,id:uid()},...s.transactions]})); setModal(null); setNotice(user?'Transaction saved and syncing':'Transaction saved on this device') }
  const addPlan = (form: Omit<Plan,'id'|'status'>) => { set(s => ({...s,plans:[{...form,id:uid(),status:'active'},...s.plans]})); setModal(null); setNotice(user?'Planned entry saved and syncing':'Planned entry added') }
  const removeCloud = (table: 'transactions' | 'planned_entries', id: string) => {
    if (!user || !supabase) return
    const item: CloudDelete = { table, id }
    if (!navigator.onLine) { void queueCloudDelete(user.id,item); setSyncStatus('offline'); return }
    void deleteCloudRow(table,user.id,id).catch(async cause => { await queueCloudDelete(user.id,item); setSyncStatus('error'); setSyncError(cause instanceof Error?cause.message:'Could not sync deletion. It will retry when online.') })
  }
  const signOut = async () => { if (supabase) await supabase.auth.signOut(); setLocalMode(false) }
  if (!authReady) return <div className="auth-loading"><span className="brand-mark">m</span><strong>Connecting to Moneta…</strong></div>
  if (supabase && !user && !localMode) return <AuthScreen onLocal={() => setLocalMode(true)} />
  if (loadedKey !== activeKey) return <div className="auth-loading"><span className="brand-mark">m</span><strong>Loading your money space…</strong></div>
  return <div className="app-shell">
    <aside className={`sidebar ${mobileMenu?'open':''}`}>
      <div className="brand"><span className="brand-mark">m</span><span>moneta</span><button className="icon-button close-menu" onClick={()=>setMobileMenu(false)} aria-label="Close menu"><X size={18}/></button></div>
      <div className="workspace-label">YOUR MONEY SPACE</div>
      <div className="workspace-card"><div className="avatar">R</div><div><strong>My finances</strong><small>Personal workspace</small></div><ChevronDown size={15}/></div>
      <div className="nav-label">MENU</div>
      <nav>{nav.map(item => <button key={item.name} className={`nav-link ${page===item.name?'active':''}`} onClick={()=>{setPage(item.name);setMobileMenu(false)}}><item.icon size={18}/><span>{item.name}</span>{item.name==='Planned'&&<span className="nav-count">{data.plans.filter(p=>p.status==='active').length}</span>}</button>)}</nav>
      <div className="side-spacer"/>
      <div className="upgrade-card"><div className="upgrade-icon"><Sparkles size={17}/></div><strong>One clear view</strong><p>Your money, organized around what matters.</p><button onClick={()=>setNotice('Your financial picture is stored locally on this device.')}>Learn about privacy <span>→</span></button></div>
      <div className="profile-row"><div className="avatar small">{(user?.email?.[0]??'R').toUpperCase()}</div><div><strong>{user?.email?.split('@')[0]??'Local account'}</strong><small>{user?'Supabase account':'This device'}</small></div>{user?<button className="icon-button" onClick={()=>void signOut()} aria-label="Sign out"><X size={16}/></button>:<button className="icon-button" onClick={()=>setPage('Settings')} aria-label="Settings"><Settings size={17}/></button>}</div>
    </aside>

    <main className="main-area">
      <header className="topbar"><button className="icon-button mobile-menu" onClick={()=>setMobileMenu(true)} aria-label="Open menu"><Menu size={20}/></button><div className="breadcrumb">My finances <span>/</span> <strong>{page}</strong></div><div className="top-actions"><div className={`sync-pill sync-${syncStatus}`} title={syncError||undefined}><span/>{syncStatus==='local'?'Local only':syncStatus==='loading'?'Loading':syncStatus==='syncing'?'Syncing':syncStatus==='offline'?'Offline · saved here':syncStatus==='error'?'Sync needs attention':'Synced'}</div><button className="icon-button notification" aria-label="Notifications" onClick={()=>setNotice(syncError||'You’re all caught up')}><Bell size={18}/><i/></button><div className="avatar small top-avatar">{(user?.email?.[0]??'R').toUpperCase()}</div></div></header>

      <div className="content">
        <div className="page-heading"><div><div className="eyebrow">{new Intl.DateTimeFormat('en-IN',{weekday:'long',day:'numeric',month:'long',year:'numeric'}).format(new Date()).toUpperCase()}</div><h1>{page==='Overview'?'Good morning':page}</h1><p className="subtitle">{page==='Overview'?'A little clarity goes a long way. Here’s your financial picture.':page==='Planned'?'Keep upcoming costs and recurring commitments in view.':page==='Transactions'?'Everyday spending, all in one calm place.':page==='Analytics'?'See where your money goes and how your pace is changing.':'Make Moneta feel right for you.'}</p></div><button className="primary-button desktop-add" onClick={()=>{setKind('expense');setModal('transaction')}}><Plus size={17}/> Add transaction <kbd>N</kbd></button></div>
        {syncStatus==='error'&&syncError&&<div className="sync-alert"><ShieldCheck size={16}/><span><strong>Cloud sync needs attention.</strong> {syncError} Your changes remain saved on this device.</span></div>}

        {page==='Overview' && <>
          <section className="hero-card"><div className="hero-top"><div><div className="hero-label">TOTAL BALANCE <span className="info-dot" title="Based on your account opening balance and saved transactions">i</span></div><div className="balance-amount">{money(balance,data.currency)}</div></div><div className="balance-change"><span><ArrowUpRight size={14}/></span>On this device</div></div><div className="hero-bottom"><div className="hero-insight"><span className="insight-icon"><Sparkles size={15}/></span><span>Your spending plan is <strong>{planned > 0 ? Math.round((expenses/planned)*100) : 0}%</strong> used this {horizon==='weekly'?'week':horizon==='monthly'?'month':'year'}.</span></div><div className="horizon-control">{(['weekly','monthly','yearly'] as Horizon[]).map(h=><button key={h} onClick={()=>setHorizon(h)} className={horizon===h?'selected':''}>{h[0].toUpperCase()+h.slice(1)}</button>)}</div></div></section>

          <section className="metrics-grid"><Metric label="Income" amount={money(income,data.currency)} icon={<ArrowDownLeft size={17}/>} tone="green" change="This period"/><Metric label="Expenses" amount={money(expenses,data.currency)} icon={<ArrowUpRight size={17}/>} tone="rose" change="This period"/><Metric label="Planned" amount={money(planned,data.currency)} icon={<CalendarDays size={17}/>} tone="amber" change="Recurring pace"/><Metric label="Available" amount={money(balance,data.currency)} icon={<Wallet size={17}/>} tone="blue" change="Current balance"/></section>

          <div className="dashboard-grid"><section className="panel spending-panel"><div className="panel-heading"><div><h2>Spending breakdown</h2><p>Where your money is going this {horizon==='weekly'?'week':horizon==='monthly'?'month':'year'}</p></div><button className="text-button" onClick={()=>setPage('Analytics')}>Details <span>→</span></button></div><div className="breakdown-body"><Donut categories={data.categories.filter(c=>c.kind==='expense')} transactions={inPeriod.filter(t=>t.kind==='expense')} total={expenses}/><div className="legend">{data.categories.filter(c=>c.kind==='expense').map(c=>{const amount=inPeriod.filter(t=>t.categoryId===c.id&&t.kind==='expense').reduce((n,t)=>n+t.amount,0);if(!amount)return null;return <div className="legend-row" key={c.id}><span className="legend-dot" style={{background:c.color}}/><span className="legend-name">{c.name}</span><strong>{money(amount,data.currency)}</strong></div>})}{expenses===0&&<div className="empty-small">No spending recorded for this period.</div>}</div></div><div className="panel-foot"><span><span className="foot-dot"/> Budget pace</span><strong>{planned?Math.round(expenses/planned*100):0}% <small>of planned</small></strong></div></section>
          <section className="panel cashflow-panel"><div className="panel-heading"><div><h2>Cash flow</h2><p>Income and expenses over time</p></div><button className="select-button" onClick={()=>setHorizon(horizon==='monthly'?'yearly':'monthly')}>{horizon==='monthly'?'Monthly':'Yearly'} <ChevronDown size={14}/></button></div><Cashflow transactions={data.transactions} horizon={horizon} currency={data.currency}/><div className="chart-legend"><span><i className="income-line"/>Income</span><span><i className="expense-line"/>Expenses</span></div></section></div>

          <div className="dashboard-grid lower-grid"><section className="panel transactions-panel"><div className="panel-heading"><div><h2>Recent transactions</h2><p>Your latest money moves</p></div><button className="text-button" onClick={()=>setPage('Transactions')}>See all <span>→</span></button></div><TransactionRows transactions={visibleTransactions.slice(0,5)} categories={data.categories} currency={data.currency}/></section><section className="panel plans-panel"><div className="panel-heading"><div><h2>Coming up</h2><p>Planned for this month</p></div><button className="text-button" onClick={()=>setPage('Planned')}>See all <span>→</span></button></div><PlanRows plans={data.plans.filter(p=>p.status==='active').slice(0,3)} categories={data.categories} currency={data.currency}/><button className="add-plan-link" onClick={()=>setModal('plan')}><Plus size={15}/> Add a planned entry</button></section></div>
        </>}

        {page==='Transactions'&&<section className="panel full-panel"><div className="toolbar"><div className="searchbox"><Search size={17}/><input id="search" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search transactions..."/><kbd>/</kbd></div><button className="select-button" onClick={()=>setQuery('')}><ListFilter size={15}/> Clear search</button></div><TransactionTable transactions={visibleTransactions} categories={data.categories} currency={data.currency} onDelete={id=>{set(s=>({...s,transactions:s.transactions.filter(t=>t.id!==id)}));removeCloud('transactions',id);setNotice('Transaction removed')}}/></section>}

        {page==='Planned'&&<section className="panel full-panel"><div className="panel-heading listing-heading"><div><h2>Recurring & planned</h2><p>Planned amounts are kept separate from your actual balance.</p></div><button className="primary-button" onClick={()=>setModal('plan')}><Plus size={16}/> New planned entry</button></div><PlanTable plans={data.plans} categories={data.categories} currency={data.currency} onToggle={id=>set(s=>({...s,plans:s.plans.map(p=>p.id===id?{...p,status:p.status==='active'?'paused':'active'}:p)}))} onDelete={id=>{set(s=>({...s,plans:s.plans.filter(p=>p.id!==id)}));removeCloud('planned_entries',id);setNotice('Planned entry removed')}} onConvert={p=>{const due=p.nextDueDate;set(s=>({...s,transactions:[{id:uid(),accountId:s.accounts[0]?.id??'cash',categoryId:p.categoryId,amount:p.amount,kind:p.kind,occurredAt:due,note:p.note||'Planned entry'},...s.transactions],plans:s.plans.map(x=>x.id===p.id?{...x,status:x.cadence==='once'?'completed':x.status,nextDueDate:nextDate(x.nextDueDate,x.cadence)}:x)}));setNotice('Planned entry logged as an actual')}}/></section>}

        {page==='Analytics'&&<div className="analytics-page"><div className="metrics-grid"><Metric label="Income" amount={money(income,data.currency)} icon={<ArrowDownLeft size={17}/>} tone="green" change="Selected period"/><Metric label="Expenses" amount={money(expenses,data.currency)} icon={<ArrowUpRight size={17}/>} tone="rose" change="Selected period"/><Metric label="Net cash flow" amount={money(income-expenses,data.currency)} icon={<Activity size={17}/>} tone="blue" change="Income minus expenses"/><Metric label="Planned pace" amount={money(planned,data.currency)} icon={<Target size={17}/>} tone="amber" change="Annualized commitments"/></div><section className="panel"><div className="panel-heading"><div><h2>Category pace</h2><p>Actual spending compared with this period’s monthly category caps</p></div><div className="horizon-control mini">{(['weekly','monthly','yearly'] as Horizon[]).map(h=><button key={h} onClick={()=>setHorizon(h)} className={horizon===h?'selected':''}>{h[0].toUpperCase()+h.slice(1)}</button>)}</div></div><div className="pace-list">{data.categories.filter(c=>c.kind==='expense').map(c=>{const actual=inPeriod.filter(t=>t.categoryId===c.id).reduce((n,t)=>n+t.amount,0);const cap=toHorizon(c.monthlyCap*100*12,horizon);const pct=cap?Math.round(actual/cap*100):0;return <div className="pace-row" key={c.id}><span className="category-icon" style={{'--category':c.color} as React.CSSProperties}>{c.icon}</span><div className="pace-main"><div className="pace-meta"><strong>{c.name}</strong><span>{money(actual,data.currency)} <small>of {money(cap,data.currency)}</small></span></div><div className="progress"><i style={{width:`${Math.min(pct,100)}%`,background:c.color}}/></div></div><b className={pct>100?'over':''}>{pct}%</b></div>})}</div></section></div>}

        {page==='Settings'&&<section className="panel settings-panel"><div className="settings-section"><div className="settings-icon"><Wallet size={18}/></div><div className="settings-copy"><h2>Preferences</h2><p>Choose how Moneta displays your money.</p></div></div><label className="setting-row"><div><strong>Base currency</strong><small>Used for balances and reports.</small></div><select value={data.currency} onChange={e=>set(s=>({...s,currency:e.target.value}))}><option value="INR">INR · Indian Rupee</option><option value="USD">USD · US Dollar</option><option value="EUR">EUR · Euro</option><option value="GBP">GBP · British Pound</option></select></label><div className="settings-section category-section"><div className="settings-icon"><Target size={18}/></div><div className="settings-copy"><h2>Categories & budgets</h2><p>Keep your spending groups useful and personal.</p></div><button className="secondary-button" onClick={()=>setModal('category')}><Plus size={15}/> Add category</button></div><div className="category-settings">{data.categories.map(c=><div className="category-setting" key={c.id}><span className="category-icon" style={{'--category':c.color} as React.CSSProperties}>{c.icon}</span><div><strong>{c.name}</strong><small>{c.kind==='expense'?`Monthly cap · ${money(c.monthlyCap*100,data.currency)}`:'Income category'}</small></div></div>)}</div><div className="local-note"><ShieldCheck size={19}/><div><strong>{user?'Supabase sync is connected':'Your data stays on this device'}</strong><p>{user?'Changes sync to your private account when online. Your device also keeps an offline copy.':'Transactions are stored in this browser. Connect a Supabase project to sync across devices.'}</p></div></div></section>}

        <footer className="page-footer"><span>Made for a little more clarity.</span><span><ShieldCheck size={14}/> Your money data is private</span></footer>
      </div>
      <div className="mobile-bottom">{nav.slice(0,4).filter(x=>x.name!=='Analytics').map(x=><button key={x.name} className={page===x.name?'active':''} onClick={()=>setPage(x.name)}><x.icon size={19}/><small>{x.name}</small></button>)}<button className="mobile-plus" onClick={()=>{setKind('expense');setModal('transaction')}}><Plus size={21}/></button></div>
    </main>

    {notice&&<div className="toast"><span><Check size={14}/></span>{notice}</div>}
    {modal&&<EntryModal type={modal} initialKind={kind} categories={data.categories} currency={data.currency} isCloudUser={!!user} onClose={()=>setModal(null)} onTransaction={addTransaction} onPlan={addPlan} onCategory={c=>{set(s=>({...s,categories:[...s.categories,{...c,id:uid()}]}));setModal(null);setNotice(user?'Category saved and syncing':'Category added')}}/>}
  </div>
}

function Metric({label,amount,icon,tone,change}:{label:string;amount:string;icon:React.ReactNode;tone:string;change:string}) { return <article className="metric-card"><div className="metric-top"><span>{label}</span><span className={`metric-icon ${tone}`}>{icon}</span></div><strong>{amount}</strong><small>{change}</small></article> }
function Donut({categories,transactions,total}:{categories:Category[];transactions:Transaction[];total:number}) { let offset=0;const r=52,circ=2*Math.PI*r;return <div className="donut-wrap"><svg viewBox="0 0 132 132" role="img" aria-label="Spending by category"><circle cx="66" cy="66" r={r} fill="none" stroke="#eef1ef" strokeWidth="15"/>{total>0&&categories.map(cat=>{const v=transactions.filter(t=>t.categoryId===cat.id).reduce((n,t)=>n+t.amount,0);if(!v)return null;const len=circ*v/total,el=<circle key={cat.id} cx="66" cy="66" r={r} fill="none" stroke={cat.color} strokeWidth="15" strokeDasharray={`${len} ${circ-len}`} strokeDashoffset={-offset} transform="rotate(-90 66 66)"/>;offset+=len;return el})}<text x="66" y="62" textAnchor="middle" className="donut-total">{total?`${Math.round(total/100000)}k`:'0'}</text><text x="66" y="80" textAnchor="middle" className="donut-sub">{total?'spent':'no spend'}</text></svg></div> }
function Cashflow({transactions,horizon,currency}:{transactions:Transaction[];horizon:Horizon;currency:string}) { void horizon; const start=new Date();start.setDate(1); const points=Array.from({length:6},(_,i)=>{const d=new Date(start);d.setMonth(d.getMonth()-5+i);const vals=transactions.filter(t=>{const x=new Date(`${t.occurredAt}T12:00:00`);return x.getMonth()===d.getMonth()&&x.getFullYear()===d.getFullYear()});return {label:d.toLocaleDateString('en-IN',{month:'short'}),income:vals.filter(t=>t.kind==='income').reduce((n,t)=>n+t.amount,0),expense:vals.filter(t=>t.kind==='expense').reduce((n,t)=>n+t.amount,0)}});const max=Math.max(1,...points.flatMap(p=>[p.income,p.expense]));const w=450,h=170;const y=(v:number)=>h-15-(v/max)*(h-30);const path=(key:'income'|'expense')=>points.map((p,i)=>`${i?'L':'M'} ${i*90+5} ${y(p[key])}`).join(' ');return <div className="cashflow-chart"><svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" aria-label={`Cashflow values in ${currency}`}>{[0,1,2,3].map(i=><line key={i} x1="0" x2={w} y1={15+i*45} y2={15+i*45} className="grid-line"/>)}<path d={`${path('income')} L 455 ${h} L 5 ${h} Z`} className="area-fill"/><path d={path('income')} className="chart-income"/><path d={path('expense')} className="chart-expense"/>{points.map((p,i)=><text key={p.label} x={i*90+5} y={h} className="axis-label">{p.label}</text>)}</svg></div> }
function TransactionRows({transactions,categories,currency}:{transactions:Transaction[];categories:Category[];currency:string}) {return <div className="transaction-list">{transactions.length?transactions.map(t=>{const c=categories.find(x=>x.id===t.categoryId);return <div className="transaction-row" key={t.id}><span className="category-icon" style={{'--category':c?.color??'#90a39c'} as React.CSSProperties}>{c?.icon??'•'}</span><span className="transaction-title"><strong>{t.note||c?.name||'Transaction'}</strong><small>{c?.name} · {new Date(`${t.occurredAt}T12:00:00`).toLocaleDateString('en-IN',{day:'numeric',month:'short'})}</small></span><b className={t.kind==='income'?'positive':''}>{t.kind==='income'?'+':'−'}{money(t.amount,currency)}</b></div>}):<div className="empty-small">No transactions yet.</div>}</div>}
function PlanRows({plans,categories,currency}:{plans:Plan[];categories:Category[];currency:string}) {return <div className="plan-list">{plans.length?plans.map(p=>{const c=categories.find(x=>x.id===p.categoryId);return <div className="plan-row" key={p.id}><span className="plan-date"><strong>{new Date(`${p.nextDueDate}T12:00:00`).getDate()}</strong><small>{new Date(`${p.nextDueDate}T12:00:00`).toLocaleDateString('en-IN',{month:'short'}).toUpperCase()}</small></span><span className="transaction-title"><strong>{p.note||c?.name}</strong><small>{p.cadence==='once'?'One time':`Repeats ${p.cadence}`}</small></span><b>{money(p.amount,currency)}</b></div>}):<div className="empty-small">Nothing planned yet.</div>}</div>}
function TransactionTable({transactions,categories,currency,onDelete}:{transactions:Transaction[];categories:Category[];currency:string;onDelete:(id:string)=>void}) {return <div className="table-scroll"><table><thead><tr><th>DESCRIPTION</th><th>CATEGORY</th><th>DATE</th><th>TYPE</th><th>AMOUNT</th><th/></tr></thead><tbody>{transactions.map(t=>{const c=categories.find(x=>x.id===t.categoryId);return <tr key={t.id}><td><strong>{t.note||'Transaction'}</strong></td><td><span className="table-category"><i style={{background:c?.color}}/>{c?.name}</span></td><td>{new Date(`${t.occurredAt}T12:00:00`).toLocaleDateString('en-IN',{day:'numeric',month:'short',year:'numeric'})}</td><td><span className={`type-tag ${t.kind}`}>{t.kind}</span></td><td className={`amount-cell ${t.kind==='income'?'positive':''}`}>{t.kind==='income'?'+':'−'}{money(t.amount,currency)}</td><td><button className="icon-button delete-button" title="Remove transaction" onClick={()=>onDelete(t.id)}><Trash2 size={16}/></button></td></tr>})}</tbody></table>{!transactions.length&&<div className="empty-state">No transactions match this search.</div>}</div>}
function PlanTable({plans,categories,currency,onToggle,onDelete,onConvert}:{plans:Plan[];categories:Category[];currency:string;onToggle:(id:string)=>void;onDelete:(id:string)=>void;onConvert:(p:Plan)=>void}) {return <div className="table-scroll"><table><thead><tr><th>PLANNED ITEM</th><th>CATEGORY</th><th>CADENCE</th><th>NEXT DATE</th><th>AMOUNT</th><th>STATUS</th><th>ACTIONS</th></tr></thead><tbody>{plans.map(p=>{const c=categories.find(x=>x.id===p.categoryId);return <tr key={p.id} className={p.status==='paused'?'muted-row':''}><td><strong>{p.note||'Planned entry'}</strong></td><td><span className="table-category"><i style={{background:c?.color}}/>{c?.name}</span></td><td className="capitalize">{p.cadence}</td><td>{new Date(`${p.nextDueDate}T12:00:00`).toLocaleDateString('en-IN',{day:'numeric',month:'short',year:'numeric'})}</td><td className="amount-cell">{money(p.amount,currency)}</td><td><span className={`status-tag ${p.status}`}>{p.status}</span></td><td><div className="row-actions"><button className="mini-action" disabled={p.status!=='active'} onClick={()=>onConvert(p)} title="Log as actual"><Check size={15}/> {p.status==='completed'?'Logged':'Log'}</button><button className="icon-button delete-button" onClick={()=>onToggle(p.id)} title={p.status==='active'?'Pause':'Resume'}><Activity size={15}/></button><button className="icon-button delete-button" onClick={()=>onDelete(p.id)} title="Remove plan"><Trash2 size={15}/></button></div></td></tr>})}</tbody></table>{!plans.length&&<div className="empty-state">No planned entries yet. Add your first upcoming cost.</div>}</div>}
function EntryModal({type,initialKind,categories,currency,isCloudUser,onClose,onTransaction,onPlan,onCategory}:{type:'transaction'|'plan'|'category';initialKind:Kind;categories:Category[];currency:string;isCloudUser:boolean;onClose:()=>void;onTransaction:(t:Omit<Transaction,'id'>)=>void;onPlan:(p:Omit<Plan,'id'|'status'>)=>void;onCategory:(c:Omit<Category,'id'>)=>void}) {const [kind,setKind]=useState<Kind>(initialKind);const [amount,setAmount]=useState('');const [categoryId,setCategoryId]=useState(categories.find(c=>c.kind===initialKind)?.id??categories[0]?.id??'');const [note,setNote]=useState('');const [date,setDate]=useState(new Date().toISOString().slice(0,10));const [cadence,setCadence]=useState<Cadence>('monthly');const [name,setName]=useState('');const [cap,setCap]=useState('');const [formKind,setFormKind]=useState<Kind>('expense');const [error,setError]=useState('');const available=categories.filter(c=>c.kind===kind);const submit=(e:React.FormEvent)=>{e.preventDefault();if(!amount||Number(amount)<=0){setError('Enter an amount greater than zero.');return}const value=Math.round(Number(amount)*100);if(type==='transaction')onTransaction({accountId:'',categoryId,amount:value,kind,occurredAt:date,note});else if(type==='plan')onPlan({categoryId,amount:value,kind,cadence,nextDueDate:date,note});else onCategory({name:name.trim(),kind:formKind,color:formKind==='income'?'#347c68':['#6b8f85','#d49b63','#6e84b5','#bd7881','#68a58b'][categories.length%5],icon:formKind==='income'?'↙':'✳',monthlyCap:formKind==='expense'?Math.round(Number(cap||0)*100):0});};return <div className="modal-backdrop" onMouseDown={e=>{if(e.target===e.currentTarget)onClose()}}><form className="entry-modal" onSubmit={submit}><div className="modal-head"><div><div className="eyebrow">{type==='transaction'?'QUICK ENTRY':type==='plan'?'PLAN AHEAD':'PERSONALIZE'}</div><h2>{type==='transaction'?'Add a transaction':type==='plan'?'New planned entry':'Add a category'}</h2></div><button type="button" className="icon-button" onClick={onClose} aria-label="Close"><X size={19}/></button></div>{type!=='category'?<><div className="kind-toggle"><button type="button" className={kind==='expense'?'chosen':''} onClick={()=>{setKind('expense');setCategoryId(categories.find(c=>c.kind==='expense')?.id??'')}}>Expense</button><button type="button" className={kind==='income'?'chosen':''} onClick={()=>{setKind('income');setCategoryId(categories.find(c=>c.kind==='income')?.id??'')}}>Income</button></div><label className="field-label">Amount <div className="amount-input"><span>{new Intl.NumberFormat('en-IN',{style:'currency',currency,maximumFractionDigits:0}).formatToParts(0).find(x=>x.type==='currency')?.value}</span><input autoFocus type="number" min="0.01" step="0.01" inputMode="decimal" placeholder="0" value={amount} onChange={e=>setAmount(e.target.value)}/></div></label><div className="form-grid"><label className="field-label">Category<select value={categoryId} onChange={e=>setCategoryId(e.target.value)}>{available.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label><label className="field-label">{type==='plan'?'Next due date':'Date'}<input type="date" value={date} onChange={e=>setDate(e.target.value)}/></label></div>{type==='plan'&&<label className="field-label">Repeat<select value={cadence} onChange={e=>setCadence(e.target.value as Cadence)}><option value="weekly">Every week</option><option value="monthly">Every month</option><option value="yearly">Every year</option><option value="once">One time</option></select></label>}<label className="field-label">Note <input maxLength={70} placeholder={type==='plan'?'e.g. Electricity bill':'e.g. Coffee with a friend'} value={note} onChange={e=>setNote(e.target.value)}/></label></>:<><label className="field-label">Category name<input autoFocus maxLength={40} required placeholder="e.g. Travel" value={name} onChange={e=>setName(e.target.value)}/></label><div className="kind-toggle"><button type="button" className={formKind==='expense'?'chosen':''} onClick={()=>setFormKind('expense')}>Expense</button><button type="button" className={formKind==='income'?'chosen':''} onClick={()=>setFormKind('income')}>Income</button></div>{formKind==='expense'&&<label className="field-label">Monthly budget cap<input type="number" min="0" step="1" placeholder="No limit" value={cap} onChange={e=>setCap(e.target.value)}/></label>}</>}{error&&<div className="form-error">{error}</div>}<div className="modal-actions"><button type="button" className="secondary-button" onClick={onClose}>Cancel</button><button className="primary-button" type="submit">{type==='transaction'?'Save transaction':type==='plan'?'Add to plans':'Add category'}</button></div><div className="modal-local"><ShieldCheck size={14}/>{isCloudUser?'Syncs to your private account':'Saved privately on this device'}</div></form></div>}
function nextDate(value:string,cadence:Cadence) {const d=new Date(`${value}T12:00:00`);if(cadence==='weekly')d.setDate(d.getDate()+7);if(cadence==='monthly')d.setMonth(d.getMonth()+1);if(cadence==='yearly')d.setFullYear(d.getFullYear()+1);return d.toISOString().slice(0,10)}
function mergeForReconnect(cloud:State,local:State):State {
  const categoryByName = new Map(cloud.categories.map(category=>[`${category.kind}:${category.name.toLowerCase()}`,category]))
  const categoryIds = new Map<string,string>()
  const categories = [...cloud.categories]
  for (const category of local.categories) {
    const key = `${category.kind}:${category.name.toLowerCase()}`, existing = categoryByName.get(key)
    if (existing) categoryIds.set(category.id,existing.id)
    else { categoryByName.set(key,category); categoryIds.set(category.id,category.id); categories.push(category) }
  }
  const accountsByName = new Map(cloud.accounts.map(account=>[account.name.toLowerCase(),account]))
  const accountIds = new Map<string,string>()
  const accounts = [...cloud.accounts]
  for (const account of local.accounts) {
    const existing = accountsByName.get(account.name.toLowerCase())
    if (existing) accountIds.set(account.id,existing.id)
    else { accountsByName.set(account.name.toLowerCase(),account); accountIds.set(account.id,account.id); accounts.push(account) }
  }
  const combine = <T extends {id:string}>(remote:T[],offline:T[]) => [...new Map([...remote,...offline].map(item=>[item.id,item])).values()]
  const transactions = combine(cloud.transactions,local.transactions.map(transaction=>({...transaction,categoryId:categoryIds.get(transaction.categoryId)??transaction.categoryId,accountId:accountIds.get(transaction.accountId)??transaction.accountId})))
  const plans = combine(cloud.plans,local.plans.map(plan=>({...plan,categoryId:categoryIds.get(plan.categoryId)??plan.categoryId})))
  return { currency:local.currency, accounts, categories, transactions, plans }
}

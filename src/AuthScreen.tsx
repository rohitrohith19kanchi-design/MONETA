import { useState, type FormEvent } from 'react'
import { ArrowRight, ShieldCheck, Wallet } from 'lucide-react'
import { supabase } from './supabase'

export default function AuthScreen({ onLocal }: { onLocal: () => void }) {
  const [mode, setMode] = useState<'signin' | 'signup'>('signin')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (!supabase) return
    setBusy(true); setError(''); setMessage('')
    try {
      if (mode === 'signup') {
        const { data, error: authError } = await supabase.auth.signUp({ email: email.trim(), password })
        if (authError) throw authError
        setMessage(data.session ? 'Your account is ready.' : 'Check your email to confirm your account, then sign in.')
        if (!data.session) setMode('signin')
      } else {
        const { error: authError } = await supabase.auth.signInWithPassword({ email: email.trim(), password })
        if (authError) throw authError
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not connect to Supabase. Check the project settings and try again.')
    } finally { setBusy(false) }
  }

  return <main className="auth-page"><section className="auth-brand-panel"><div className="brand auth-brand"><span className="brand-mark">m</span><span>moneta</span></div><div className="auth-promise"><div className="auth-eyebrow">A CLEARER VIEW OF YOUR MONEY</div><h1>Make room for<br/>what matters.</h1><p>Track your spending, plan ahead, and see your money in perspective.</p><div className="auth-visual"><div className="auth-visual-top"><span>MONTHLY OVERVIEW</span><span>● ON TRACK</span></div><strong>₹ 42,680</strong><small>Available this month</small><div className="auth-bars"><i/><i/><i/><i/><i/><i/><i/><i/></div><div className="auth-visual-foot"><span>Income <b>₹85,000</b></span><span>Spent <b>₹42,320</b></span></div></div></div><small className="auth-footer">Private by design · Your data is protected by your account</small></section><section className="auth-form-panel"><form className="auth-form" onSubmit={submit}><div className="auth-mobile-brand"><span className="brand-mark">m</span><b>moneta</b></div><div className="auth-icon"><Wallet size={19}/></div><div className="auth-eyebrow">YOUR FINANCES, IN FOCUS</div><h2>{mode==='signin'?'Welcome back':'Create your account'}</h2><p className="auth-subtitle">{mode==='signin'?'Sign in to securely sync your finances across devices.':'Start with a private account for your money data.'}</p><label>Email address<input required type="email" autoComplete="email" value={email} onChange={e=>setEmail(e.target.value)} placeholder="you@example.com"/></label><label>Password<input required type="password" minLength={6} autoComplete={mode==='signin'?'current-password':'new-password'} value={password} onChange={e=>setPassword(e.target.value)} placeholder="At least 6 characters"/></label>{error&&<div className="auth-error">{error}</div>}{message&&<div className="auth-message">{message}</div>}<button className="primary-button auth-submit" disabled={busy}>{busy?'Please wait…':mode==='signin'?'Sign in':'Create account'} <ArrowRight size={15}/></button><div className="auth-switch">{mode==='signin'?"New to Moneta?":"Already have an account?"}<button type="button" onClick={()=>{setMode(mode==='signin'?'signup':'signin');setError('');setMessage('')}}>{mode==='signin'?'Create account':'Sign in'}</button></div><div className="auth-divider"><span/>or<span/></div><button type="button" className="local-mode-button" onClick={onLocal}>Use this device only</button><div className="auth-security"><ShieldCheck size={15}/> Protected by your Supabase account and private database policies.</div></form></section></main>
}

import { useEffect, useState } from 'react'
import { isSupabaseConfigured, supabase } from './lib/supabase'

function Auth({ onAuthenticated }) {
  const [mode, setMode] = useState('login')
  const [role, setRole] = useState('student')
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [studentCode, setStudentCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')

  useEffect(() => {
    let active = true
    if (!supabase) return undefined
    supabase.auth.getSession().then(async ({ data }) => {
      if (active && data.session) onAuthenticated(data.session)
    })
    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      if (active && session) onAuthenticated(session)
    })
    return () => { active = false; listener.subscription.unsubscribe() }
  }, [onAuthenticated])

  const submit = async (event) => {
    event.preventDefault()
    if (!supabase) return
    setBusy(true); setMessage('')
    try {
      if (role === 'admin' && mode === 'signup') throw new Error('Admin accounts cannot be created through public registration. Ask the project owner to authorize your account.')
      if (mode === 'signup') {
        const { data, error } = await supabase.auth.signUp({ email, password, options: { data: { full_name: name.trim() } } })
        if (error) throw error
        if (data.session) onAuthenticated(data.session)
        else setMessage('Registration successful. Verify your email, then sign in. Your NSS Student ID will appear in your profile.')
      } else {
        const { data, error } = await supabase.auth.signInWithPassword({ email, password })
        if (error) throw error
        const { data: profile, error: profileError } = await supabase.from('profiles').select('role,student_code,full_name').eq('id', data.user.id).single()
        if (profileError) throw profileError
        if (profile.role !== role) {
          await supabase.auth.signOut()
          throw new Error('This account does not have the selected role. Choose the correct login or contact the administrator.')
        }
        setStudentCode(profile.student_code || '')
        onAuthenticated(data.session)
      }
    } catch (error) { setMessage(error.message || 'Unable to authenticate. Please try again.') }
    finally { setBusy(false) }
  }

  if (!isSupabaseConfigured) return <main className="auth-shell"><section className="auth-card"><a className="auth-brand" href="/">NSS JEE CELL <small>IIT ROORKEE</small></a><h1>Authentication setup needed</h1><p>Connect your Supabase project before enabling Admin and Student accounts. Copy <code>.env.example</code> to <code>.env.local</code> and add your project URL and publishable key, then apply the latest SQL migration.</p></section></main>

  return <main className="auth-shell"><section className="auth-card">
    <a className="auth-brand" href="/">NSS JEE CELL <small>IIT ROORKEE</small></a>
    <p className="auth-eyebrow">YOUR PREPARATION, YOUR PACE</p><h1>{mode === 'login' ? 'Welcome back.' : 'Create your student account.'}</h1>
    <div className="auth-tabs"><button className={role === 'student' ? 'active' : ''} onClick={() => {setRole('student');setMessage('')}}>Student</button><button className={role === 'admin' ? 'active' : ''} onClick={() => {setRole('admin');setMode('login');setMessage('')}}>Admin</button></div>
    <form onSubmit={submit} className="auth-form">
      {mode === 'signup' && <label>Full name<input required value={name} onChange={e=>setName(e.target.value)} autoComplete="name" /></label>}
      <label>Email address<input required type="email" value={email} onChange={e=>setEmail(e.target.value)} autoComplete="email" /></label>
      <label>Password<input required type="password" minLength="8" value={password} onChange={e=>setPassword(e.target.value)} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} /></label>
      <button className="auth-submit" disabled={busy}>{busy ? 'Please wait…' : mode === 'login' ? `Sign in as ${role}` : 'Create student account'}</button>
    </form>
    {role === 'student' && <button className="auth-switch" onClick={()=>{setMode(mode==='login'?'signup':'login');setMessage('')}}>{mode === 'login' ? 'New student? Create an account' : 'Already registered? Sign in'}</button>}
    <button className="auth-back" onClick={()=>window.location.assign('/')}>← Back to home</button>
    {message && <p className="auth-message" role="status">{message}</p>}
    {studentCode && <p className="auth-message">Your NSS Student ID: <b>{studentCode}</b></p>}
  </section></main>
}
export default Auth

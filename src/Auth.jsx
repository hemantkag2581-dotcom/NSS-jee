import { useEffect, useState } from 'react'
import { isSupabaseConfigured, supabase } from './lib/supabase'

function Auth({ onAuthenticated }) {
  const [mode, setMode] = useState('login')
  const [role, setRole] = useState('student')
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [studentCode, setStudentCode] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')

  useEffect(() => {
    let active = true
    if (!supabase) return undefined
    supabase.auth.getSession().then(({ data }) => {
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
      if (role === 'admin' && mode === 'signup') throw new Error('Admin accounts are created only by the project owner.')
      if (mode === 'signup') {
        const { data, error } = await supabase.auth.signUp({
          email: email.trim().toLowerCase(),
          password,
          options: { data: { full_name: name.trim() } },
        })
        if (error) throw error
        if (data.session) onAuthenticated(data.session)
        else setMessage('Registration successful. Verify your email, then sign in once with your registered email to see your NSS Student ID. Use that ID for future logins.')
      } else if (role === 'student') {
        const { data, error } = await supabase.functions.invoke('student-login', {
          body: { studentCode: studentCode.trim().toUpperCase(), password },
        })
        if (error || data?.error) throw new Error(data?.error || error.message || 'Invalid Student ID or password.')
        const { data: sessionData, error: sessionError } = await supabase.auth.setSession(data.session)
        if (sessionError) throw sessionError
        const { data: profile, error: profileError } = await supabase.from('profiles').select('role').eq('id', sessionData.user.id).single()
        if (profileError || profile?.role !== 'student') {
          await supabase.auth.signOut()
          throw new Error('This account is not authorized for student access.')
        }
        onAuthenticated(sessionData.session)
      } else {
        const { data, error } = await supabase.auth.signInWithPassword({ email: email.trim().toLowerCase(), password })
        if (error) throw error
        const { data: profile, error: profileError } = await supabase.from('profiles').select('role').eq('id', data.user.id).single()
        if (profileError || profile?.role !== 'admin') {
          await supabase.auth.signOut()
          throw new Error('This account is not authorized as an administrator.')
        }
        onAuthenticated(data.session)
      }
    } catch (error) { setMessage(error.message || 'Unable to authenticate. Please try again.') }
    finally { setBusy(false) }
  }

  if (!isSupabaseConfigured) return <main className="auth-shell"><section className="auth-card"><a className="auth-brand" href="/">NSS JEE CELL <small>IIT ROORKEE</small></a><h1>Authentication setup needed</h1><p>Configure Supabase URL and publishable key in <code>.env.local</code>, then apply the SQL migrations and deploy the student-login Edge Function.</p></section></main>

  return <main className="auth-shell"><section className="auth-card">
    <a className="auth-brand" href="/">NSS JEE CELL <small>IIT ROORKEE</small></a>
    <p className="auth-eyebrow">YOUR PREPARATION, YOUR PACE</p><h1>{mode === 'login' ? 'Welcome back.' : 'Create your student account.'}</h1>
    <div className="auth-tabs"><button type="button" className={role === 'student' ? 'active' : ''} onClick={() => {setRole('student');setMode('login');setMessage('')}}>Student</button><button type="button" className={role === 'admin' ? 'active' : ''} onClick={() => {setRole('admin');setMode('login');setMessage('')}}>Admin</button></div>
    <form onSubmit={submit} className="auth-form">
      {mode === 'signup' && <label>Full name<input required value={name} onChange={e=>setName(e.target.value)} autoComplete="name" /></label>}
      {role === 'student' && mode === 'login'
        ? <label>NSS Student ID / first-login email<input required value={studentCode} onChange={e=>setStudentCode(e.target.value.toUpperCase())} placeholder="NSS26-00001 or registered email" autoCapitalize="characters" autoComplete="username" /></label>
        : <label>Email address<input required type="email" value={email} onChange={e=>setEmail(e.target.value)} autoComplete="email" /></label>}
      <label>Password<input required type="password" minLength="8" value={password} onChange={e=>setPassword(e.target.value)} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} /></label>
      <button className="auth-submit" disabled={busy}>{busy ? 'Please wait…' : mode === 'login' ? `Sign in as ${role}` : 'Create student account'}</button>
    </form>
    {role === 'student' && <button className="auth-switch" type="button" onClick={()=>{setMode(mode==='login'?'signup':'login');setMessage('')}}>{mode === 'login' ? 'New student? Create an account' : 'Already registered? Sign in'}</button>}
    <button className="auth-back" type="button" onClick={()=>window.location.assign('/')}>← Back to home</button>
    {message && <p className="auth-message" role="status">{message}</p>}
  </section></main>
}
export default Auth

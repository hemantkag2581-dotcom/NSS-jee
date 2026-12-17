import { useCallback, useEffect, useState } from 'react'
import './App.css'
import Exam from './Exam'
import Admin from './Admin'
import Auth from './Auth'
import { supabase } from './lib/supabase'
import { jeeMainPaper } from './jeeMain2025Paper'
import { jeeMain2026Paper } from './jeeMain2026Paper'

const tests = [
  { tag: 'JEE MAIN', title: 'JEE Main 2026 · 5 April · Shift 1', detail: 'Physics · Chemistry · Mathematics', time: '3 hours', questions: '75 questions', date: 'Available now', paper: jeeMain2026Paper, action: 'Attempt paper' },
  { tag: 'JEE MAIN', title: 'JEE Main 2025 · 28 January · Shift 1', detail: 'Physics · Chemistry · Mathematics', time: '3 hours', questions: '75 questions', date: 'Available now', paper: jeeMainPaper, action: 'Start practice test' },
  { tag: 'JEE ADVANCED', title: 'Concept Builder: Mechanics', detail: 'Physics · 2 papers', time: '3 hours', questions: '36 questions', date: 'Coming soon', paper: null, action: 'Get notified' },
]

function Arrow({ diagonal = false }) {
  return <span aria-hidden="true">{diagonal ? '↗' : '→'}</span>
}

function App() {
  const [menuOpen, setMenuOpen] = useState(false)
  const [examPaper, setExamPaper] = useState(null)
  const [adminOpen, setAdminOpen] = useState(false)
  const [authSession, setAuthSession] = useState(null)
  const [userProfile, setUserProfile] = useState(null)
  const [authRequired, setAuthRequired] = useState(false)

  const acceptSession = useCallback((session) => { setAuthSession(session); setAuthRequired(false) }, [])
  useEffect(() => {
    if (!supabase) return undefined
    let active = true
    supabase.auth.getSession().then(({ data }) => { if (active && data.session) setAuthSession(data.session) })
    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => { if (active) setAuthSession(session) })
    return () => { active = false; listener.subscription.unsubscribe() }
  }, [])
  useEffect(() => {
    let active = true
    if (!authSession || !supabase) { setUserProfile(null); return undefined }
    supabase.from('profiles').select('role,student_code,full_name').eq('id', authSession.user.id).single()
      .then(({data,error}) => { if (active) setUserProfile(error ? null : data) })
    return () => { active = false }
  }, [authSession])

  const signOut = async () => { if (supabase) await supabase.auth.signOut(); setAuthSession(null); setUserProfile(null); setAdminOpen(false); setAuthRequired(false) }

  const closeMenu = () => setMenuOpen(false)

  if (authRequired || (adminOpen && !authSession)) return <Auth onAuthenticated={acceptSession} />
  if (authSession && !userProfile) return <main className="auth-shell"><section className="auth-card"><h1>Loading your account…</h1><p>If this takes too long, check your Supabase profile setup or sign in again.</p><button className="auth-back" onClick={signOut}>Sign out</button></section></main>
  if (adminOpen && userProfile?.role === 'admin') return <Admin onExit={() => setAdminOpen(false)} />
  if (adminOpen && userProfile?.role !== 'admin') return <main className="auth-shell"><section className="auth-card"><h1>Admin access required</h1><p>This account is not authorized as an administrator.</p><button className="auth-submit" onClick={signOut}>Sign out</button></section></main>
  if (examPaper) return <Exam paper={examPaper} onExit={() => setExamPaper(null)} />

  return (
    <div className="site-shell">
      <div className="announcement"><span className="announcement-dot" /> Free JEE practice tests, built by students at IIT Roorkee <a href="#tests">Explore test series <Arrow /></a></div>

      <header className="header">
        <a className="brand" href="#home" aria-label="NSS JEE Cell home" onClick={closeMenu}>
          <span className="brand-mark"><span>N</span></span>
          <span className="brand-copy"><strong>NSS JEE CELL</strong><small>IIT ROORKEE</small></span>
        </a>
        <button className="menu-toggle" type="button" aria-label="Toggle navigation" aria-expanded={menuOpen} onClick={() => setMenuOpen(!menuOpen)}><span /><span /></button>
        <nav className={menuOpen ? 'nav nav-open' : 'nav'} aria-label="Main navigation">
          <a href="#tests" onClick={closeMenu}>Test Series</a>
          <a href="#how-it-works" onClick={closeMenu}>How it works</a>
          <a href="#mentorship" onClick={closeMenu}>Mentorship</a>
          <a href="#about" onClick={closeMenu}>About us</a>
          {authSession ? <button className="nav-admin" type="button" onClick={signOut}>{userProfile?.student_code ? `${userProfile.student_code} · ` : ''}Sign out</button> : <><button className="nav-admin" type="button" onClick={() => { closeMenu(); setAdminOpen(true) }}>Admin login</button><button className="nav-admin" type="button" onClick={() => { closeMenu(); setAuthRequired(true) }}>Student login</button></>}
          <a className="nav-cta" href="#tests" onClick={closeMenu}>Explore tests <Arrow diagonal /></a>
        </nav>
      </header>

      <main>
        <section className="hero section-wrap" id="home">
          <div className="hero-copy">
            <div className="eyebrow"><span className="eyebrow-line" /> YOUR NEXT CHAPTER STARTS HERE</div>
            <h1>Practice with purpose.<br /><em>Arrive prepared.</em></h1>
            <p className="hero-description">JEE Main and Advanced style mock tests, made by the NSS JEE Cell at IIT Roorkee to help you prepare with confidence.</p>
            <div className="hero-actions"><a className="button button-primary" href="#tests">Explore test series <Arrow /></a><a className="text-link" href="#how-it-works">See how it works <Arrow /></a></div>
            <div className="hero-proof"><div className="avatar-stack"><span>J</span><span>A</span><span>R</span><span>+</span></div><p><strong>Made for aspirants, by aspirants</strong><br />A student-led initiative from IIT Roorkee</p></div>
          </div>

          <div className="hero-art" aria-label="Preview of an online JEE mock test" role="img">
            <div className="art-orbit orbit-one" /><div className="art-orbit orbit-two" />
            <div className="art-spark spark-one">✳</div><div className="art-spark spark-two">✦</div>
            <div className="exam-card">
              <div className="exam-top"><div className="mini-brand"><span>N</span><b>NSS JEE CELL</b></div><span className="exam-tag">MOCK TEST 01</span></div>
              <div className="exam-rule" />
              <div className="exam-meta"><span>PHYSICS</span><span>QUESTION 07 / 30</span></div>
              <h3>A particle moves along a straight line with constant acceleration...</h3>
              <div className="formula">x(t) = 4t + 2t<sup>2</sup></div>
              <div className="answer-option selected"><span className="radio" /> 4 m/s<sup>2</sup><span className="option-check">✓</span></div>
              <div className="answer-option"><span className="radio" /> 2 m/s<sup>2</sup></div>
              <div className="exam-footer"><span><i className="timer-dot" /> 02:41:18</span><span className="mini-next">Next question&nbsp; →</span></div>
            </div>
            <div className="floating-score"><span className="score-icon">↗</span><span><b>Keep getting better</b><small>One question at a time</small></span></div>
            <div className="art-caption"><span className="caption-line" /> BUILT FOR THE BIG DAY</div>
          </div>
          <div className="hero-bottom"><span>01 / 03</span><span className="bottom-line" /><span>PREPARE WITH CONFIDENCE</span><span className="scroll-cue">SCROLL TO EXPLORE&nbsp; ↓</span></div>
        </section>

        <section className="trust-strip" aria-label="Platform highlights"><div><strong>JEE Main + Advanced</strong><span>Exam-style practice</span></div><i /><div><strong>Built at IIT Roorkee</strong><span>By NSS JEE Cell</span></div><i /><div><strong>Practice on your time</strong><span>Learn at your own pace</span></div><i /><div><strong>Every attempt counts</strong><span>Review and improve</span></div></section>

        <section className="tests-section section-wrap" id="tests">
          <div className="section-heading"><div><div className="eyebrow"><span className="eyebrow-line" /> YOUR PREPARATION, YOUR PACE</div><h2>Make every practice<br /><em>session count.</em></h2></div><p>Get comfortable with the exam format, challenge your concepts, and find out where to focus next.</p></div>
          <div className="test-grid">{tests.map((test, index) => <article className={`test-card ${test.paper ? '' : 'test-card-muted'}`} key={test.title}>
            <div className="test-card-top"><span className="test-tag">{test.tag}</span><span className={test.paper ? 'status status-live' : 'status'}><i />{test.date}</span></div>
            <div className="test-number">0{index + 1}</div><h3>{test.title}</h3><p>{test.detail}</p>
            <div className="test-card-meta"><span>◷ &nbsp;{test.time}</span><span>▤ &nbsp;{test.questions}</span></div>
            {test.paper ? <button className="test-link test-launch-link" onClick={() => { if (!authSession) setAuthRequired(true); else if (userProfile?.role === 'student') setExamPaper(test.paper); else setAuthRequired(true) }}>{test.action} <Arrow /></button> : <a className="test-link test-link-muted" href="#how-it-works">{test.action} <Arrow /></a>}
          </article>)}</div>
          <p className="test-note"><span>✳</span> More test series are on the way. Keep checking back for new practice sets.</p>
        </section>

        <section className="how-section" id="how-it-works"><div className="section-wrap how-inner">
          <div className="how-intro"><div className="eyebrow eyebrow-light"><span className="eyebrow-line" /> A BETTER WAY TO PRACTICE</div><h2>Know the format.<br /><em>Trust your prep.</em></h2><p>Our test experience is designed to feel familiar, so you can spend less time figuring out the interface and more time solving.</p><a className="button button-light" href="#tests">Find your first test <Arrow /></a></div>
          <div className="steps-list"><article><span className="step-index">01</span><div><h3>Choose a test</h3><p>Pick a JEE Main or Advanced style paper that fits your preparation.</p></div><span className="step-symbol">⌕</span></article><article><span className="step-index">02</span><div><h3>Attempt at your pace</h3><p>Navigate questions, mark for review, and track your time as you go.</p></div><span className="step-symbol">◷</span></article><article><span className="step-index">03</span><div><h3>Review and improve</h3><p>See your result and use every attempt to guide what you study next.</p></div><span className="step-symbol">↗</span></article></div>
        </div></section>

        <section className="mentorship-section section-wrap" id="mentorship"><div className="mentor-icon">✳</div><div><div className="eyebrow"><span className="eyebrow-line" /> YOU DON'T HAVE TO FIGURE IT OUT ALONE</div><h2>Guidance from someone<br />who's <em>been there.</em></h2><p>Explore mentorship opportunities and learning resources from NSS JEE Cell, IIT Roorkee.</p></div><a className="button button-outline" href="mailto:nssjeecell@iitr.ac.in?subject=JEE%20Mentorship%20Enquiry">Explore mentorship <Arrow diagonal /></a></section>

        <section className="about-section" id="about"><div className="section-wrap about-inner"><div><div className="eyebrow"><span className="eyebrow-line" /> ABOUT NSS JEE CELL</div><h2>Students helping<br /><em>students move forward.</em></h2></div><div className="about-copy"><p>NSS JEE Cell, IIT Roorkee works to make quality JEE preparation more accessible. This platform is a student-led effort to bring structured practice and useful guidance to aspirants.</p><a className="text-link" href="mailto:nssjeecell@iitr.ac.in">Get in touch <Arrow /></a></div></div></section>
      </main>

      <footer className="footer"><div className="section-wrap footer-inner"><a className="brand brand-footer" href="#home"><span className="brand-mark"><span>N</span></span><span className="brand-copy"><strong>NSS JEE CELL</strong><small>IIT ROORKEE</small></span></a><span className="footer-note">A student-led initiative for JEE aspirants.</span><div className="footer-links"><a href="#tests">Test series</a><a href="#mentorship">Mentorship</a><a href="#about">About</a></div><span className="copyright">© {new Date().getFullYear()} NSS JEE Cell</span></div></footer>
    </div>
  )
}

export default App

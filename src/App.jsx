import { useCallback, useEffect, useState } from 'react'
import './App.css'
import Exam from './Exam'
import Admin from './Admin'
import Auth, { LoginChoice } from './Auth'
import { supabase } from './lib/supabase'
import { jeeMainPaper } from './jeeMain2025Paper'
import { jeeMain2026Paper } from './jeeMain2026Paper'
import StudentResults from './StudentResults'
import ScheduledExam from './ScheduledExam'

const tests = [
  { key: 'jee-main-2026-apr-5-shift-1', tag: 'JEE MAIN', title: 'JEE Main 2026 · 5 April · Shift 1', detail: 'Physics · Chemistry · Mathematics', time: '3 hours', questions: '75 questions', date: 'Available now', paper: jeeMain2026Paper, action: 'Attempt paper' },
  { key: 'jee-main-2025-jan-28-shift-1', tag: 'JEE MAIN', title: 'JEE Main 2025 · 28 January · Shift 1', detail: 'Physics · Chemistry · Mathematics', time: '3 hours', questions: '75 questions', date: 'Available now', paper: jeeMainPaper, action: 'Start practice test' },
  { tag: 'JEE ADVANCED', title: 'Concept Builder: Mechanics', detail: 'Physics · 2 papers', time: '3 hours', questions: '36 questions', date: 'Coming soon', paper: null, action: 'Get notified' },
]
const defaultSiteContent = {
  gallery: { title: 'Moments from our work', description: 'Photos from NSS JEE Cell events and initiatives.', items: [] },
  about: { eyebrow: 'ABOUT NSS JEE CELL', heading: 'Students helping students move forward.', body: 'NSS JEE Cell, IIT Roorkee works to make quality JEE preparation more accessible. This platform is a student-led effort to bring structured practice and useful guidance to aspirants.', contact_email: 'nssjeecell@iitr.ac.in' },
  mentorship: { eyebrow: 'MENTORSHIP PROGRAMS', heading: 'Guidance from someone who has been there.', description: 'Register your interest in mentorship and learning resources from NSS JEE Cell.', program_details: 'Program details will be shared by NSS JEE Cell.', eligibility: 'Details will be shared by NSS JEE Cell.', schedule: 'Schedule will be shared by NSS JEE Cell.', registration_enabled: true },
}

function Arrow({ diagonal = false }) {
  return <span aria-hidden="true">{diagonal ? '↗' : '→'}</span>
}

function App() {
  const [menuOpen, setMenuOpen] = useState(false)
  const [exploreOpen, setExploreOpen] = useState(false)
  const [examPaper, setExamPaper] = useState(null)
  const [studentView, setStudentView] = useState('home')
  const [authSession, setAuthSession] = useState(null)
  const [userProfile, setUserProfile] = useState(null)
  const [authMode, setAuthMode] = useState(null)
  const [authLoading, setAuthLoading] = useState(true)
  const [scheduledTests, setScheduledTests] = useState([])
  const [chapterResources, setChapterResources] = useState([])
  const [siteContent, setSiteContent] = useState(defaultSiteContent)
  const [resourceSubject, setResourceSubject] = useState('All subjects')
  const [scheduledLoading, setScheduledLoading] = useState(false)
  const [scheduledExam, setScheduledExam] = useState(null)
  const [clockNow, setClockNow] = useState(Date.now())
  const [mentorshipForm, setMentorshipForm] = useState({ full_name: '', email: '', phone: '', class_level: '', message: '' })
  const [mentorshipBusy, setMentorshipBusy] = useState(false)
  const [mentorshipNotice, setMentorshipNotice] = useState('')

  const acceptSession = useCallback((session) => { setAuthSession(session); setAuthMode(null) }, [])
  useEffect(() => {
    if (!supabase) { setAuthLoading(false); return undefined }
    let active = true
    supabase.auth.getSession().then(({ data }) => { if (active) { if (data.session) setAuthSession(data.session); setAuthLoading(false) } })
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

  useEffect(() => {
    if (userProfile?.role !== 'student' || !supabase) { setScheduledTests([]); return undefined }
    let active = true
    setScheduledLoading(true)
    supabase.from('tests')
      .select('id,name,exam_type,paper,duration_minutes,question_count,total_marks,starts_at,entry_closes_at,ends_at,status')
      .eq('status', 'published')
      .not('starts_at', 'is', null)
      .order('starts_at', { ascending: true })
      .then(({ data, error }) => {
        if (!active) return
        if (error) console.error('Could not load scheduled tests:', error.message)
        setScheduledTests(error ? [] : data || [])
        setScheduledLoading(false)
      })
    return () => { active = false }
  }, [userProfile?.role])

  useEffect(() => {
    if (userProfile?.role !== 'student' || !supabase) { setChapterResources([]); return undefined }
    let active = true
    supabase.from('resources').select('id,subject,chapter,title,url').eq('is_published', true).order('subject').order('chapter').order('title')
      .then(({ data, error }) => { if (active) { if (error) console.error('Could not load chapter resources:', error.message); setChapterResources(error ? [] : data || []) } })
    return () => { active = false }
  }, [userProfile?.role])

  useEffect(() => {
    if (userProfile?.role !== 'student' || !supabase) { setSiteContent(defaultSiteContent); return undefined }
    let active = true
    supabase.from('site_content').select('content_key,content')
      .then(({ data, error }) => {
        if (!active) return
        if (error) { console.error('Could not load editable site content:', error.message); return }
        setSiteContent((current) => ({ ...current, ...(data || []).reduce((next, row) => ({ ...next, [row.content_key]: { ...current[row.content_key], ...(row.content || {}) } }), {}) }))
      })
    return () => { active = false }
  }, [userProfile?.role])

  useEffect(() => {
    const timer = window.setInterval(() => setClockNow(Date.now()), 15000)
    return () => window.clearInterval(timer)
  }, [])

  const signOut = async () => { if (supabase) await supabase.auth.signOut(); setAuthSession(null); setUserProfile(null); setAuthMode(null) }

  const submitMentorshipRegistration = async (event) => {
    event.preventDefault()
    if (!siteContent.mentorship.registration_enabled) { setMentorshipNotice('Mentorship registration is currently closed.'); return }
    if (!supabase) { setMentorshipNotice('Registration is temporarily unavailable.'); return }
    setMentorshipBusy(true); setMentorshipNotice('')
    const { error } = await supabase.from('mentorship_registrations').insert(mentorshipForm)
    if (error) setMentorshipNotice(`Could not submit registration: ${error.message}`)
    else { setMentorshipNotice('Registration received. The NSS JEE Cell team will follow up.'); setMentorshipForm({ full_name: '', email: '', phone: '', class_level: '', message: '' }) }
    setMentorshipBusy(false)
  }

  const closeMenu = () => setMenuOpen(false)
  const openExploreSection = (sectionId) => {
    setExploreOpen(true)
    setMenuOpen(false)
    window.requestAnimationFrame(() => document.getElementById(sectionId)?.scrollIntoView({ behavior: 'smooth', block: 'start' }))
  }

  if (authLoading) return <main className="auth-shell"><section className="auth-card"><h1>Loading NSS JEE Cell…</h1></section></main>
  if (authMode && !authSession) return <Auth role={authMode} onAuthenticated={acceptSession} onBack={() => setAuthMode(null)} />
  if (authSession && !userProfile) return <main className="auth-shell"><section className="auth-card"><h1>Loading your account…</h1><p>If this takes too long, check your Supabase profile setup or sign in again.</p><button className="auth-back" onClick={signOut}>Sign out</button></section></main>
  if (authSession && userProfile?.role === 'admin') return <Admin onExit={signOut} />
  if (!authSession) return <LoginChoice onSelect={setAuthMode} />
  if (authSession && userProfile?.role !== 'student') return <main className="auth-shell"><section className="auth-card"><h1>Account access unavailable</h1><p>This account does not have an allowed role.</p><button className="auth-submit" onClick={signOut}>Sign out</button></section></main>
  if (scheduledExam) return <ScheduledExam test={scheduledExam} studentId={authSession.user.id} onExit={() => setScheduledExam(null)} />
  if (examPaper) return <Exam paper={examPaper.paper} paperKey={examPaper.key} studentId={authSession.user.id} onExit={() => setExamPaper(null)} />
  if (studentView === 'results') return <StudentResults studentId={authSession.user.id} onBack={() => setStudentView('home')} />

  return (
    <div className="site-shell">
      <header className="header">
        <a className="brand" href="#gallery" aria-label="NSS JEE Cell home" onClick={closeMenu}>
          <span className="brand-mark"><span>N</span></span>
          <span className="brand-copy"><strong>NSS JEE CELL</strong><small>IIT ROORKEE</small></span>
        </a>
        <nav className="home-nav" aria-label="Main navigation"><a href="#gallery">Gallery</a><a href="#about">About us</a><a href="#mentorship">Mentorship</a></nav>
        <button className="site-menu-button" type="button" aria-expanded={menuOpen} onClick={() => setMenuOpen(!menuOpen)}><span aria-hidden="true">☰</span> Menu</button>
        {menuOpen && <><button className="site-menu-scrim" aria-label="Close menu" onClick={closeMenu} /><aside className="site-side-menu"><div className="site-side-menu-head"><b>Explore NSS JEE Cell</b><button type="button" onClick={closeMenu} aria-label="Close menu">×</button></div><button onClick={()=>{setExploreOpen(false);closeMenu()}}>Home</button><button onClick={()=>openExploreSection('tests')}>Test series</button><button onClick={()=>openExploreSection('question-bank')}>Question bank & resources</button><button onClick={()=>openExploreSection('initiatives')}>Initiatives</button><button onClick={()=>openExploreSection('team')}>Team</button><button onClick={()=>openExploreSection('how-it-works')}>How it works</button><hr /><button onClick={()=>{setStudentView('results');closeMenu()}}>My results</button><button onClick={signOut}>Sign out {userProfile?.student_code ? `· ${userProfile.student_code}` : ''}</button></aside></>}
      </header>

      <main>
        <section className="home-gallery section-wrap" id="gallery">
          <div className="home-section-heading"><div className="eyebrow"><span className="eyebrow-line" /> NSS JEE CELL · GALLERY</div><h1>{siteContent.gallery.title}</h1><p>{siteContent.gallery.description}</p></div>
          {(siteContent.gallery.items || []).length ? <div className="home-gallery-grid">{siteContent.gallery.items.map((item,index)=><figure key={`${item.image_url}-${index}`}><img src={item.image_url} alt={item.title || `NSS JEE Cell gallery photo ${index+1}`} /><figcaption>{item.title}</figcaption></figure>)}</div> : <div className="home-gallery-empty"><span>✳</span><b>Gallery photos are on the way</b><p>The NSS JEE Cell team will share event and initiative photos here.</p></div>}
        </section>

        <section className="about-section" id="about"><div className="section-wrap about-inner"><div><div className="eyebrow"><span className="eyebrow-line" /> {siteContent.about.eyebrow}</div><h2>{siteContent.about.heading}</h2></div><div className="about-copy"><p>{siteContent.about.body}</p><a className="text-link" href={`mailto:${siteContent.about.contact_email}`}>Get in touch <Arrow /></a></div></div></section>

        <section className="mentorship-section section-wrap" id="mentorship"><div className="mentor-icon">✳</div><div className="mentorship-copy"><div className="eyebrow"><span className="eyebrow-line" /> {siteContent.mentorship.eyebrow}</div><h2>{siteContent.mentorship.heading}</h2><p>{siteContent.mentorship.description}</p><div className="mentorship-program-details">{siteContent.mentorship.program_details&&<p>{siteContent.mentorship.program_details}</p>}{siteContent.mentorship.eligibility&&<p><b>Eligibility:</b> {siteContent.mentorship.eligibility}</p>}{siteContent.mentorship.schedule&&<p><b>Schedule:</b> {siteContent.mentorship.schedule}</p>}</div></div>{siteContent.mentorship.registration_enabled ? <form className="mentorship-registration" onSubmit={submitMentorshipRegistration}><label>Full name<input required maxLength="100" value={mentorshipForm.full_name} onChange={(e)=>setMentorshipForm({...mentorshipForm,full_name:e.target.value})} /></label><label>Email<input required type="email" maxLength="254" value={mentorshipForm.email} onChange={(e)=>setMentorshipForm({...mentorshipForm,email:e.target.value})} /></label><label>Phone (optional)<input type="tel" maxLength="30" value={mentorshipForm.phone} onChange={(e)=>setMentorshipForm({...mentorshipForm,phone:e.target.value})} /></label><label>Class / preparation level<input maxLength="80" value={mentorshipForm.class_level} onChange={(e)=>setMentorshipForm({...mentorshipForm,class_level:e.target.value})} placeholder="e.g. Class 12, Dropper" /></label><label className="mentorship-message">What guidance are you looking for?<textarea rows="3" maxLength="1000" value={mentorshipForm.message} onChange={(e)=>setMentorshipForm({...mentorshipForm,message:e.target.value})} /></label><button className="button button-outline" type="submit" disabled={mentorshipBusy}>{mentorshipBusy?'Submitting…':'Register interest'} <Arrow /></button>{mentorshipNotice&&<p className="mentorship-status" role="status">{mentorshipNotice}</p>}</form> : <div className="mentorship-closed">Registration is currently closed.{mentorshipNotice&&<p role="status">{mentorshipNotice}</p>}</div>}</section>

        <details className="explore-sections" open={exploreOpen}>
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
            {test.paper ? <button className="test-link test-launch-link" onClick={() => setExamPaper(test)}>{test.action} <Arrow /></button> : <a className="test-link test-link-muted" href="#how-it-works">{test.action} <Arrow /></a>}
          </article>)}</div>
          {(scheduledLoading || scheduledTests.length > 0) && <div className="scheduled-listing">
            <div className="scheduled-listing-heading"><div><div className="eyebrow"><span className="eyebrow-line" /> LIVE AND UPCOMING</div><h3>Scheduled exams</h3></div><span>Shared start time, admin-set entry cutoff, personal exam timer</span></div>
            {scheduledLoading && <p className="test-note">Loading scheduled exams…</p>}
            <div className="test-grid">{scheduledTests.map((test, index) => {
              const start = new Date(test.starts_at).getTime()
              const end = test.ends_at ? new Date(test.ends_at).getTime() : start + Number(test.duration_minutes) * 60000
              const isUpcoming = clockNow < start
              const isLive = clockNow >= start && clockNow < end
              const entryClose = test.entry_closes_at ? new Date(test.entry_closes_at).getTime() : start
              const acceptingEntries = clockNow >= start && clockNow < entryClose
              const dateLabel = isUpcoming ? `Opens ${new Date(test.starts_at).toLocaleString()}` : isLive ? acceptingEntries ? `Entry open until ${new Date(test.entry_closes_at).toLocaleString()}` : 'Entry closed · active exams continue' : 'Exam window closed'
              return <article className={`test-card ${isLive ? '' : 'test-card-muted'}`} key={test.id}>
                <div className="test-card-top"><span className="test-tag">{test.exam_type.toUpperCase()} · SCHEDULED</span><span className={`status ${isLive ? 'status-live' : ''}`}><i />{dateLabel}</span></div>
                <div className="test-number">S{String(index + 1).padStart(2, '0')}</div><h3>{test.name}</h3><p>{test.paper || 'Full paper'} · Starts {new Date(test.starts_at).toLocaleString()}{test.entry_closes_at ? ` · Entry until ${new Date(test.entry_closes_at).toLocaleString()}` : ''}</p>
                <div className="test-card-meta"><span>◷ &nbsp;{test.duration_minutes} minutes</span><span>▤ &nbsp;{test.question_count} questions · {test.total_marks} marks</span></div>
                <button className="test-link test-launch-link" disabled={!isLive} onClick={() => setScheduledExam(test)}>{isLive ? acceptingEntries ? 'Enter exam' : 'Resume / submit attempt' : isUpcoming ? 'Available at scheduled time' : 'Exam closed'} <Arrow /></button>
              </article>
            })}</div>
          </div>}
          <p className="test-note"><span>✳</span> More test series are on the way. Keep checking back for new practice sets.</p>
        </section>

        <section className="chapter-resources section-wrap" id="question-bank">
          <div className="section-heading"><div><div className="eyebrow"><span className="eyebrow-line" /> STUDY BY SUBJECT AND CHAPTER</div><h2>Question bank<br /><em>& resources.</em></h2></div><label className="resource-filter">Subject<select value={resourceSubject} onChange={(event)=>setResourceSubject(event.target.value)}><option>All subjects</option><option>Physics</option><option>Chemistry</option><option>Mathematics</option></select></label></div>
          {chapterResources.length ? <div className="chapter-resource-grid">{chapterResources.filter((resource)=>resourceSubject==='All subjects'||resource.subject===resourceSubject).map((resource)=><article className="chapter-resource-card" key={resource.id}><span>{resource.subject}</span><h3>{resource.chapter}</h3><a href={resource.url} target="_blank" rel="noopener noreferrer">{resource.title}<Arrow diagonal /></a></article>)}</div> : <div className="resource-empty">Chapter-wise resources shared by NSS JEE Cell will appear here.</div>}
        </section>

        <section className="initiatives-section" id="initiatives"><div className="section-wrap"><div className="eyebrow"><span className="eyebrow-line" /> NSS JEE CELL INITIATIVES</div><div className="section-heading"><div><h2>Preparation with<br /><em>a little more support.</em></h2></div><p>Practice tests, chapter resources and mentorship registration brought together in one place for JEE aspirants.</p></div><div className="initiative-grid"><article><span>01 · PRACTICE</span><h3>Exam-style mock tests</h3><p>Build familiarity with timed JEE Main and Advanced style exams.</p><a href="#tests">Browse tests <Arrow /></a></article><article><span>02 · LEARN</span><h3>Chapter resources</h3><p>Find subject and chapter links shared by NSS JEE Cell.</p><a href="#question-bank">Explore resources <Arrow /></a></article><article><span>03 · CONNECT</span><h3>Mentorship</h3><p>Register your interest in guidance from the NSS JEE Cell team.</p><a href="#mentorship">Learn about mentorship <Arrow /></a></article></div></div></section>

        <section className="team-section section-wrap" id="team"><div className="team-copy"><div className="eyebrow"><span className="eyebrow-line" /> THE PEOPLE BEHIND THE PLATFORM</div><h2>Built by the<br /><em>NSS JEE Cell.</em></h2><p>A student-led effort at IIT Roorkee to make structured JEE practice and guidance more accessible to aspirants.</p><a className="text-link" href="mailto:nssjeecell@iitr.ac.in">Contact the team <Arrow diagonal /></a></div></section>

        <section className="how-section" id="how-it-works"><div className="section-wrap how-inner">
          <div className="how-intro"><div className="eyebrow eyebrow-light"><span className="eyebrow-line" /> A BETTER WAY TO PRACTICE</div><h2>Know the format.<br /><em>Trust your prep.</em></h2><p>Our test experience is designed to feel familiar, so you can spend less time figuring out the interface and more time solving.</p><a className="button button-light" href="#tests">Find your first test <Arrow /></a></div>
          <div className="steps-list"><article><span className="step-index">01</span><div><h3>Choose a test</h3><p>Pick a JEE Main or Advanced style paper that fits your preparation.</p></div><span className="step-symbol">⌕</span></article><article><span className="step-index">02</span><div><h3>Attempt at your pace</h3><p>Navigate questions, mark for review, and track your time as you go.</p></div><span className="step-symbol">◷</span></article><article><span className="step-index">03</span><div><h3>Review and improve</h3><p>See your result and use every attempt to guide what you study next.</p></div><span className="step-symbol">↗</span></article></div>
        </div></section>

        <section className="mentorship-section section-wrap" id="mentorship-old" hidden><div className="mentor-icon">✳</div><div className="mentorship-copy"><div className="eyebrow">MENTORSHIP</div><h2>Guidance and mentorship.</h2></div></section>

        <section className="about-section" id="about-old" hidden><div className="section-wrap about-inner"><h2>About NSS JEE Cell</h2></div></section>
        </details>
      </main>

      <footer className="footer"><div className="section-wrap footer-inner"><a className="brand brand-footer" href="#gallery"><span className="brand-mark"><span>N</span></span><span className="brand-copy"><strong>NSS JEE CELL</strong><small>IIT ROORKEE</small></span></a><span className="footer-note">A student-led initiative for JEE aspirants.</span><div className="footer-links"><a href="#gallery">Gallery</a><a href="#about">About us</a><a href="#mentorship">Mentorship</a><button type="button" onClick={()=>setMenuOpen(true)}>Explore</button></div><span className="copyright">© {new Date().getFullYear()} NSS JEE Cell</span></div></footer>
    </div>
  )
}

export default App

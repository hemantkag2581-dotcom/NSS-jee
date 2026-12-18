import { useEffect, useMemo, useRef, useState } from 'react'
import { supabase } from './lib/supabase'
import './ScheduledExam.css'

function parseStoredAnswer(value) {
  if (value == null || value === '') return undefined
  try { return JSON.parse(value) } catch { return value }
}

function formatRemaining(seconds) {
  const safe = Math.max(0, seconds)
  return `${String(Math.floor(safe / 3600)).padStart(2,'0')}:${String(Math.floor((safe % 3600) / 60)).padStart(2,'0')}:${String(safe % 60).padStart(2,'0')}`
}

function ScheduledExam({ test, studentId, onExit }) {
  const [stage, setStage] = useState('instructions')
  const [liveTest, setLiveTest] = useState(test)
  const [questions, setQuestions] = useState([])
  const [attemptId, setAttemptId] = useState('')
  const [attemptStartedAt, setAttemptStartedAt] = useState(null)
  const [existingAttemptStatus, setExistingAttemptStatus] = useState(null)
  const [answers, setAnswers] = useState({})
  const [marked, setMarked] = useState({})
  const [index, setIndex] = useState(0)
  const [remaining, setRemaining] = useState(0)
  const [clockOffset, setClockOffset] = useState(0)
  const [clockNow, setClockNow] = useState(Date.now())
  const [isFullscreen, setIsFullscreen] = useState(Boolean(document.fullscreenElement))
  const [fullscreenWarning, setFullscreenWarning] = useState(false)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const [result, setResult] = useState(null)
  const [reviewIndex, setReviewIndex] = useState(null)
  const saveQueue = useRef(Promise.resolve())
  const submitting = useRef(false)
  const questionSnapshot = useRef([])

  const startTime = new Date(liveTest.starts_at).getTime()
  const entryClosesAt = liveTest.entry_closes_at ? new Date(liveTest.entry_closes_at).getTime() : startTime
  const endTime = liveTest.ends_at ? new Date(liveTest.ends_at).getTime() : startTime + Number(liveTest.duration_minutes) * 60000
  const attemptDeadline = attemptStartedAt
    ? Math.min(endTime, new Date(attemptStartedAt).getTime() + Number(liveTest.duration_minutes) * 60000)
    : endTime
  const current = questions[index]
  const answeredCount = questions.filter((question) => {
    const answer = answers[question.id]
    return answer !== undefined && answer !== '' && !(Array.isArray(answer) && answer.length === 0)
  }).length
  const openAt = liveTest.starts_at ? new Date(liveTest.starts_at).toLocaleString() : 'Available now'

  useEffect(() => {
    const syncFullscreen = () => setIsFullscreen(Boolean(document.fullscreenElement))
    document.addEventListener('fullscreenchange', syncFullscreen)
    return () => document.removeEventListener('fullscreenchange', syncFullscreen)
  }, [])

  useEffect(() => {
    if (stage !== 'result' || !document.fullscreenElement) return
    document.exitFullscreen?.().catch(() => {})
  }, [stage])

  useEffect(() => {
    if (stage !== 'instructions') return undefined
    let active = true
    if (supabase) supabase.rpc('get_server_time').then(({ data, error }) => {
      if (active && !error && data) setClockOffset(new Date(data).getTime() - Date.now())
    })
    if (supabase) supabase.from('attempts').select('id,status,started_at')
      .eq('test_id', test.id).eq('student_id', studentId)
      .order('started_at', { ascending: false }).limit(1).maybeSingle()
      .then(({ data }) => { if (active) setExistingAttemptStatus(data?.status || null) })
    const tick = window.setInterval(() => setClockNow(Date.now()), 1000)
    return () => { active = false; window.clearInterval(tick) }
  }, [stage, test.id, studentId])

  useEffect(() => {
    if (stage !== 'exam') return undefined
    let active = true
    const refreshLiveSettings = async () => {
      const [{ data: testData, error: testError }, { data: links, error: linkError }] = await Promise.all([
        supabase.from('tests').select('name,exam_type,starts_at,entry_closes_at,ends_at,duration_minutes,total_marks,status')
          .eq('id', test.id).maybeSingle(),
        supabase.from('test_questions')
          .select('position,question_id,question:questions!test_questions_question_id_fkey(id,subject,chapter,question_type,statement,options,image_url,passage,matrix_rows,marks,negative_marks,partial_marks,marking_scheme)')
          .eq('test_id', test.id).order('position'),
      ])
      if (!active) return
      if (!testError && testData) setLiveTest((previous) => ({ ...previous, ...testData }))
      if (!linkError && links) {
        const refreshed = links.map((link) => link.question).filter(Boolean)
        if (JSON.stringify(questionSnapshot.current) !== JSON.stringify(refreshed)) {
          questionSnapshot.current = refreshed
          setQuestions(refreshed)
          setNotice('The admin updated this test. The latest questions and settings are now loaded.')
          setIndex((currentIndex) => Math.min(currentIndex, Math.max(0, refreshed.length - 1)))
        }
      }
    }
    refreshLiveSettings()
    const timer = window.setInterval(refreshLiveSettings, 15000)
    return () => { active = false; window.clearInterval(timer) }
  }, [stage, test.id])

  useEffect(() => {
    if (stage !== 'exam' || result) return undefined
    const update = () => setRemaining(Math.max(0, Math.floor((attemptDeadline - (Date.now() + clockOffset)) / 1000)))
    update()
    const timer = window.setInterval(update, 1000)
    return () => window.clearInterval(timer)
  }, [stage, result, attemptDeadline, clockOffset])

  const persistResponse = (question, answer, isMarked = marked[question.id] || false) => {
    setAnswers((old) => ({ ...old, [question.id]: answer }))
    if (!attemptId) return Promise.resolve()
    const request = { attempt_id: attemptId, question_id: question.id, answer: answer === undefined ? null : JSON.stringify(answer), marked_for_review: isMarked }
    saveQueue.current = saveQueue.current.catch(() => {}).then(async () => {
      const { error } = await supabase.from('attempt_answers').upsert(request, { onConflict: 'attempt_id,question_id' })
      if (error) throw error
      setNotice('Answer saved')
    })
    saveQueue.current.catch((error) => setNotice(`Answer not saved: ${error.message}`))
    return saveQueue.current
  }

  const toggleMark = () => {
    if (!current) return
    const next = !marked[current.id]
    setMarked((old) => ({ ...old, [current.id]: next }))
    persistResponse(current, answers[current.id], next)
  }

  const startAttempt = async () => {
    if (!supabase) { setNotice('The database connection is not configured.'); return }
    if (!document.fullscreenElement && document.fullscreenEnabled && document.documentElement.requestFullscreen) {
      document.documentElement.requestFullscreen().catch(() => setFullscreenWarning(true))
    } else if (!document.fullscreenElement) setFullscreenWarning(true)
    setBusy(true); setNotice('Checking the scheduled start…')
    try {
      const { data: serverNow, error: clockError } = await supabase.rpc('get_server_time')
      if (clockError || !serverNow) throw new Error(clockError?.message || 'Could not read the test server time.')
      const offset = new Date(serverNow).getTime() - Date.now()
      setClockOffset(offset)
      const adjustedNow = Date.now() + offset
      if (adjustedNow < startTime) throw new Error(`This test opens at ${openAt}.`)
      const { data: existingAttempt, error: attemptLookupError } = await supabase
        .from('attempts').select('id,status,started_at').eq('test_id', test.id).eq('student_id', studentId)
        .order('started_at', { ascending: false }).limit(1).maybeSingle()
      if (attemptLookupError) throw new Error(`Could not check your current attempt: ${attemptLookupError.message}`)
      if (existingAttempt && existingAttempt.status !== 'in_progress') {
        throw new Error('You have already submitted this test. Only one submission is allowed per student.')
      }
      if (!existingAttempt && adjustedNow >= entryClosesAt) throw new Error('The entry window has closed. Ask the admin if you need more time to enter.')
      if (adjustedNow >= endTime && !existingAttempt) throw new Error('The scheduled test window has ended.')

      let activeAttempt = existingAttempt
      if (!activeAttempt) {
        const { data: created, error: createError } = await supabase.from('attempts')
          .insert({ test_id: test.id, student_id: studentId, status: 'in_progress' }).select('id,status,started_at').single()
        if (createError || !created) throw new Error(`Could not start the scheduled test: ${createError?.message || 'No attempt was created.'}`)
        activeAttempt = created
      }

      const personalDeadline = Math.min(endTime, new Date(activeAttempt.started_at).getTime() + Number(liveTest.duration_minutes) * 60000)
      setAttemptId(activeAttempt.id); setAttemptStartedAt(activeAttempt.started_at)
      if (adjustedNow >= personalDeadline) {
        const { data: submitted, error: submitError } = await supabase.rpc('submit_scheduled_test', { p_attempt_id: activeAttempt.id })
        if (submitError) throw new Error(`Your exam time is over. Could not submit saved answers: ${submitError.message}`)
        setResult(submitted); setStage('result'); setNotice('Your saved answers were submitted.'); return
      }

      setNotice('Loading the test paper…')
      const { data: links, error: questionError } = await supabase
        .from('test_questions')
        .select('position,question_id,question:questions!test_questions_question_id_fkey(id,subject,chapter,question_type,statement,options,image_url,passage,matrix_rows,marks,negative_marks,partial_marks,marking_scheme)')
        .eq('test_id', test.id)
        .order('position')
      if (questionError) throw new Error(`Could not load this test: ${questionError.message}`)
      const loaded = (links || []).map((link) => link.question).filter(Boolean)
      if (!loaded.length) throw new Error('This test has no available questions. Ask the admin to check its question order.')

      const { data: saved, error: savedError } = await supabase.from('attempt_answers')
        .select('question_id,answer,marked_for_review').eq('attempt_id', activeAttempt.id)
      if (savedError) throw new Error(`Could not restore saved answers: ${savedError.message}`)
      const answerMap = {}, markMap = {}
      ;(saved || []).forEach((row) => {
        const value = parseStoredAnswer(row.answer)
        if (value !== undefined) answerMap[row.question_id] = value
        if (row.marked_for_review) markMap[row.question_id] = true
      })
      questionSnapshot.current = loaded
      setQuestions(loaded); setAttemptId(activeAttempt.id); setAttemptStartedAt(activeAttempt.started_at); setAnswers(answerMap); setMarked(markMap)
      setRemaining(Math.max(0, Math.floor((personalDeadline - adjustedNow) / 1000)))
      setNotice('Your responses save automatically. The exam timer starts with your first attempt and cannot be reset.')
      setStage('exam')
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Could not start this test.')
    } finally { setBusy(false) }
  }

  const submitAttempt = async () => {
    if (submitting.current || !attemptId) return
    submitting.current = true; setBusy(true); setNotice('Saving final answers and calculating your score…')
    try {
      await saveQueue.current
      const { data, error } = await supabase.rpc('submit_scheduled_test', { p_attempt_id: attemptId })
      if (error) throw new Error(error.message)
      setResult(data); setStage('result'); setNotice('Test submitted and result saved.')
    } catch (error) {
      submitting.current = false
      setNotice(error instanceof Error ? `Could not submit: ${error.message}` : 'Could not submit the test.')
    } finally { setBusy(false) }
  }
  const submitRef = useRef(submitAttempt)
  submitRef.current = submitAttempt
  useEffect(() => {
    if (stage === 'exam' && remaining === 0 && !result && attemptId) submitRef.current()
  }, [stage, remaining, result, attemptId])

  const questionsBySubject = useMemo(() => {
    const groups = new Map()
    questions.forEach((question, questionIndex) => groups.set(question.subject, [...(groups.get(question.subject) || []), questionIndex]))
    return [...groups.entries()]
  }, [questions])
  const options = Array.isArray(current?.options) ? current.options.map((option, optionIndex) => typeof option === 'string' ? { key: String.fromCharCode(65 + optionIndex), text: option } : option) : []
  const multiple = ['Multiple Correct','Paragraph Multiple Correct'].includes(current?.question_type)
  const single = ['Single Correct','Paragraph Single Correct'].includes(current?.question_type)

  if (stage === 'instructions') return <main className="scheduled-page"><section className="scheduled-card scheduled-instructions">
    <button className="scheduled-back" onClick={onExit}>← Back to tests</button><span className="scheduled-eyebrow">SCHEDULED NSS JEE TEST</span><h1>{liveTest.name}</h1>
    <div className="scheduled-facts"><span><b>Opens</b>{openAt}</span><span><b>Last entry</b>{liveTest.entry_closes_at ? new Date(liveTest.entry_closes_at).toLocaleString() : 'At the start'}</span><span><b>Exam duration</b>{liveTest.duration_minutes} minutes from your first entry</span><span><b>Questions / maximum score</b>{liveTest.question_count || test.question_count || '—'} / {liveTest.total_marks}</span></div>
    <p>All students share the same scheduled deadline. If you join late, the timer shows only the time remaining.</p>
    {notice && <div className="scheduled-notice" role="status">{notice}</div>}
    {existingAttemptStatus && existingAttemptStatus !== 'in_progress' && <div className="scheduled-notice">You have already submitted this test. Each student gets one submission.</div>}
    <button className="scheduled-primary" disabled={busy || clockNow + clockOffset < startTime || (clockNow + clockOffset >= entryClosesAt && existingAttemptStatus !== 'in_progress') || (existingAttemptStatus && existingAttemptStatus !== 'in_progress')} onClick={startAttempt}>{busy ? 'Preparing test…' : existingAttemptStatus && existingAttemptStatus !== 'in_progress' ? 'Already submitted' : clockNow + clockOffset < startTime ? 'Test has not opened yet' : clockNow + clockOffset >= entryClosesAt && existingAttemptStatus !== 'in_progress' ? 'Entry window closed' : existingAttemptStatus === 'in_progress' ? 'Resume your test' : 'Start scheduled test'}</button>
  </section></main>

  if (stage === 'exam') return <main className="scheduled-page scheduled-page-exam"><section className="scheduled-exam-shell">
    <header className="scheduled-exam-header"><div><span className="scheduled-eyebrow">{liveTest.exam_type} · SCHEDULED TEST</span><h1>{liveTest.name}</h1></div><div className="scheduled-exam-controls"><div className="scheduled-clock"><small>TIME LEFT</small><b>{formatRemaining(remaining)}</b></div><button className="scheduled-fullscreen-toggle" onClick={async () => { try { if (document.fullscreenElement) await document.exitFullscreen(); else await document.documentElement.requestFullscreen(); setFullscreenWarning(false) } catch { setFullscreenWarning(true) }}} aria-pressed={isFullscreen}>{isFullscreen ? 'Exit full screen' : '⛶ Full screen'}</button></div></header>
    {fullscreenWarning && <div className="scheduled-fullscreen-warning" role="status">Fullscreen was blocked by your browser. Use the fullscreen button or press F11.</div>}
    <div className="scheduled-exam-body"><nav className="scheduled-palette"><div><b>Question palette</b><span>{answeredCount} / {questions.length} answered</span></div>{questionsBySubject.map(([subject, indexes]) => <section key={subject}><h3>{subject}</h3><div>{indexes.map((qIndex) => { const q = questions[qIndex]; const answered = answers[q.id] !== undefined && answers[q.id] !== '' && !(Array.isArray(answers[q.id]) && !answers[q.id].length); return <button key={q.id} className={`${answered ? 'is-answered' : ''} ${marked[q.id] ? 'is-marked' : ''} ${index === qIndex ? 'is-current' : ''}`} onClick={() => setIndex(qIndex)} aria-label={`Question ${qIndex + 1}${answered ? ', answered' : ''}${marked[q.id] ? ', marked for review' : ''}`}>{qIndex + 1}</button> })}</div></section>)}</nav>
      {current && <article className="scheduled-question"><header><span>Question {index + 1} of {questions.length} · {current.subject} · {current.question_type}</span><span>+{current.marks} / −{current.negative_marks}</span></header>
        {current.passage && <div className="scheduled-passage"><b>Common passage</b><p>{current.passage}</p></div>}
        <p className="scheduled-statement">{current.statement}</p>{current.image_url && <img className="scheduled-diagram" src={current.image_url} alt={`Diagram for question ${index + 1}`} />}
        {current.matrix_rows && <pre className="scheduled-matrix">{current.matrix_rows}</pre>}
        {single && <div className="scheduled-options">{options.map((option) => <button key={option.key} className={answers[current.id] === option.key ? 'selected' : ''} onClick={() => persistResponse(current, option.key)}><i>{option.key}</i><span>{option.text}</span></button>)}</div>}
        {multiple && <div className="scheduled-options">{options.map((option) => { const selected = Array.isArray(answers[current.id]) ? answers[current.id].includes(option.key) : false; return <button key={option.key} className={selected ? 'selected' : ''} onClick={() => persistResponse(current, selected ? answers[current.id].filter((key) => key !== option.key) : [...(answers[current.id] || []), option.key])}><i>{selected ? '✓' : option.key}</i><span>{option.text}</span></button> })}</div>}
        {!single && !multiple && <label className="scheduled-response">{current.question_type === 'Matrix Match' ? 'Enter your matching' : 'Enter your numerical answer'}<input value={answers[current.id] ?? ''} onChange={(event) => persistResponse(current, event.target.value)} /></label>}
        <footer><button onClick={() => setIndex((value) => Math.max(0, value - 1))} disabled={index === 0}>Previous</button><button className={marked[current.id] ? 'marked-button' : ''} onClick={toggleMark}>{marked[current.id] ? 'Marked for review' : 'Mark for review'}</button><button onClick={() => persistResponse(current, undefined)}>Clear response</button><button className="scheduled-primary" onClick={() => setIndex((value) => Math.min(questions.length - 1, value + 1))} disabled={index === questions.length - 1}>Save & next</button></footer>
        {notice && <small className="scheduled-save-status" role="status">{notice}</small>}
      </article>}
    </div>
    <div className="scheduled-submit-row"><span>{remaining > 0 ? 'The test will auto-submit at the common deadline.' : 'Time is up; submitting your saved answers…'}</span><button onClick={submitAttempt} disabled={busy}>{busy ? 'Submitting…' : 'Submit test'}</button></div>
  </section></main>

  if (stage === 'result') return <main className="scheduled-page"><section className="scheduled-card scheduled-results">
    <span className="scheduled-eyebrow">TEST COMPLETE</span><h1>{liveTest.name}</h1>
    <div className="scheduled-score"><span>Your score</span><b>{result?.resultStats?.score ?? 0} <small>/ {result?.resultStats?.maximumScore ?? liveTest.total_marks}</small></b></div>
    <div className="scheduled-facts"><span><b>Positive marks</b>+{result?.resultStats?.positiveMarks ?? 0}</span><span><b>Negative marks</b>−{result?.resultStats?.negativeMarks ?? 0}</span><span><b>Correct</b>{result?.resultStats?.correct ?? 0}</span><span><b>Incorrect / unanswered</b>{result?.resultStats?.incorrect ?? 0} / {result?.resultStats?.unattempted ?? 0}</span></div>
    {result?.rank && <div className="scheduled-rank">Rank <b>#{result.rank.rank_position}</b> of {result.rank.participant_count} students</div>}
    {result?.questionResults?.length > 0 && <div className="scheduled-review"><h2>Question review</h2>{result.questionResults.map((item, i) => <article key={item.questionId}><button onClick={() => setReviewIndex(reviewIndex === i ? null : i)}>Q{i + 1} · {item.status} · {item.awardedMarks} marks</button>{reviewIndex === i && <div><p>{questions.find((q) => q.id === item.questionId)?.statement}</p><p>Your answer: {Array.isArray(item.answer) ? item.answer.join(', ') : item.answer ?? 'Not answered'}</p><p>Correct answer: {item.correctAnswers?.join(', ') || item.correctAnswer || item.matrixAnswers || '—'}</p>{item.solution && <p>Solution: {item.solution}</p>}</div>}</article>)}</div>}
    <button className="scheduled-primary" onClick={onExit}>Back to tests</button>
  </section></main>

  return null
}

export default ScheduledExam

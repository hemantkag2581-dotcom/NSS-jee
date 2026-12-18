import { useEffect, useMemo, useRef, useState } from 'react'
import './Exam.css'
import { jeeMainPaper } from './jeeMain2025Paper'
import ExamResults from './ExamResults'
import { supabase } from './lib/supabase'

function isQuestionResponseCorrect(question, response) {
  if (response === undefined || response === '') return false
  const responseText = String(response).trim()
  if (question.type === 'mcq') return question.acceptedOptionIndexes.includes(response)
  if (question.correctValueRule === 'nonnegative-integer') return /^(0|[1-9]\d*)$/.test(responseText)
  return question.acceptedValues?.includes(responseText) ?? responseText === String(question.correctValue)
}

function Exam({ onExit, paper = jeeMainPaper, paperKey = 'jee-main-2025-jan-28-shift-1', studentId }) {
  const sectionNames = paper.sections.map((section) => section.name)
  const sectionShort = sectionNames.map((name) => name.replace(/ \((MCQ|Numerical)\)$/, ''))
  const sectionSizes = paper.sections.map((section) => section.questions.length)
  const missingPdfPages = new Set(paper.missingPdfPages || (paper.pdfUrl === '/jee-main-2025-jan-28-shift-1.pdf' ? [3, 10, 56] : []))
  const [stage, setStage] = useState('instructions')
  const [instructionAccepted, setInstructionAccepted] = useState(false)
  const [section, setSection] = useState(0)
  const [question, setQuestion] = useState(0)
  const [answers, setAnswers] = useState({})
  const [reviews, setReviews] = useState(new Set())
  const [visited, setVisited] = useState(new Set(['0-0']))
  const [secondsLeft, setSecondsLeft] = useState(paper.durationSeconds)
  const [showSubmit, setShowSubmit] = useState(false)
  const [submitted, setSubmitted] = useState(false)
  const [saveStatus, setSaveStatus] = useState('')
  const [rankInfo, setRankInfo] = useState(null)
  const [saveRetry, setSaveRetry] = useState(0)
  const resultSaved = useRef(false)

  useEffect(() => {
    if (stage !== 'exam' || submitted) return undefined
    const timer = window.setInterval(() => setSecondsLeft((seconds) => Math.max(0, seconds - 1)), 1000)
    return () => window.clearInterval(timer)
  }, [stage, submitted])

  useEffect(() => {
    if (stage === 'exam' && secondsLeft === 0 && !submitted) {
      setShowSubmit(false)
      setSubmitted(true)
    }
  }, [stage, secondsLeft, submitted])

  const key = `${section}-${question}`
  const current = paper.sections[section]?.questions[question]
  const answeredCount = Object.keys(answers).length
  const reviewCount = reviews.size
  const answeredReviewCount = Array.from(reviews).filter((reviewKey) => answers[reviewKey] !== undefined).length
  const notVisitedCount = sectionSizes.reduce((sum, size, sectionIndex) => sum + Array.from({ length: size }, (_, index) => !visited.has(`${sectionIndex}-${index}`)).filter(Boolean).length, 0)
  const timeLabel = `${String(Math.floor(secondsLeft / 3600)).padStart(2, '0')}:${String(Math.floor((secondsLeft % 3600) / 60)).padStart(2, '0')}:${String(secondsLeft % 60).padStart(2, '0')}`

  const resultStats = useMemo(() => {
    const attempted = Object.values(answers).filter((response) => response !== undefined && response !== '').length
    const result = { score: 0, correct: 0, incorrect: 0, attempted, unattempted: 0, excluded: 0, maximumScore: paper.totalMarks, bySubject: {} }
    if (paper.hasAnswerKey === false) { result.unattempted = paper.questionCount - attempted; return result }
    paper.sections.forEach((testSection, sectionIndex) => {
      result.bySubject[testSection.subject] ??= { score: 0, correct: 0, incorrect: 0, unattempted: 0 }
      testSection.questions.forEach((testQuestion, questionIndex) => {
        if (testQuestion.unavailable) { result.excluded += 1; return }
        const response = answers[`${sectionIndex}-${questionIndex}`]
        const subject = result.bySubject[testSection.subject]
        if (response === undefined || response === '') {
          result.unattempted += 1
          subject.unattempted += 1
          return
        }
        const correct = isQuestionResponseCorrect(testQuestion, response)
        if (correct) {
          result.score += 4
          result.correct += 1
          subject.score += 4
          subject.correct += 1
        } else {
          result.score -= 1
          result.incorrect += 1
          subject.score -= 1
          subject.incorrect += 1
        }
      })
    })
    result.maximumScore = (paper.questionCount - result.excluded) * 4
    return result
  }, [answers, paper])

  useEffect(() => {
    if (!submitted || resultSaved.current) return
    resultSaved.current = true
    if (!supabase || !studentId) {
      setSaveStatus('Result history needs a signed-in student account and Supabase connection.')
      return
    }
    const save = async () => {
      try {
        setSaveStatus('Saving your result and calculating rank…')
        const positiveMarks = resultStats.correct * 4
        const negativeMarks = resultStats.incorrect
        const { error } = await supabase.from('student_test_results').insert({
          student_id: studentId,
          test_key: paperKey,
          test_title: paper.title,
          score: resultStats.score,
          maximum_score: resultStats.maximumScore,
          positive_marks: positiveMarks,
          negative_marks: negativeMarks,
          correct_count: resultStats.correct,
          incorrect_count: resultStats.incorrect,
          unattempted_count: resultStats.unattempted,
          result_data: { answers, resultStats },
        })
        if (error) {
          setSaveStatus(`Could not save result: ${error.message}`)
          console.error('Unable to save student result:', error.message)
          return
        }
        const { data: rankData, error: rankError } = await supabase.rpc('get_my_test_rank', { p_test_key: paperKey })
        if (rankError || !rankData?.[0]) {
          setSaveStatus('Result saved. Rank is not available yet.')
          return
        }
        setRankInfo(rankData[0])
        setSaveStatus('Result saved to your history.')
      } catch (error) {
        setSaveStatus(`Could not save result: ${error instanceof Error ? error.message : String(error)}`)
        console.error('Unable to save student result:', error instanceof Error ? error.message : error)
      }
    }
    save()
  }, [submitted, studentId, paperKey, paper, resultStats, answers, saveRetry])

  const retrySave = () => {
    resultSaved.current = false
    setSaveRetry((value) => value + 1)
  }

  const goTo = (nextSection, nextQuestion) => {
    setSection(nextSection)
    setQuestion(nextQuestion)
    setVisited((previous) => new Set(previous).add(`${nextSection}-${nextQuestion}`))
  }

  const updateAnswer = (value) => setAnswers((previous) => ({ ...previous, [key]: value }))
  const addNumericCharacter = (character) => {
    const currentValue = String(answers[key] ?? '')
    if (character === '.' && currentValue.includes('.')) return
    updateAnswer(currentValue + character)
  }
  const removeNumericCharacter = () => updateAnswer(String(answers[key] ?? '').slice(0, -1))
  const clearAnswer = () => setAnswers((previous) => {
    const next = { ...previous }
    delete next[key]
    return next
  })

  const toggleReview = () => setReviews((previous) => {
    const next = new Set(previous)
    next.has(key) ? next.delete(key) : next.add(key)
    return next
  })

  const nextQuestion = () => {
    if (question + 1 < sectionSizes[section]) goTo(section, question + 1)
    else if (section + 1 < sectionSizes.length) goTo(section + 1, 0)
  }
  const statusOf = (sectionIndex, questionIndex) => {
    const statusKey = `${sectionIndex}-${questionIndex}`
    if (reviews.has(statusKey) && answers[statusKey] !== undefined) return 'answered-review'
    if (reviews.has(statusKey)) return 'review'
    if (answers[statusKey] !== undefined) return 'answered'
    if (visited.has(statusKey)) return 'unanswered'
    return 'not-visited'
  }

  const submit = () => {
    setShowSubmit(false)
    setSubmitted(true)
  }
  const startExam = async () => {
    try {
      if (document.fullscreenEnabled && !document.fullscreenElement) await document.documentElement.requestFullscreen()
    } catch {
      // Continue in the app viewport if the browser blocks fullscreen.
    }
    setStage('exam')
  }
  const leaveExam = () => {
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {})
    onExit()
  }

  if (stage === 'instructions' || stage === 'confirm') {
    return <div className="exam-instructions-page">
      <header className="instructions-header"><div className="exam-title-block"><div className="exam-logo">N</div><div><strong>NSS JEE CELL</strong><span>IIT ROORKEE · MOCK EXAM</span></div></div><button className="exit-button" onClick={leaveExam}>Exit test</button></header>
      <main className="instructions-card">
        <span className="instructions-eyebrow">PLEASE READ BEFORE YOU BEGIN</span>
        <h1>Test day instructions</h1>
        <p className="instructions-lead">Take a moment to understand the test format and controls before starting {paper.title}.</p>
        <div className="instruction-summary"><div><b>{String(Math.floor(paper.durationSeconds / 3600)).padStart(2, '0')}:{String(Math.floor((paper.durationSeconds % 3600) / 60)).padStart(2, '0')} hours</b><span>Test duration</span></div><div><b>{paper.questionCount} questions</b><span>Full pattern · 25 per subject</span></div><div><b>{paper.totalMarks} marks</b><span>Maximum score{paper.excludedQuestionCount ? ` · ${paper.excludedQuestionCount} incomplete question excluded` : ''}</span></div></div>
        <ol className="instruction-list">
          <li><b>Question pattern</b><span>Physics, Chemistry and Mathematics each have Section A (20 MCQs) and Section B (5 numerical value questions). All available questions are compulsory.</span></li>
          {paper.excludedQuestionCount > 0 && <li><b>Incomplete source question</b><span>{paper.excludedQuestionCount} question has missing content in the supplied PDF, so it is disabled and removed from the score.</span></li>}
          <li><b>{paper.hasAnswerKey === false ? 'Scoring' : 'Marking scheme'}</b><span>{paper.hasAnswerKey === false ? 'Responses are recorded for practice only. Scoring is disabled because this paper has no verified answer key.' : 'Each correct answer gets +4 marks. Each incorrect answer gets −1 mark. An unanswered question gets 0 marks. Negative marking applies in both sections.'}</span></li>
          <li><b>Answering questions</b><span>Choose an option by clicking it with your mouse. For numerical questions, use only the on-screen keypad. Use the question palette to move between questions.</span></li>
          <li><b>Review and submission</b><span>Use “Mark for Review &amp; Next” to revisit a question later. Submit the test when you are ready; you will be asked to confirm once more.</span></li>
        </ol>
        <label className="instruction-check"><input type="checkbox" checked={instructionAccepted} onChange={(event) => setInstructionAccepted(event.target.checked)} /><span>I have read the instructions and will abide by them.</span></label>
        <div className="instruction-actions"><button className="instruction-cancel" onClick={leaveExam}>Go back</button><button className="instruction-continue" disabled={!instructionAccepted} onClick={() => setStage('confirm')}>Continue to test <span>→</span></button></div>
      </main>
      {stage === 'confirm' && <div className="submit-overlay"><div className="submit-dialog start-confirm-dialog" role="dialog" aria-modal="true" aria-labelledby="start-confirm-title"><span className="dialog-icon">?</span><h2 id="start-confirm-title">Are you sure you’re ready?</h2><p>Once you start, the 3-hour timer will begin. You can’t pause the timer during the test.</p><div className="dialog-actions"><button onClick={() => setStage('instructions')}>Review instructions</button><button onClick={startExam}>Yes, start test</button></div></div></div>}
    </div>
  }

  return (
    <div className="exam-page">
      <header className="exam-header">
        <div className="exam-header-tools"><button type="button">♿ <span>Accessibility</span></button><button type="button">⊕ <span>Screen Magnifier</span></button></div>
      </header>

      <main className="exam-workspace">
        <section className="exam-main-column">
          <div className="exam-paper-badge-row"><span className="exam-paper-badge">{paper.title}</span><span className="pattern-note">NTA question paper · {paper.questionCount} questions · {paper.totalMarks} marks{paper.hasAnswerKey === false ? ' · attempt only (no verified key)' : ''}</span></div>
          <div className="exam-sections-row"><strong>Sections</strong><span className="exam-clock">Time Left : <b>{timeLabel}</b></span></div>
          <div className="exam-subject-tabs" role="tablist" aria-label="Question sections" onKeyDown={(event) => { if (event.key.startsWith('Arrow')) event.preventDefault() }}>
            {sectionNames.map((name, index) => <button key={name} role="tab" aria-selected={section === index} className={section === index ? 'exam-tab active' : 'exam-tab'} onClick={() => goTo(index, 0)}><span>{name}</span><small>{sectionSizes[index]} Q</small></button>)}
          </div>
          <div className="exam-question-toolbar"><span>Question Type: <b>{section % 2 === 0 ? 'Multiple Choice' : 'Numerical Value'}</b></span><span>Marks for correct answer: <b className="positive-marks">+4</b> &nbsp;|&nbsp; Negative Marks: <b className="negative-marks">1</b></span></div>

          <div className="exam-question-card">
            <div className="exam-question-heading"><span>Question No. {question + 1}</span><span className="question-down-icon">↓</span></div>
            <div className="exam-question-content">
              <div className="question-subject-select">{sectionShort[section]} ({section % 2 === 0 ? 'MCQ' : 'Numerical'}) (Maximum Marks: {paper.sections[section].questions.filter((item) => !item.unavailable).length * 4})<span>⌄</span></div>
              <div className="paper-source-meta">Question {current.sourceQuestionNumber ?? question + 1}</div>
              {(missingPdfPages.has(current.pdfPage) || current.unavailable) && <div className="paper-missing-note">{current.missingNote || 'This page is blank in the supplied PDF. The question itself is missing from this copy.'}</div>}
              {current.text && <p className="question-prompt">{current.text}</p>}
              {current.image && <img className="question-figure" src={current.image} alt={`Diagram for question ${current.sourceQuestionNumber ?? question + 1}`} />}
              {current.type === 'mcq' && !current.unavailable ? (
                <div className={`answer-list paper-answer-list ${current.optionLayout === 'stacked' ? 'paper-answer-list-stacked' : ''}`} role="radiogroup" aria-label="Choose an answer">
                  {(current.options?.length ? current.options : ['A', 'B', 'C', 'D'].map((key) => ({ key, text: `Option ${key}` }))).map((option, index) => (
                    <button key={option.key} tabIndex={-1} className={`answer-choice ${answers[key] === index ? 'answer-selected' : ''}`} role="radio" aria-checked={answers[key] === index} onKeyDown={(event) => { if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Enter', ' '].includes(event.key)) event.preventDefault() }} onClick={() => updateAnswer(index)}>
                      <span className="choice-radio" /><span className="answer-choice-label"><b>{option.key}.</b> {option.text}</span>
                    </button>
                  ))}
                </div>
              ) : current.type === 'numeric' ? (
                <div className="numeric-answer">
                  <label htmlFor="numeric-response">Enter your answer</label>
                  <input id="numeric-response" type="text" inputMode="none" readOnly value={answers[key] ?? ''} placeholder="Use the keypad below" />
                  <div className="numeric-keypad" aria-label="Numerical answer keypad">{['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0'].map((digit) => <button type="button" key={digit} onClick={() => addNumericCharacter(digit)}>{digit === '.' ? 'Point ·' : digit}</button>)}<button type="button" className="keypad-backspace" onClick={removeNumericCharacter} aria-label="Backspace">⌫</button><button type="button" className="keypad-clear" onClick={clearAnswer}>Clear</button></div>
                </div>
              ) : null}

            </div>
          </div>

          <div className="exam-action-bar"><button className={`review-button ${reviews.has(key) ? 'review-on' : ''}`} onClick={() => { toggleReview(); nextQuestion() }}><span>◉</span>{reviews.has(key) ? 'Remove review mark' : 'Mark for Review & Next'}</button><button className="clear-button" onClick={clearAnswer}>Clear Response</button><div className="action-spacer" /><button className="save-next-button" onClick={nextQuestion}>Save & Next</button></div>
        </section>

        <aside className="exam-sidebar">
          <div className="sidebar-candidate"><div className="large-avatar">A</div><div><b>JEE Aspirant</b><span>Candidate ID: DEMO-001</span></div><button className="exit-test-small" onClick={leaveExam}>Exit</button></div>
          <div className="status-legend"><h2>Question status</h2><div className="legend-grid"><span><i className="legend-icon answered-icon">{answeredCount}</i> Answered <b>{answeredCount}</b></span><span><i className="legend-icon unanswered-icon">{visited.size - answeredCount}</i> Not Answered <b>{visited.size - answeredCount}</b></span><span><i className="legend-icon notvisited-icon">{notVisitedCount}</i> Not Visited <b>{notVisitedCount}</b></span><span><i className="legend-icon review-icon">{reviewCount}</i> Marked for Review <b>{reviewCount}</b></span></div><div className="legend-foot"><i className="legend-icon answered-review-icon">{answeredReviewCount}</i> Answered &amp; Marked for Review (will be evaluated)</div></div>
          <div className="palette-header"><span>{sectionShort[section]} ({section % 2 === 0 ? 'MCQ' : 'Numerical'})</span><small>Choose a Question</small></div>
          <div className="question-palette" onKeyDown={(event) => { if (event.key.startsWith('Arrow')) event.preventDefault() }}>{Array.from({ length: sectionSizes[section] }, (_, index) => <button key={index} className={`palette-question ${statusOf(section, index)} ${question === index ? 'current-question' : ''}`} onClick={() => goTo(section, index)} aria-label={`Question ${index + 1}, ${statusOf(section, index)}`}>{index + 1}</button>)}</div>
          <div className="sidebar-progress"><span>Overall progress</span><b>{answeredCount} / {paper.questionCount} answered</b><div className="progress-track"><i style={{ width: `${Math.min(100, (answeredCount / paper.questionCount) * 100)}%` }} /></div></div>
          <button className="submit-test-button" onClick={() => setShowSubmit(true)}>Submit Test <span>→</span></button>
        </aside>
      </main>

      {showSubmit && <div className="submit-overlay" role="presentation"><div className="submit-dialog" role="dialog" aria-modal="true" aria-labelledby="submit-title"><button className="dialog-close" onClick={() => setShowSubmit(false)} aria-label="Close">×</button><span className="dialog-icon">?</span><h2 id="submit-title">Submit your test?</h2><p>You have answered {answeredCount} questions. You can still return to the paper before submitting.</p><div className="dialog-stats"><span><b>{answeredCount}</b> Answered</span><span><b>{resultStats.unattempted}</b> Remaining</span></div><div className="dialog-actions"><button onClick={() => setShowSubmit(false)}>Review test</button><button onClick={submit}>Submit test</button></div></div></div>}
      {submitted && <ExamResults paper={paper} answers={answers} resultStats={resultStats} rankInfo={rankInfo} saveStatus={saveStatus} onRetrySave={retrySave} onExit={leaveExam} />}
    </div>
  )
}

export default Exam

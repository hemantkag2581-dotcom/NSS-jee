import { useEffect, useRef, useState } from 'react'
import './ExamResults.css'

function isCorrect(question, response) {
  if (response === undefined || response === '') return false
  const responseText = String(response).trim()
  if (question.type === 'mcq') return question.acceptedOptionIndexes.includes(response)
  if (question.correctValueRule === 'nonnegative-integer') return /^(0|[1-9]\d*)$/.test(responseText)
  return question.acceptedValues?.includes(responseText) ?? responseText === String(question.correctValue)
}

function answerLabel(question) {
  if (question.unavailable) return 'Unavailable · excluded'
  if (question.type === 'mcq') return question.acceptedOptionIndexes.map((index) => question.options[index]?.key).filter(Boolean).join(', ') || 'Key not available'
  if (question.correctValueRule === 'nonnegative-integer') return 'Any non-negative integer (NTA final key)'
  return (question.acceptedValues || [question.correctValue]).filter((value) => value !== undefined && value !== null).join(' or ') || 'Key not available'
}

function statusFor(question, response, hasAnswerKey) {
  if (question.unavailable) return 'Excluded'
  if (response === undefined || response === '') return 'Unanswered'
  if (!hasAnswerKey) return 'Answered'
  return isCorrect(question, response) ? 'Correct' : 'Incorrect'
}

function sectionStats(section, sectionIndex, answers, hasAnswerKey) {
  return section.questions.reduce((stats, question, questionIndex) => {
    if (question.unavailable) {
      stats.excluded += 1
      return stats
    }
    const response = answers[`${sectionIndex}-${questionIndex}`]
    if (response === undefined || response === '') {
      stats.unanswered += 1
    } else if (!hasAnswerKey) {
      stats.answered += 1
    } else if (isCorrect(question, response)) {
      stats.correct += 1
      stats.score += 4
    } else {
      stats.incorrect += 1
      stats.score -= 1
    }
    return stats
  }, { score: 0, correct: 0, incorrect: 0, unanswered: 0, answered: 0, excluded: 0 })
}

function ExamResults({ paper, answers, resultStats, rankInfo = null, saveStatus = '', onRetrySave, onExit }) {
  const hasAnswerKey = paper.hasAnswerKey !== false
  const [view, setView] = useState(hasAnswerKey ? 'prompt' : 'questions')
  const [selectedQuestionKey, setSelectedQuestionKey] = useState(null)
  const questionDetailRef = useRef(null)
  const selectedQuestion = selectedQuestionKey === null ? null : (() => {
    const [sectionIndex, questionIndex] = selectedQuestionKey.split('-').map(Number)
    const section = paper.sections[sectionIndex]
    const question = section?.questions[questionIndex]
    return question ? { section, sectionIndex, question, questionIndex } : null
  })()

  useEffect(() => {
    if (selectedQuestionKey) questionDetailRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }, [selectedQuestionKey])

  if (view === 'prompt') {
    return <div className="submit-overlay result-overlay">
      <section className="submit-dialog result-dialog result-choice-dialog" role="dialog" aria-modal="true" aria-labelledby="result-choice-title">
        <span className="result-check">?</span>
        <span className="result-eyebrow">PRACTICE SESSION COMPLETE</span>
        <h2 id="result-choice-title">Would you like to see your score?</h2>
        <p>Your score, positive and negative marks, and subject-wise question review are ready.</p>
        {saveStatus && <p className="result-save-status" role="status">{saveStatus}</p>}
        {saveStatus.startsWith('Could not save result:') && <button className="result-retry-save" onClick={onRetrySave}>Retry saving result</button>}
        <div className="result-choice-actions">
          <button className="result-primary-button" onClick={() => setView('score')}>Yes, show my score</button>
          <button className="result-secondary-button" onClick={() => setView('questions')}>Review questions first</button>
        </div>
        <button className="result-exit-button" onClick={onExit}>Back to home</button>
      </section>
    </div>
  }

  const positiveMarks = resultStats.correct * 4
  const negativeMarks = resultStats.incorrect

  return <div className="submit-overlay result-overlay">
    <section className="submit-dialog result-dialog result-browser-dialog" role="dialog" aria-modal="true" aria-labelledby="result-title">
      <header className="result-page-header">
        <div>
          <span className="result-eyebrow">PRACTICE SESSION COMPLETE</span>
          <h2 id="result-title">{view === 'score' ? 'Your score' : 'Question review'}</h2>
          <p>{view === 'score' ? 'Review the score, then open any question below to see its full text and answer.' : 'Questions are grouped by subject and section. Choose one to open its full text and answers.'}</p>
        </div>
        <button className="result-close-button" onClick={onExit}>×</button>
      </header>

      {view === 'score' && <>
        <div className="result-total-card">
          <span>Total score</span>
          <strong>{resultStats.score}<small> / {resultStats.maximumScore}</small></strong>
          <span>{resultStats.correct} correct · {resultStats.incorrect} incorrect · {resultStats.unattempted} unanswered{resultStats.excluded ? ` · ${resultStats.excluded} excluded` : ''}</span>
        </div>
        {saveStatus && <div className="result-save-status" role="status">{saveStatus}</div>}
        {saveStatus.startsWith('Could not save result:') && <button className="result-retry-save" onClick={onRetrySave}>Retry saving result</button>}
        {rankInfo && <div className="result-rank-summary"><span>Your best rank among test takers</span><b>#{rankInfo.rank_position}</b><small>of {rankInfo.participant_count} students · best score {rankInfo.best_score}</small></div>}
        <div className="result-mark-breakdown">
          <article className="positive-result-mark"><span>Positive marks</span><b>+{positiveMarks}</b><small>{resultStats.correct} × 4</small></article>
          <article className="negative-result-mark"><span>Negative marks</span><b>{negativeMarks ? `−${negativeMarks}` : '0'}</b><small>{resultStats.incorrect} × 1</small></article>
          <article className="net-result-mark"><span>Final score</span><b>{resultStats.score}</b><small>positive − negative</small></article>
        </div>
        <div className="result-subject-summary">
          {Object.entries(resultStats.bySubject).map(([subject, stats]) => <article key={subject}>
            <b>{subject}</b><strong>{stats.score} marks</strong>
            <small>{stats.correct} correct · {stats.incorrect} incorrect · {stats.unattempted} unanswered</small>
          </article>)}
        </div>
      </>}

      <div className="result-question-browser">
        <div className="result-question-browser-heading">
          <div><h3>Questions by subject and section</h3><p>Click a question to open its full text and answer options.</p></div>
          {hasAnswerKey && <button className="result-view-switch" onClick={() => setView(view === 'score' ? 'questions' : 'score')}>{view === 'score' ? 'Hide score' : 'Show score'}</button>}
        </div>

        {selectedQuestion && <article ref={questionDetailRef} className="result-question-detail" aria-live="polite">
          <header><div><span>{selectedQuestion.section.subject} · {selectedQuestion.section.type === 'mcq' ? 'Section A · Multiple Choice' : 'Section B · Numerical'}</span><h4>Question {selectedQuestion.question.sourceQuestionNumber ?? selectedQuestion.questionIndex + 1}</h4></div><button onClick={() => setSelectedQuestionKey(null)}>Back to question list</button></header>
          {selectedQuestion.question.unavailable ? <p className="result-unavailable-note">{selectedQuestion.question.missingNote || 'This question is incomplete in the supplied paper and was excluded from scoring.'}</p> : <>
            {selectedQuestion.question.text && <p className="result-question-prompt">{selectedQuestion.question.text}</p>}
            {selectedQuestion.question.image && <img className="result-question-image" src={selectedQuestion.question.image} alt={`Question ${selectedQuestion.question.sourceQuestionNumber} diagram`} />}
            {selectedQuestion.question.type === 'mcq' ? <div className={`result-question-options ${selectedQuestion.question.optionLayout === 'stacked' ? 'result-question-options-stacked' : ''}`}>
              {selectedQuestion.question.options.map((option, optionIndex) => {
                const isAnswer = selectedQuestion.question.acceptedOptionIndexes.includes(optionIndex)
                const isResponse = answers[`${selectedQuestion.sectionIndex}-${selectedQuestion.questionIndex}`] === optionIndex
                return <div className={`result-question-option ${isAnswer ? 'is-answer' : ''} ${isResponse ? 'is-response' : ''}`} key={option.key}>
                  <span className="result-option-key">{option.key}.</span><span>{option.text}</span>
                  <small>{isResponse ? 'Your answer' : ''}{isResponse && isAnswer ? ' · ' : ''}{isAnswer ? 'Correct answer' : ''}</small>
                </div>
              })}
            </div> : <div className="result-numeric-answers"><span>Your answer <b>{answers[`${selectedQuestion.sectionIndex}-${selectedQuestion.questionIndex}`] ?? 'Not answered'}</b></span><span>Accepted answer <b>{answerLabel(selectedQuestion.question)}</b></span></div>}
            <p className={`result-question-status status-${statusFor(selectedQuestion.question, answers[`${selectedQuestion.sectionIndex}-${selectedQuestion.questionIndex}`], hasAnswerKey).toLowerCase()}`}>
              {statusFor(selectedQuestion.question, answers[`${selectedQuestion.sectionIndex}-${selectedQuestion.questionIndex}`], hasAnswerKey)}
              {hasAnswerKey && !selectedQuestion.question.unavailable && ` · ${isCorrect(selectedQuestion.question, answers[`${selectedQuestion.sectionIndex}-${selectedQuestion.questionIndex}`]) ? '+4 marks' : answers[`${selectedQuestion.sectionIndex}-${selectedQuestion.questionIndex}`] === undefined ? '0 marks' : '−1 mark'}`}
            </p>
          </>}
        </article>}

        <div className="result-section-list">
          {paper.sections.map((section, sectionIndex) => {
            const stats = sectionStats(section, sectionIndex, answers, hasAnswerKey)
            const sectionLabel = section.type === 'mcq' ? 'Section A · Multiple Choice' : 'Section B · Numerical'
            return <section className="result-section-group" key={section.name}>
              <header><div><span>{section.subject}</span><h4>{sectionLabel}</h4></div><small>{hasAnswerKey ? `${stats.score} marks · ${stats.correct} correct · ${stats.incorrect} incorrect` : `${stats.answered} answered · ${stats.unanswered} unanswered`}{stats.excluded ? ` · ${stats.excluded} excluded` : ''}</small></header>
              <div className="result-question-list">
                {section.questions.map((question, questionIndex) => {
                  const response = answers[`${sectionIndex}-${questionIndex}`]
                  const status = statusFor(question, response, hasAnswerKey)
                  const marks = !hasAnswerKey || question.unavailable || response === undefined || response === '' ? 0 : isCorrect(question, response) ? 4 : -1
                  const itemKey = `${sectionIndex}-${questionIndex}`
                  return <button type="button" className={`result-question-row result-row-${status.toLowerCase()} ${selectedQuestionKey === itemKey ? 'is-open' : ''}`} key={question.id} onClick={() => setSelectedQuestionKey(itemKey)}>
                    <b>Q{question.sourceQuestionNumber ?? questionIndex + 1}</b><span>{status}</span><small>{hasAnswerKey && !question.unavailable ? `${marks > 0 ? '+' : ''}${marks} marks` : question.unavailable ? 'Not scored' : ''}</small><span className="result-row-chevron">›</span>
                  </button>
                })}
              </div>
            </section>
          })}
        </div>
      </div>
      <footer className="result-page-footer"><button onClick={onExit}>Back to home</button></footer>
    </section>
  </div>
}

export default ExamResults

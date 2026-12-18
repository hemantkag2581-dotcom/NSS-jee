import { useCallback, useEffect, useState } from 'react'
import './StudentResults.css'
import ExamResults from './ExamResults'
import { jeeMainPaper } from './jeeMain2025Paper'
import { jeeMain2026Paper } from './jeeMain2026Paper'
import { supabase } from './lib/supabase'
import { downloadXlsx } from './lib/exportXlsx'

const papers = {
  'jee-main-2025-jan-28-shift-1': jeeMainPaper,
  'jee-main-2026-apr-5-shift-1': jeeMain2026Paper,
}

function StudentResults({ studentId, onBack }) {
  const [results, setResults] = useState([])
  const [ranks, setRanks] = useState({})
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [selected, setSelected] = useState(null)
  const [selectedScheduled, setSelectedScheduled] = useState(null)

  const loadResults = useCallback(async () => {
    setLoading(true)
    setError('')
    const { data, error: queryError } = await supabase
      .from('student_test_results')
      .select('id,test_key,test_title,score,maximum_score,positive_marks,negative_marks,correct_count,incorrect_count,unattempted_count,result_data,completed_at')
      .eq('student_id', studentId)
      .order('completed_at', { ascending: false })
    if (queryError) {
      setError(`Could not load your results: ${queryError.message}`)
      setLoading(false)
      return
    }

    const rows = data || []
    setResults(rows)
    const testKeys = [...new Set(rows.map((row) => row.test_key))]
    const rankEntries = await Promise.all(testKeys.map(async (testKey) => {
      const { data: rankData, error: rankError } = await supabase.rpc('get_my_test_rank', { p_test_key: testKey })
      return [testKey, rankError ? null : rankData?.[0] || null]
    }))
    setRanks(Object.fromEntries(rankEntries))
    setLoading(false)
  }, [studentId])

  useEffect(() => { loadResults() }, [loadResults])

  const showResultReview = (result) => {
    if (papers[result.test_key]) setSelected({ ...result, detail: result.result_data?.resultStats || {} })
    else setSelectedScheduled(result)
  }
  const exportResultsCsv = () => {
    const cell = (value) => `"${String(value ?? '').replaceAll('"', '""')}"`
    const rows = [['Test','Completed','Score','Maximum score','Positive marks','Negative marks','Correct','Incorrect','Unanswered','Rank','Participants']]
    results.forEach((result) => {
      const rank = ranks[result.test_key]
      rows.push([result.test_title,new Date(result.completed_at).toLocaleString(),result.score,result.maximum_score,result.positive_marks,result.negative_marks,result.correct_count,result.incorrect_count,result.unattempted_count,rank?.rank_position ?? '',rank?.participant_count ?? ''])
    })
    const url = URL.createObjectURL(new Blob([rows.map((row)=>row.map(cell).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'}))
    const anchor = document.createElement('a'); anchor.href=url; anchor.download='nss-jee-my-results.csv'; anchor.click(); URL.revokeObjectURL(url)
  }
  const exportResultsExcel = () => {
    const rows = [['Test','Completed','Score','Maximum score','Positive marks','Negative marks','Correct','Incorrect','Unanswered','Rank','Participants','Subject breakdown']]
    results.forEach((result) => {
      const rank = ranks[result.test_key]
      const subjects = Object.entries(result.result_data?.resultStats?.bySubject || {}).map(([name, stats]) => `${name}: ${stats.score} marks (${stats.correct} correct, ${stats.incorrect} incorrect, ${stats.unattempted} unanswered)`).join(' | ')
      rows.push([result.test_title,new Date(result.completed_at).toLocaleString(),Number(result.score),Number(result.maximum_score),Number(result.positive_marks),Number(result.negative_marks),result.correct_count,result.incorrect_count,result.unattempted_count,rank?.rank_position ?? '',rank?.participant_count ?? '',subjects])
    })
    downloadXlsx('nss-jee-my-results.xlsx', rows, 'My Results')
  }

  if (selectedScheduled) {
    const questionResults = selectedScheduled.result_data?.questionResults || []
    const showValue = (value) => Array.isArray(value) ? value.join(', ') : value && typeof value === 'object' ? JSON.stringify(value) : value ?? 'Not answered'
    return <main className="saved-review-page"><section className="saved-review-shell"><button className="saved-review-back" onClick={() => setSelectedScheduled(null)}>← Back to results</button><span className="student-results-eyebrow">SAVED EXAM REVIEW</span><h1>{selectedScheduled.test_title}</h1><p className="saved-review-score">Score: <b>{selectedScheduled.score} / {selectedScheduled.maximum_score}</b></p><div className="saved-review-questions">{questionResults.map((item, index) => { const question = item.question || {}; const options = Array.isArray(question.options) ? question.options : []; return <details key={item.questionId}><summary>Question {index + 1} · {item.subject} · {item.status} · {item.awardedMarks} marks</summary><div className="saved-review-question-content">{question.passage&&<blockquote>{question.passage}</blockquote>}<p className="saved-review-statement">{question.statement || 'Question text was not saved for this attempt.'}</p>{question.image_url&&<img src={question.image_url} alt={`Question ${index+1} diagram`} />}{question.matrix_rows&&<pre>{question.matrix_rows}</pre>}{options.length>0&&<ol type="A">{options.map((option,i)=><li key={i}>{typeof option==='string'?option:option.text||option.value||JSON.stringify(option)}</li>)}</ol>}<p><b>Your answer:</b> {showValue(item.answer)}</p><p><b>Correct answer:</b> {showValue(item.correctAnswers||item.correctAnswer||item.matrixAnswers)}</p>{question.solution&&<p><b>Solution:</b> {question.solution}</p>}</div></details>})}</div></section></main>
  }

  return <main className="student-results-page">
    <header className="student-results-header">
      <a className="student-results-brand" href="#home"><span>N</span><b>NSS JEE CELL</b><small>IIT ROORKEE</small></a>
      <button type="button" onClick={onBack}>← Back to tests</button>
    </header>
    <section className="student-results-content">
      <div className="student-results-intro"><span className="student-results-eyebrow">YOUR PRACTICE HISTORY</span><h1>Results corner</h1><p>See how you did in each test and compare your best score with other students who attempted it.</p>{results.length>0&&<div className="student-results-export"><button type="button" onClick={exportResultsCsv}>Download CSV</button><button type="button" onClick={exportResultsExcel}>Download Excel</button><button type="button" onClick={()=>window.print()}>Print / Save PDF</button></div>}</div>
      {loading ? <div className="student-results-empty">Loading your results…</div> : error ? <div className="student-results-empty"><p>{error}</p><button onClick={loadResults}>Try again</button></div> : results.length === 0 ? <div className="student-results-empty"><b>No completed tests yet</b><p>Your score, subject breakdown, and rank will appear here after your first test.</p><button onClick={onBack}>Browse tests</button></div> : <div className="student-results-list">
        {results.map((result) => {
          const rank = ranks[result.test_key]
          const detail = result.result_data?.resultStats || {}
          return <article className="student-result-card" key={result.id}>
            <div className="student-result-main"><span className="student-result-date">{new Date(result.completed_at).toLocaleString()}</span><h2>{result.test_title}</h2><div className="student-result-score"><strong>{result.score}</strong><span>/ {result.maximum_score} marks</span></div>
              <p>{result.correct_count} correct · {result.incorrect_count} incorrect · {result.unattempted_count} unanswered</p>
              <div className="student-result-marks"><span>Positive <b>+{result.positive_marks}</b></span><span>Negative <b>−{result.negative_marks}</b></span></div>
              {Object.keys(detail.bySubject || {}).length > 0 && <div className="student-result-subjects">{Object.entries(detail.bySubject).map(([subject,stats])=><span key={subject}>{subject} <b>{stats.score}</b><small>{stats.correct} correct · {stats.incorrect} wrong · {stats.unattempted} blank</small></span>)}</div>}
            </div>
            <aside className="student-result-rank"><span>Your best rank</span>{rank ? <><b>#{rank.rank_position}</b><small>of {rank.participant_count} students</small><small>{rank.attempt_count} attempt{Number(rank.attempt_count) === 1 ? '' : 's'} · best {rank.best_score} marks</small></> : <><b>—</b><small>Rank unavailable</small></>}</aside>
            <button className="student-result-review" type="button" onClick={() => showResultReview(result)} disabled={!papers[result.test_key]&&!Array.isArray(result.result_data?.questionResults)}>Review questions <span>→</span></button>
          </article>
        })}
      </div>}
    </section>
    {selected && papers[selected.test_key] && <ExamResults
      paper={papers[selected.test_key]}
      answers={selected.result_data?.answers || {}}
      resultStats={selected.result_data?.resultStats || { score: selected.score, maximumScore: selected.maximum_score, correct: selected.correct_count, incorrect: selected.incorrect_count, unattempted: selected.unattempted_count, excluded: 0, bySubject: {} }}
      onExit={() => setSelected(null)}
    />}
  </main>
}

export default StudentResults

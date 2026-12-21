import { useEffect, useRef, useState } from 'react'
import pdfWorker from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import { supabase } from './lib/supabase'
import './AiPaperImport.css'

function patternFor(question, examType) {
  if (examType === 'JEE Advanced' && ['Multiple Correct', 'Paragraph Multiple Correct'].includes(question.type)) {
    return { marks: 4, negativeMarks: 2, partialMarks: 1, markingScheme: 'jee-advanced-multiple-correct' }
  }
  return { marks: 4, negativeMarks: examType === 'JEE Advanced' ? 2 : 1, partialMarks: 0, markingScheme: 'custom' }
}

function asQuestion(item, index, examType) {
  const correctAnswers = Array.isArray(item.correctAnswers) ? item.correctAnswers : []
  return {
    id: crypto.randomUUID(), sourceNumber: Number(item.questionNumber) || index + 1, sourcePage: Number(item.pageNumber) || 0,
    subject: item.subject || 'Physics', chapter: item.chapter || 'General', topic: item.topic || '', difficulty: 'Medium',
    type: item.type || 'Single Correct', statement: item.statement || '', passage: item.passage || '', passageGroup: item.passageGroup || '',
    options: Array.isArray(item.options) ? item.options.map((option) => option.text || '') : ['', '', '', ''],
    correctAnswer: item.correctAnswer || correctAnswers[0] || '', correctAnswers,
    matrixRows: item.matrixRows || '', matrixAnswers: item.matrixAnswers || '', solution: item.solution || '', imageUrl: '',
    answerSource: item.answerSource || 'missing', confidence: item.confidence || 'low', warning: item.warning || '',
    hasVisual: Boolean(item.hasVisual), visualPage: Number(item.visualPage) || Number(item.pageNumber) || 0,
    visualBox: item.visualBox || { x: 0, y: 0, width: 0, height: 0 }, visualBlob: null, visualPreview: '', visualOrigin: '',
    include: true, editing: false, ...patternFor({ type: item.type }, examType),
  }
}

function readableMath(value) {
  return String(value || '')
    .replace(/\\(?:,|;|!|quad|qquad)/g, ' ')
    .replace(/\\frac\s*\{([^{}]*)\}\s*\{([^{}]*)\}/g, '($1)/($2)')
    .replace(/\\sqrt\s*\{([^{}]*)\}/g, '√($1)')
    .replace(/\\times\b/g, '×').replace(/\\cdot\b/g, '·').replace(/\\div\b/g, '÷')
    .replace(/\\Delta\b/g, 'Δ').replace(/\\delta\b/g, 'δ').replace(/\\theta\b/g, 'θ').replace(/\\pi\b/g, 'π')
    .replace(/\\alpha\b/g, 'α').replace(/\\beta\b/g, 'β').replace(/\\omega\b/g, 'ω').replace(/\\neq\b/g, '≠')
    .replace(/\\(?:mathrm|text|mathbf)\s*\{([^{}]*)\}/g, '$1')
    .replace(/\\left\b|\\right\b/g, '').replace(/\\([A-Za-z]+)/g, '$1')
    .replace(/[{}]/g, '')
}

async function cropPdfVisuals(file, questions, onProgress) {
  const { getDocument, GlobalWorkerOptions } = await import('pdfjs-dist')
  GlobalWorkerOptions.workerSrc = pdfWorker
  const pdf = await getDocument({ data: await file.arrayBuffer() }).promise
  const cropped = []
  for (const [index, question] of questions.entries()) {
    if (!question.hasVisual || question.visualPage < 1 || question.visualPage > pdf.numPages) {
      cropped.push(question)
      continue
    }
    onProgress(`Cropping source diagram ${index + 1} of ${questions.length}…`)
    const page = await pdf.getPage(question.visualPage)
    const viewport = page.getViewport({ scale: 1.6 })
    const canvas = document.createElement('canvas')
    canvas.width = Math.ceil(viewport.width)
    canvas.height = Math.ceil(viewport.height)
    const context = canvas.getContext('2d')
    await page.render({ canvas, canvasContext: context, viewport }).promise
    const box = question.visualBox || {}
    const rawX = Number(box.x) / 1000 * canvas.width
    const rawY = Number(box.y) / 1000 * canvas.height
    const rawW = Number(box.width) / 1000 * canvas.width
    const rawH = Number(box.height) / 1000 * canvas.height
    if (!context || rawW < 2 || rawH < 2) {
      canvas.width = 0; canvas.height = 0
      cropped.push({ ...question, warning: [question.warning, 'Diagram crop needs manual review.'].filter(Boolean).join(' ') })
      continue
    }
    const pad = Math.max(8, Math.round(Math.max(rawW, rawH) * 0.025))
    const sx = Math.max(0, Math.floor(rawX - pad)), sy = Math.max(0, Math.floor(rawY - pad))
    const sw = Math.min(canvas.width - sx, Math.ceil(rawW + pad * 2)), sh = Math.min(canvas.height - sy, Math.ceil(rawH + pad * 2))
    const crop = document.createElement('canvas')
    crop.width = sw; crop.height = sh
    crop.getContext('2d')?.drawImage(canvas, sx, sy, sw, sh, 0, 0, sw, sh)
    const blob = await new Promise((resolve) => crop.toBlob(resolve, 'image/png'))
    canvas.width = 0; canvas.height = 0; crop.width = 0; crop.height = 0
    cropped.push(blob ? { ...question, visualBlob: blob, visualPreview: URL.createObjectURL(blob), visualOrigin: 'pdf' } : { ...question, warning: [question.warning, 'Could not crop diagram; add it manually before saving.'].filter(Boolean).join(' ') })
  }
  return cropped
}

async function loadPdfForImport(file) {
  const { getDocument, GlobalWorkerOptions } = await import('pdfjs-dist')
  GlobalWorkerOptions.workerSrc = pdfWorker
  return getDocument({ data: await file.arrayBuffer() }).promise
}

async function renderPageForAi(pdf, pageNumber) {
  const page = await pdf.getPage(pageNumber)
  const baseViewport = page.getViewport({ scale: 1 })
  const scale = Math.min(2, 1700 / baseViewport.width)
  const viewport = page.getViewport({ scale })
  const canvas = document.createElement('canvas')
  canvas.width = Math.ceil(viewport.width)
  canvas.height = Math.ceil(viewport.height)
  const context = canvas.getContext('2d')
  if (!context) throw new Error(`Could not prepare PDF page ${pageNumber} for AI.`)
  await page.render({ canvas, canvasContext: context, viewport }).promise
  const imageData = canvas.toDataURL('image/jpeg', 0.9).split(',')[1]
  canvas.width = 0
  canvas.height = 0
  return imageData
}

async function extractAnswerKeyText(file) {
  if (!file) return ''
  const pdf = await loadPdfForImport(file)
  const lines = []
  for (let pageNumber = 1; pageNumber <= pdf.numPages && lines.join('\n').length < 16000; pageNumber += 1) {
    const page = await pdf.getPage(pageNumber)
    const content = await page.getTextContent()
    const line = content.items.map((item) => 'str' in item ? item.str : '').filter(Boolean).join(' ')
    if (line.trim()) lines.push(line.trim())
  }
  return lines.join('\n').slice(0, 16000)
}

async function invokePageExtraction(body) {
  const { data, error } = await supabase.functions.invoke('ai-import-paper', { body })
  if (error) {
    let message = error.message
    const response = error.context
    if (response && typeof response.clone === 'function') {
      try {
        const responseBody = await response.clone().text()
        if (responseBody) {
          try {
            const details = JSON.parse(responseBody)
            message = details.error || details.message || `${message} (HTTP ${response.status})`
          } catch {
            message = `${message} (HTTP ${response.status}: ${responseBody.slice(0, 400)})`
          }
        } else if (response.status) message = `${message} (HTTP ${response.status}; empty response)`
      } catch { /* Keep the SDK error when no response body is readable. */ }
    }
    throw new Error(message)
  }
  if (data?.error) throw new Error(data.error)
  return data || {}
}

function AiPaperImport({ onImported }) {
  const [paperFile, setPaperFile] = useState(null)
  const [answerFile, setAnswerFile] = useState(null)
  const [examType, setExamType] = useState('JEE Main')
  const [paperTitle, setPaperTitle] = useState('')
  const [duration, setDuration] = useState(180)
  const [questions, setQuestions] = useState([])
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const [fileInputKey, setFileInputKey] = useState(0)
  const previewUrls = useRef(new Set())

  useEffect(() => () => previewUrls.current.forEach((url) => URL.revokeObjectURL(url)), [])

  const clearPreviews = () => {
    previewUrls.current.forEach((url) => URL.revokeObjectURL(url))
    previewUrls.current.clear()
  }
  const analyze = async (event) => {
    event.preventDefault()
    if (!paperFile) { setNotice('Choose the question paper PDF first.'); return }
    if (paperFile.size + (answerFile?.size || 0) > 10 * 1024 * 1024) { setNotice('The question paper and answer key together must be 10 MB or smaller.'); return }
    setBusy(true); setNotice('Preparing the question paper…'); clearPreviews(); setQuestions([])
    try {
      setNotice('Preparing the question paper in your browser…')
      const pdf = await loadPdfForImport(paperFile)
      const totalPdfPages = pdf.numPages
      const answerKeyText = await extractAnswerKeyText(answerFile)
      const answerKeyNote = answerFile && !answerKeyText ? ' The answer-key PDF has no selectable text, so review answers manually.' : ''
      const extractedItems = []
      let detectedTitle = '', detectedDuration = 0
      for (let page = 1; page <= totalPdfPages; page += 1) {
        setNotice(`Preparing and reading page ${page} of ${totalPdfPages}${answerKeyText ? ' with the answer key' : ''}…`)
        const questionPageImage = await renderPageForAi(pdf, page)
        const data = await invokePageExtraction({ questionPageImage, pageNumber: page, totalPdfPages, answerKeyText })
        if (!detectedTitle && data.paperTitle) detectedTitle = data.paperTitle
        if (!detectedDuration && Number(data.durationMinutes) > 0) detectedDuration = Number(data.durationMinutes)
        if (Array.isArray(data.questions)) extractedItems.push(...data.questions)
      }
      const extracted = extractedItems.map((item, index) => asQuestion(item, index, examType))
      if (!extracted.length) throw new Error('AI did not find any questions in this paper.')
      setPaperTitle(detectedTitle || paperFile.name.replace(/\.pdf$/i, ''))
      if (detectedDuration > 0) setDuration(detectedDuration)
      setNotice(`Found ${extracted.length} questions across ${totalPdfPages} PDF pages. Preparing diagram crops for review…`)
      const withCrops = await cropPdfVisuals(paperFile, extracted, setNotice)
      withCrops.forEach((question) => { if (question.visualPreview) previewUrls.current.add(question.visualPreview) })
      setQuestions(withCrops)
      setNotice(`Extracted ${withCrops.length} questions from ${totalPdfPages} PDF pages. Review every answer before saving the draft.${answerKeyNote}`)
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Could not process the PDFs.')
    } finally {
      setBusy(false)
    }
  }

  const updateQuestion = (index, field, value) => setQuestions((old) => old.map((question, i) => i === index ? { ...question, [field]: value } : question))
  const replaceVisual = (index, file) => {
    if (!file) return
    const question = questions[index]
    if (question.visualPreview) { URL.revokeObjectURL(question.visualPreview); previewUrls.current.delete(question.visualPreview) }
    const preview = URL.createObjectURL(file)
    previewUrls.current.add(preview)
    setQuestions((old) => old.map((item, i) => i === index ? { ...item, hasVisual: true, visualBlob: file, visualPreview: preview, visualOrigin: 'manual' } : item))
  }
  const removeVisual = (index) => {
    const question = questions[index]
    if (question.visualPreview) { URL.revokeObjectURL(question.visualPreview); previewUrls.current.delete(question.visualPreview) }
    setQuestions((old) => old.map((item, i) => i === index ? { ...item, hasVisual: false, visualBlob: null, visualPreview: '', visualOrigin: '' } : item))
  }
  const setExamPattern = (value) => {
    setExamType(value)
    setQuestions((old) => old.map((question) => ({ ...question, ...patternFor(question, value) })))
  }

  const saveDraft = async () => {
    const selected = questions.filter((question) => question.include)
    if (!selected.length) { setNotice('Select at least one question to save.'); return }
    const incomplete = selected.find((question) => !question.statement.trim() || !question.chapter.trim() ||
      (['Single Correct', 'Paragraph Single Correct'].includes(question.type) && !question.correctAnswer) ||
      (['Multiple Correct', 'Paragraph Multiple Correct'].includes(question.type) && !question.correctAnswers.length) ||
      (['Numerical', 'Matrix Match'].includes(question.type) && !(question.correctAnswer || question.matrixAnswers)))
    if (incomplete) { setNotice(`Question ${incomplete.sourceNumber} needs an answer and chapter review before saving.`); return }

    setBusy(true); setNotice('Saving reviewed questions and building a Supabase draft…')
    const createdQuestionIds = []
    try {
      const { data: userData } = await supabase.auth.getUser()
      const userId = userData.user.id
      for (const question of selected) {
        let imageUrl = question.imageUrl || ''
        if (question.visualBlob) {
          const path = `ai-imports/${userId}/${crypto.randomUUID()}.png`
          const { error: imageError } = await supabase.storage.from('nss-question-images').upload(path, question.visualBlob, { contentType: 'image/png', upsert: false })
          if (imageError) throw new Error(`Question ${question.sourceNumber} diagram upload failed: ${imageError.message}`)
          imageUrl = supabase.storage.from('nss-question-images').getPublicUrl(path).data.publicUrl
        }
        const payload = {
          id: question.id, subject: question.subject, chapter: question.chapter, topic: question.topic, difficulty: question.difficulty,
          type: question.type, statement: question.statement, passage: question.passage, passageGroup: question.passageGroup,
          options: question.options, correctAnswer: question.correctAnswer, correctAnswers: question.correctAnswers,
          matrixRows: question.matrixRows, matrixAnswers: question.matrixAnswers, solution: question.solution,
          imageUrl, marks: question.marks, negativeMarks: question.negativeMarks, partialMarks: question.partialMarks, markingScheme: question.markingScheme,
        }
        const { data: id, error } = await supabase.rpc('admin_save_question', { p_question: payload })
        if (error) throw new Error(`Question ${question.sourceNumber} could not be saved: ${error.message}`)
        createdQuestionIds.push(id)
      }
      const totalMarks = selected.reduce((sum, question) => sum + Number(question.marks || 0), 0)
      const { data: test, error: testError } = await supabase.from('tests').insert({
        name: paperTitle.trim() || 'AI imported JEE paper', exam_type: examType, paper: 'Both papers',
        marking_scheme_preset: examType === 'JEE Advanced' ? 'JEE Advanced general pattern' : 'JEE Main standard pattern',
        duration_minutes: Math.max(1, Number(duration) || 180), question_count: selected.length, total_marks: totalMarks, status: 'draft',
      }).select('id').single()
      if (testError || !test) throw new Error(`Questions were saved, but the test draft failed: ${testError?.message || 'No test returned.'}`)
      const { error: linkError } = await supabase.from('test_questions').insert(createdQuestionIds.map((questionId, index) => ({ test_id: test.id, question_id: questionId, position: index + 1 })))
      if (linkError) {
        await supabase.from('tests').delete().eq('id', test.id)
        throw new Error(`Questions were saved, but the test draft was rolled back: ${linkError.message}`)
      }
      setNotice(`Saved ${createdQuestionIds.length} reviewed questions and created the draft test “${paperTitle}”.`)
      setQuestions([]); setPaperFile(null); setAnswerFile(null); setFileInputKey((value) => value + 1)
      await onImported()
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Could not save this draft.')
    } finally { setBusy(false) }
  }

  return <section className="admin-panel ai-import-panel">
    <div className="admin-panel-heading"><div><h2>Import a paper with AI</h2><p>Upload a question paper and, if available, its answer key. AI prepares an editable draft and crops essential diagrams.</p></div><span className="admin-count">Review before saving</span></div>
    <p className="ai-provider-note">Question pages are rendered in your browser and sent to Google Gemini as images; selectable answer-key text is included when available. Google’s current free tier may use submitted content to improve products; its paid tier says submitted content is not used for this. Scanned answer keys need manual answer review.</p>
    <form className="admin-form" onSubmit={analyze}>
      <label className="wide">Question paper PDF<input key={`paper-${fileInputKey}`} type="file" accept="application/pdf,.pdf" required onChange={(event) => setPaperFile(event.target.files?.[0] || null)} /></label>
      <label className="wide">Answer key / solutions PDF (optional)<input key={`answer-${fileInputKey}`} type="file" accept="application/pdf,.pdf" onChange={(event) => setAnswerFile(event.target.files?.[0] || null)} /></label>
      <label>Exam pattern<select value={examType} onChange={(event) => setExamPattern(event.target.value)}><option>JEE Main</option><option>JEE Advanced</option></select></label>
      <label>Test title<input value={paperTitle} onChange={(event) => setPaperTitle(event.target.value)} placeholder="Filled from paper when available" /></label>
      <label>Duration (minutes)<input type="number" min="1" value={duration} onChange={(event) => setDuration(Number(event.target.value))} /></label>
      <div className="admin-form-actions wide"><button className="admin-primary" disabled={busy || !paperFile}>{busy ? 'Working…' : questions.length ? 'Analyze another paper' : 'Read PDF with AI'}</button></div>
    </form>
    {notice && <div className="admin-notice" role="status">{notice}</div>}
    {!!questions.length && <>
      <div className="ai-review-heading"><div><h3>Review full paper ({questions.filter((question) => question.include).length} of {questions.length} selected)</h3><p>Preview follows the student exam layout. Open Edit on any question to correct its wording, choices, answer or diagram.</p></div><button className="admin-primary" type="button" onClick={saveDraft} disabled={busy}>{busy ? 'Saving…' : 'Save as test draft'}</button></div>
      <div className="ai-question-list">{questions.map((question, index) => <article className="ai-question-card" key={question.id}>
        <header><label className="ai-include"><input type="checkbox" checked={question.include} onChange={(event) => updateQuestion(index, 'include', event.target.checked)} /><b>Question {question.sourceNumber}</b></label><span>Page {question.sourcePage || 'unknown'} · {question.confidence} confidence · {question.answerSource.replace('_', ' ')}</span><button type="button" onClick={() => updateQuestion(index, 'editing', !question.editing)}>{question.editing ? 'Student preview' : 'Edit question'}</button></header>
        {question.warning && <p className="ai-warning">Review: {question.warning}</p>}
        {!question.editing ? <div className="ai-student-question"><div className="ai-student-meta">{question.subject} · {question.type} · +{question.marks} / −{question.negativeMarks}</div>{question.passage && <div className="ai-student-passage"><b>Passage</b><p>{readableMath(question.passage)}</p></div>}<p className="ai-student-statement">{readableMath(question.statement)}</p>{question.visualPreview && <img className="ai-student-image" src={question.visualPreview} alt={`Diagram for question ${question.sourceNumber}`} />}{question.options.length > 0 && <div className="ai-student-options">{question.options.map((option, optionIndex) => <div key={optionIndex}><span>{String.fromCharCode(65 + optionIndex)}.</span><p>{readableMath(option)}</p></div>)}</div>}{['Numerical','Matrix Match'].includes(question.type) && question.matrixRows && <pre>{readableMath(question.matrixRows)}</pre>}</div> : <div className="ai-question-fields"><label>Subject<select value={question.subject} onChange={(event) => updateQuestion(index, 'subject', event.target.value)}>{['Physics','Chemistry','Mathematics'].map((subject) => <option key={subject}>{subject}</option>)}</select></label><label>Chapter<input value={question.chapter} onChange={(event) => updateQuestion(index, 'chapter', event.target.value)} /></label><label>Question type<select value={question.type} onChange={(event) => updateQuestion(index, 'type', event.target.value)}>{['Single Correct','Multiple Correct','Numerical','Matrix Match','Paragraph Single Correct','Paragraph Multiple Correct'].map((type) => <option key={type}>{type}</option>)}</select></label><label>Marks<input type="number" value={question.marks} onChange={(event) => updateQuestion(index, 'marks', Number(event.target.value))} /></label><label>Negative marks<input type="number" step="0.25" value={question.negativeMarks} onChange={(event) => updateQuestion(index, 'negativeMarks', Number(event.target.value))} /></label><label>Partial per correct option<input type="number" step="0.25" value={question.partialMarks} onChange={(event) => updateQuestion(index, 'partialMarks', Number(event.target.value))} /></label>
          {question.passage && <label className="wide">Shared passage<textarea rows="3" value={question.passage} onChange={(event) => updateQuestion(index, 'passage', event.target.value)} /></label>}
          <label className="wide">Question statement<textarea rows="3" value={question.statement} onChange={(event) => updateQuestion(index, 'statement', event.target.value)} /></label>
          {question.options.length > 0 && <div className="ai-options wide">{question.options.map((option, optionIndex) => <label key={optionIndex}><span>{String.fromCharCode(65 + optionIndex)}.</span><input value={option} onChange={(event) => updateQuestion(index, 'options', question.options.map((old, i) => i === optionIndex ? event.target.value : old))} />{['Multiple Correct','Paragraph Multiple Correct'].includes(question.type) ? <input aria-label={`Correct option ${String.fromCharCode(65 + optionIndex)}`} type="checkbox" checked={question.correctAnswers.includes(String.fromCharCode(65 + optionIndex))} onChange={(event) => updateQuestion(index, 'correctAnswers', event.target.checked ? [...question.correctAnswers, String.fromCharCode(65 + optionIndex)] : question.correctAnswers.filter((key) => key !== String.fromCharCode(65 + optionIndex)))} /> : ['Single Correct','Paragraph Single Correct'].includes(question.type) ? <input aria-label={`Correct option ${String.fromCharCode(65 + optionIndex)}`} type="radio" name={`correct-${question.id}`} checked={question.correctAnswer === String.fromCharCode(65 + optionIndex)} onChange={() => updateQuestion(index, 'correctAnswer', String.fromCharCode(65 + optionIndex))} /> : null}</label>)}</div>}
          {['Numerical','Matrix Match'].includes(question.type) && <label className="wide">Correct answer / matching<textarea rows="2" value={question.type === 'Matrix Match' ? question.matrixAnswers : question.correctAnswer} onChange={(event) => updateQuestion(index, question.type === 'Matrix Match' ? 'matrixAnswers' : 'correctAnswer', event.target.value)} /></label>}
          <label className="wide">Solution / explanation<textarea rows="2" value={question.solution} onChange={(event) => updateQuestion(index, 'solution', event.target.value)} /></label>
        </div>}
        {question.editing && <div className="ai-image-control"><label>Attach / replace question image<input type="file" accept="image/png,image/jpeg,image/webp" onChange={(event) => replaceVisual(index, event.target.files?.[0])} /></label>{question.visualPreview && <button type="button" onClick={() => removeVisual(index)}>Remove image</button>}</div>}
        {question.visualPreview && question.editing && <figure className="ai-visual-preview"><img src={question.visualPreview} alt={`Question image for question ${question.sourceNumber}`} /><figcaption>{question.visualOrigin === 'pdf' ? `Cropped from page ${question.visualPage}; check the full figure is visible.` : 'Attached image preview.'}</figcaption></figure>}
      </article>)}</div>
    </>}
    <p className="admin-footnote">Combined PDF limit: 10 MB. Scanned answer keys may not contain selectable text. AI output is a draft; verify every answer against the source key before saving.</p>
  </section>
}

export default AiPaperImport

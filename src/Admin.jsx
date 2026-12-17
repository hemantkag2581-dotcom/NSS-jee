import { useMemo, useState } from 'react'
import './Admin.css'
import { supabase } from './lib/supabase'

const QUESTION_KEY = 'nss-jee-questions-v1'
const TEST_KEY = 'nss-jee-tests-v1'
const RESOURCE_KEY = 'nss-jee-resources-v1'
const read = (key) => { try { return JSON.parse(localStorage.getItem(key) || '[]') } catch { return [] } }
const save = (key, value) => localStorage.setItem(key, JSON.stringify(value))
const blank = { subject: 'Physics', chapter: '', topic: '', difficulty: 'Medium', type: 'Single Correct', statement: '', passage: '', passageGroup: '', options: ['', '', '', ''], correctAnswer: 'A', correctAnswers: ['A'], matrixRows: '', matrixAnswers: '', marks: 4, negativeMarks: 1, partialMarks: 0, markingScheme: 'custom', solution: '', imageUrl: '' }

function parseCSV(text) {
  const rows = []
  let row = [], cell = '', quoted = false
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i], next = text[i + 1]
    if (ch === '"' && quoted && next === '"') { cell += '"'; i += 1 }
    else if (ch === '"') quoted = !quoted
    else if (ch === ',' && !quoted) { row.push(cell); cell = '' }
    else if ((ch === '\n' || ch === '\r') && !quoted) {
      if (ch === '\r' && next === '\n') i += 1
      row.push(cell); if (row.some((v) => v.trim())) rows.push(row)
      row = []; cell = ''
    } else cell += ch
  }
  row.push(cell); if (row.some((v) => v.trim())) rows.push(row)
  return rows
}
const csvCell = (value) => '"' + String(value ?? '').replace(/"/g, '""') + '"'
const download = (name, content, type = 'text/csv;charset=utf-8') => {
  const url = URL.createObjectURL(new Blob([content], { type }))
  const anchor = document.createElement('a'); anchor.href = url; anchor.download = name; anchor.click()
  URL.revokeObjectURL(url)
}
const headers = ['subject','chapter','topic','difficulty','type','statement','passage','passageGroup','optionA','optionB','optionC','optionD','correctAnswer','correctAnswers','matrixRows','matrixAnswers','marks','negativeMarks','partialMarks','solution','imageUrl']

function Admin({ onExit }) {
  const [tab, setTab] = useState('questions')
  const [questions, setQuestions] = useState(() => read(QUESTION_KEY))
  const [tests, setTests] = useState(() => read(TEST_KEY))
  const [resources, setResources] = useState(() => read(RESOURCE_KEY))
  const [form, setForm] = useState(blank)
  const [testForm, setTestForm] = useState({ name: '', examType: 'JEE Main', paper: 'Both papers', markingSchemePreset: 'Custom per question', duration: 180, questionCount: 75, marks: 300 })
  const [selectedQuestionIds, setSelectedQuestionIds] = useState([])
  const [resourceForm, setResourceForm] = useState({ subject: 'Physics', chapter: '', title: '', url: '' })
  const [notice, setNotice] = useState('')
  const [editingId, setEditingId] = useState(null)
  const [search, setSearch] = useState('')
  const [students, setStudents] = useState([])
  const [studentForm, setStudentForm] = useState({ fullName: '', password: '' })
  const [studentBusy, setStudentBusy] = useState(false)

  const loadStudents = async () => {
    if (!supabase) return
    const { data, error } = await supabase.from('profiles').select('id,full_name,student_code,created_at').eq('role','student').order('created_at',{ascending:false})
    if (error) setNotice(error.message)
    else setStudents(data || [])
  }
  const createStudent = async (event) => {
    event.preventDefault()
    if (!studentForm.fullName.trim() || studentForm.password.length < 8) { setNotice('Enter the student name and a password of at least 8 characters.'); return }
    setStudentBusy(true); setNotice('')
    try {
      const { data, error } = await supabase.functions.invoke('admin-create-student', { body: studentForm })
      if (error || data?.error) throw new Error(data?.error || error.message)
      setNotice('Student created: ' + data.student.student_code + '. Share the ID and password manually in your WhatsApp group.')
      setStudentForm({ fullName: '', password: '' })
      await loadStudents()
    } catch (error) {
      let message = error?.message || 'Unable to create student.'
      // Supabase FunctionsHttpError keeps the server response in error.context.
      try {
        const response = error?.context
        if (response && typeof response.clone === 'function') {
          const payload = await response.clone().json()
          if (payload?.error) message = payload.error
        } else if (response && typeof response.json === 'function') {
          const payload = await response.json()
          if (payload?.error) message = payload.error
        }
      } catch {
        // Keep the original SDK error message when no JSON body is available.
      }
      setNotice(message)
    }
    finally { setStudentBusy(false) }
  }
  const filtered = useMemo(() => questions.filter((q) => [q.statement, q.subject, q.chapter, q.topic].join(' ').toLowerCase().includes(search.toLowerCase())), [questions, search])
  const persistQuestions = (next) => { setQuestions(next); save(QUESTION_KEY, next) }
  const persistTests = (next) => { setTests(next); save(TEST_KEY, next) }
  const persistResources = (next) => { setResources(next); save(RESOURCE_KEY, next) }
  const update = (field, value) => setForm((old) => ({ ...old, [field]: value }))
  const saveQuestion = (event) => {
    event.preventDefault()
    if (!form.statement.trim() || !form.chapter.trim()) { setNotice('Question statement and chapter are required.'); return }
    if (['Single Correct','Multiple Correct'].includes(form.type) && (!form.options.every((v) => v.trim()) || (form.type === 'Single Correct' && !['A','B','C','D'].includes(form.correctAnswer)) || (form.type === 'Multiple Correct' && !(form.correctAnswers || []).length))) { setNotice('Add all four options and select the correct answer(s).'); return }
    if (form.type === 'Matrix Match' && (!form.matrixRows.trim() || !form.matrixAnswers.trim())) { setNotice('Enter matrix rows and the correct matching.'); return }
    if (form.type.startsWith('Paragraph') && !form.passage.trim()) { setNotice('Add the common paragraph/passage for this question.'); return }
    const nextQuestion = { ...form, id: editingId || (crypto.randomUUID?.() ?? String(Date.now())), createdAt: new Date().toISOString() }
    persistQuestions(editingId ? questions.map((q) => q.id === editingId ? nextQuestion : q) : [...questions, nextQuestion])
    setForm(blank); setEditingId(null); setNotice(editingId ? 'Question updated.' : 'Question saved on this device.')
  }
  const editQuestion = (q) => { setForm({ ...blank, ...q, type: q.type === 'MCQ' ? 'Single Correct' : q.type, correctAnswers: q.correctAnswers?.length ? q.correctAnswers : [q.correctAnswer || 'A'] }); setEditingId(q.id); setTab('questions'); window.scrollTo({ top: 0, behavior: 'smooth' }) }
  const removeQuestion = (id) => { if (window.confirm('Delete this question?')) persistQuestions(questions.filter((q) => q.id !== id)) }
  const importCSV = async (event) => {
    const file = event.target.files?.[0]; if (!file) return
    const rows = parseCSV(await file.text())
    const names = rows.shift()?.map((v) => v.trim()) || []
    const index = Object.fromEntries(names.map((name, i) => [name, i]))
    const required = ['subject','chapter','type','statement']
    if (!required.every((name) => index[name] !== undefined)) { setNotice('CSV headers are missing. Download the template and use its column names.'); event.target.value = ''; return }
    const imported = rows.map((r) => {
      const get = (name, fallback = '') => r[index[name]] ?? fallback
      return { ...blank, subject: get('subject','Physics'), chapter: get('chapter'), topic: get('topic'), difficulty: get('difficulty','Medium'), type: ({ MCQ: 'Single Correct', NUMERICAL: 'Numerical', 'MULTIPLE CORRECT': 'Multiple Correct', 'MATRIX MATCH': 'Matrix Match' }[get('type','Single Correct').toUpperCase()] || get('type','Single Correct')), statement: get('statement'), passage: get('passage'), passageGroup: get('passageGroup'), options: ['A','B','C','D'].map((letter) => get('option'+letter)), correctAnswer: get('correctAnswer','A').toUpperCase(), correctAnswers: get('correctAnswers','A').split(/[;| ]+/).filter(Boolean), matrixRows: get('matrixRows'), matrixAnswers: get('matrixAnswers'), marks: Number(get('marks',4)), negativeMarks: Number(get('negativeMarks',1)), partialMarks: Number(get('partialMarks',0)), solution: get('solution'), imageUrl: get('imageUrl'), id: crypto.randomUUID?.() ?? String(Date.now()+Math.random()) }
    }).filter((q) => q.statement.trim() && q.chapter.trim())
    persistQuestions([...questions, ...imported]); setNotice(`Imported ${imported.length} questions. Check each question and answer before publishing a test.`); event.target.value = ''
  }
  const exportQuestions = () => download('nss-jee-question-bank.csv', [headers, ...questions.map((q) => [q.subject,q.chapter,q.topic,q.difficulty,q.type,q.statement,q.passage,q.passageGroup,...q.options,q.correctAnswer,(q.correctAnswers||[]).join(';'),q.matrixRows,q.matrixAnswers,q.marks,q.negativeMarks,q.partialMarks,q.solution,q.imageUrl])].map((r) => r.map(csvCell).join(',')).join('\n'))
  const createTest = (event) => {
    event.preventDefault()
    if (!testForm.name.trim()) return
    if (!selectedQuestionIds.length) { setNotice('Select at least one question from the question bank.'); return }
    const selectedQuestions = questions.filter((q) => selectedQuestionIds.includes(q.id))
    persistTests([...tests, { ...testForm, questionIds: selectedQuestionIds, questionCount: selectedQuestions.length, id: crypto.randomUUID?.() ?? String(Date.now()), status: 'Draft', createdAt: new Date().toISOString() }])
    setTestForm({ name: '', examType: 'JEE Main', paper: 'Both papers', markingSchemePreset: 'Custom per question', duration: 180, questionCount: 75, marks: 300 }); setSelectedQuestionIds([]); setNotice('Test draft created with selected questions. Live exam publishing is not connected yet.')
  }
  const addResource = (event) => {
    event.preventDefault()
    try { new URL(resourceForm.url) } catch { setNotice('Enter a valid resource URL.'); return }
    persistResources([...resources, { ...resourceForm, id: crypto.randomUUID?.() ?? String(Date.now()) }])
    setResourceForm({ subject: 'Physics', chapter: '', title: '', url: '' }); setNotice('Resource link saved on this device.')
  }
  const exportTemplate = () => download('nss-jee-question-template.csv', [headers].map((r) => r.map(csvCell).join(',')).join('\n'))
  return <div className="admin-page">
    <header className="admin-header"><div><span className="admin-kicker">NSS JEE CELL · MANAGEMENT</span><h1>Admin workspace</h1><p>Manage the question bank, test drafts and chapter resources.</p></div><button className="admin-back" onClick={onExit}>← Back to website</button></header>
    <div className="admin-warning"><b>Work in progress:</b> student accounts are stored in Supabase. Question bank and test drafts are still browser-local prototypes and are not published to students yet.</div>
    <nav className="admin-tabs">{[['students','Students'],['questions','Question bank'],['tests','Test builder'],['resources','Chapter resources']].map(([id,label]) => <button key={id} className={tab===id?'active':''} onClick={() => { setTab(id); setNotice(''); if (id==='students') loadStudents() }}>{label}</button>)}</nav>
    {notice && <div className="admin-notice" role="status">{notice}</div>}
    {tab === 'students' && <section className="admin-panel">
      <div className="admin-panel-heading"><div><h2>Add a student</h2><p>Admin creates the account. NSS ID is assigned automatically; share credentials manually.</p></div><span className="admin-count">{students.length} students</span></div>
      <form className="admin-form" onSubmit={createStudent}>
        <label>Student full name<input required maxLength="100" value={studentForm.fullName} onChange={e=>setStudentForm({...studentForm,fullName:e.target.value})} placeholder="Student name" /></label>
        <label>Password (minimum 8 characters)<input required minLength="8" maxLength="72" type="password" value={studentForm.password} onChange={e=>setStudentForm({...studentForm,password:e.target.value})} placeholder="Set student password" /></label>
        <div className="admin-form-actions wide"><button className="admin-primary" disabled={studentBusy}>{studentBusy?'Creating…':'Create student account'}</button></div>
      </form>
      <div className="admin-list-heading"><h3>Registered students ({students.length})</h3><button onClick={loadStudents}>Refresh list</button></div>
      <div className="admin-question-list">{students.map(student=><article key={student.id}><div><span>{student.student_code || 'ID pending'}</span><b>{student.full_name}</b><small>Created {new Date(student.created_at).toLocaleDateString()}</small></div></article>)}{!students.length&&<p className="admin-footnote">No students loaded yet. Open this tab or press Refresh list.</p>}</div>
      <p className="admin-footnote">Passwords are never displayed or stored in this admin page after account creation. Share the password you entered directly with the student through your WhatsApp group.</p>
    </section>}
    {tab === 'questions' && <section className="admin-panel">
      <div className="admin-panel-heading"><div><h2>{editingId ? 'Edit question' : 'Create a question'}</h2><p>Add a question with its answer, marking scheme and optional image URL.</p></div><div className="admin-tools"><button onClick={exportTemplate}>Download CSV template</button><button onClick={exportQuestions}>Export questions CSV</button><label className="admin-upload">Import CSV<input type="file" accept=".csv,text/csv" onChange={importCSV} /></label></div></div>
      <form className="admin-form" onSubmit={saveQuestion}>
        <label>Subject<select value={form.subject} onChange={(e)=>update('subject',e.target.value)}><option>Physics</option><option>Chemistry</option><option>Mathematics</option></select></label>
        <label>Chapter<input value={form.chapter} onChange={(e)=>update('chapter',e.target.value)} placeholder="e.g. Kinematics" required /></label>
        <label>Topic<input value={form.topic} onChange={(e)=>update('topic',e.target.value)} placeholder="Optional topic" /></label>
        <label>Difficulty<select value={form.difficulty} onChange={(e)=>update('difficulty',e.target.value)}><option>Easy</option><option>Medium</option><option>Hard</option></select></label>
        <label>Question type<select value={form.type} onChange={(e)=>update('type',e.target.value)}><option>Single Correct</option><option>Multiple Correct</option><option>Numerical</option><option>Matrix Match</option><option>Paragraph Single Correct</option><option>Paragraph Multiple Correct</option></select></label>
        <label className="wide">Question statement<textarea value={form.statement} onChange={(e)=>update('statement',e.target.value)} required rows="4" placeholder="Enter the complete question..." /></label>
        {form.type.startsWith('Paragraph') && <><label className="wide">Common paragraph / comprehension passage<textarea rows="5" value={form.passage} onChange={(e)=>update('passage',e.target.value)} placeholder="Paste the shared passage used by this question..." required /></label><label>Passage group ID<input value={form.passageGroup} onChange={(e)=>update('passageGroup',e.target.value)} placeholder="e.g. PHY-PASSAGE-01" /></label></>}
        {['Single Correct','Multiple Correct','Paragraph Single Correct','Paragraph Multiple Correct'].includes(form.type) && <div className="admin-options wide">{form.options.map((option,i)=><label key={i}>Option {String.fromCharCode(65+i)}<input value={option} onChange={(e)=>update('options',form.options.map((v,j)=>j===i?e.target.value:v))} required /></label>)}</div>}
        {['Multiple Correct','Paragraph Multiple Correct'].includes(form.type) && <fieldset className="admin-advanced-field wide"><legend>Correct options (select all that apply)</legend><div className="admin-checks">{['A','B','C','D'].map((letter)=><label key={letter}><input type="checkbox" checked={(form.correctAnswers||[]).includes(letter)} onChange={(e)=>update('correctAnswers',e.target.checked?[...(form.correctAnswers||[]),letter]:(form.correctAnswers||[]).filter((v)=>v!==letter))}/>{letter}</label>)}</div></fieldset>}
        {form.type === 'Matrix Match' && <><label className="wide">Matrix rows / columns<textarea rows="4" value={form.matrixRows} onChange={(e)=>update('matrixRows',e.target.value)} placeholder="Enter Column I and Column II items, one per line..." /></label><label className="wide">Correct matching<textarea rows="3" value={form.matrixAnswers} onChange={(e)=>update('matrixAnswers',e.target.value)} placeholder="e.g. A-2, B-4, C-1, D-3" /></label></>}
        {!['Multiple Correct','Paragraph Multiple Correct','Matrix Match'].includes(form.type) && <label>Correct answer{['Single Correct','Paragraph Single Correct'].includes(form.type)?<select value={form.correctAnswer} onChange={(e)=>update('correctAnswer',e.target.value)}>{['A','B','C','D'].map((v)=><option key={v}>{v}</option>)}</select>:<input value={form.correctAnswer} onChange={(e)=>update('correctAnswer',e.target.value)} placeholder="Exact numerical value / accepted answer" />}</label>}
        <label>Marks<input type="number" value={form.marks} onChange={(e)=>update('marks',Number(e.target.value))} /></label>
        <label>Negative marks<input type="number" step="0.25" value={form.negativeMarks} onChange={(e)=>update('negativeMarks',Number(e.target.value))} /></label>
        <label>Partial-credit marks<input type="number" step="0.25" value={form.partialMarks} onChange={(e)=>update('partialMarks',Number(e.target.value))} /></label>
        <label>Marking scheme<select value={form.markingScheme} onChange={(e)=>update('markingScheme',e.target.value)}><option value="custom">Custom / per-question</option><option value="full-or-zero">Full marks or zero</option><option value="partial">Partial credit enabled</option></select></label>
        <label>Image URL (optional)<input value={form.imageUrl} onChange={(e)=>update('imageUrl',e.target.value)} placeholder="https://..." /></label>
        <label className="wide">Solution / explanation<textarea rows="3" value={form.solution} onChange={(e)=>update('solution',e.target.value)} /></label>
        <div className="admin-form-actions wide"><button className="admin-primary" type="submit">{editingId?'Update question':'Save question'}</button>{editingId&&<button type="button" onClick={()=>{setEditingId(null);setForm(blank)}}>Cancel edit</button>}</div>
      </form>
      <div className="admin-list-heading"><h3>Saved questions ({questions.length})</h3><input value={search} onChange={(e)=>setSearch(e.target.value)} placeholder="Search questions..." /></div>
      <div className="admin-question-list">{filtered.map((q)=><article key={q.id}><div><span>{q.subject} · {q.chapter} · {q.difficulty}</span><b>{q.statement}</b><small>{q.type} · Answer: {(q.correctAnswers||[]).length ? q.correctAnswers.join(', ') : q.correctAnswer} · +{q.marks} / −{q.negativeMarks} · Partial: {q.partialMarks||0}</small></div><div><button onClick={()=>editQuestion(q)}>Edit</button><button className="danger" onClick={()=>removeQuestion(q.id)}>Delete</button></div></article>)}</div>
    </section>}
    {tab === 'tests' && <section className="admin-panel"><div className="admin-panel-heading"><div><h2>Test builder</h2><p>Create and track test drafts from your question bank.</p></div><span className="admin-count">{questions.length} questions available</span></div>
      <form className="admin-form" onSubmit={createTest}><label className="wide">Test name<input required value={testForm.name} onChange={(e)=>setTestForm({...testForm,name:e.target.value})} placeholder="e.g. JEE Main Full Syllabus Test 01" /></label><label>Exam type<select value={testForm.examType} onChange={(e)=>setTestForm({...testForm,examType:e.target.value})}><option>JEE Main</option><option>JEE Advanced</option></select></label>{testForm.examType==='JEE Advanced' && <><label>Advanced paper<select value={testForm.paper} onChange={(e)=>setTestForm({...testForm,paper:e.target.value})}><option>Paper 1</option><option>Paper 2</option><option>Both papers</option></select></label><label>Default marking scheme<select value={testForm.markingSchemePreset} onChange={(e)=>setTestForm({...testForm,markingSchemePreset:e.target.value})}><option>Custom per question</option><option>Full marks or zero</option><option>Partial credit enabled</option></select></label></>}<label>Duration (minutes)<input type="number" min="1" value={testForm.duration} onChange={(e)=>setTestForm({...testForm,duration:Number(e.target.value)})}/></label><label>Question count<input type="number" min="1" value={testForm.questionCount} onChange={(e)=>setTestForm({...testForm,questionCount:Number(e.target.value)})}/></label><label>Total marks<input type="number" min="1" value={testForm.marks} onChange={(e)=>setTestForm({...testForm,marks:Number(e.target.value)})}/></label><div className="admin-form-actions wide"><button className="admin-primary">Save test draft</button></div></form>
      <div className="admin-test-question-picker"><div><h3 className="admin-subheading">Choose questions</h3><p>Select questions from the bank. Selected: {selectedQuestionIds.length}</p></div><div className="admin-test-question-list">{questions.map((q)=><label key={q.id}><input type="checkbox" checked={selectedQuestionIds.includes(q.id)} onChange={(e)=>setSelectedQuestionIds((old)=>e.target.checked?[...old,q.id]:old.filter((id)=>id!==q.id))}/><span><b>{q.subject} · {q.chapter}</b><small>{q.type} · {q.marks} marks · {q.statement}</small></span></label>)}{!questions.length && <p className="admin-footnote">Question bank is empty. Add questions first.</p>}</div></div>
      <h3 className="admin-subheading">Test drafts ({tests.length})</h3>{tests.map((t)=><article className="admin-row" key={t.id}><div><b>{t.name}</b><span>{t.examType}{t.examType==='JEE Advanced' ? ` · ${t.paper || 'Both papers'} · ${t.markingSchemePreset || 'Custom'}` : ''} · {t.duration} min · {t.questionCount} selected questions · {t.marks} marks</span></div><span className="draft-pill">{t.status}</span></article>)}
      <p className="admin-footnote">Drafts save the selected question IDs in this browser. They are not yet connected to the live exam engine or published for students.</p>
    </section>}
    {tab === 'resources' && <section className="admin-panel"><div className="admin-panel-heading"><div><h2>Chapter-wise resources</h2><p>Attach Drive, Docs, PDF or other study links to a subject and chapter.</p></div></div><form className="admin-form" onSubmit={addResource}><label>Subject<select value={resourceForm.subject} onChange={(e)=>setResourceForm({...resourceForm,subject:e.target.value})}><option>Physics</option><option>Chemistry</option><option>Mathematics</option></select></label><label>Chapter<input required value={resourceForm.chapter} onChange={(e)=>setResourceForm({...resourceForm,chapter:e.target.value})}/></label><label>Resource title<input required value={resourceForm.title} onChange={(e)=>setResourceForm({...resourceForm,title:e.target.value})}/></label><label>Resource URL<input type="url" required value={resourceForm.url} onChange={(e)=>setResourceForm({...resourceForm,url:e.target.value})}/></label><div className="admin-form-actions wide"><button className="admin-primary">Add resource</button></div></form><h3 className="admin-subheading">Saved links ({resources.length})</h3>{resources.map((r)=><article className="admin-row" key={r.id}><div><b>{r.subject} · {r.chapter}</b><a href={r.url} target="_blank" rel="noreferrer">{r.title}</a></div><button className="danger" onClick={()=>persistResources(resources.filter((x)=>x.id!==r.id))}>Remove</button></article>)}</section>}
    <footer className="admin-footer">NSS JEE Cell · Admin prototype · Local browser storage</footer>
  </div>
}
export default Admin

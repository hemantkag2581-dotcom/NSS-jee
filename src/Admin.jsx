import { useMemo, useState } from 'react'
import './Admin.css'

const QUESTION_KEY = 'nss-jee-questions-v1'
const TEST_KEY = 'nss-jee-tests-v1'
const RESOURCE_KEY = 'nss-jee-resources-v1'
const read = (key) => { try { return JSON.parse(localStorage.getItem(key) || '[]') } catch { return [] } }
const save = (key, value) => localStorage.setItem(key, JSON.stringify(value))
const blank = { subject: 'Physics', chapter: '', topic: '', difficulty: 'Medium', type: 'MCQ', statement: '', options: ['', '', '', ''], correctAnswer: 'A', marks: 4, negativeMarks: 1, solution: '', imageUrl: '' }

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
const headers = ['subject','chapter','topic','difficulty','type','statement','optionA','optionB','optionC','optionD','correctAnswer','marks','negativeMarks','solution','imageUrl']

function Admin({ onExit }) {
  const [tab, setTab] = useState('questions')
  const [questions, setQuestions] = useState(() => read(QUESTION_KEY))
  const [tests, setTests] = useState(() => read(TEST_KEY))
  const [resources, setResources] = useState(() => read(RESOURCE_KEY))
  const [form, setForm] = useState(blank)
  const [testForm, setTestForm] = useState({ name: '', examType: 'JEE Main', duration: 180, questionCount: 75, marks: 300 })
  const [resourceForm, setResourceForm] = useState({ subject: 'Physics', chapter: '', title: '', url: '' })
  const [notice, setNotice] = useState('')
  const [editingId, setEditingId] = useState(null)
  const [search, setSearch] = useState('')

  const filtered = useMemo(() => questions.filter((q) => [q.statement, q.subject, q.chapter, q.topic].join(' ').toLowerCase().includes(search.toLowerCase())), [questions, search])
  const persistQuestions = (next) => { setQuestions(next); save(QUESTION_KEY, next) }
  const persistTests = (next) => { setTests(next); save(TEST_KEY, next) }
  const persistResources = (next) => { setResources(next); save(RESOURCE_KEY, next) }
  const update = (field, value) => setForm((old) => ({ ...old, [field]: value }))
  const saveQuestion = (event) => {
    event.preventDefault()
    if (!form.statement.trim() || !form.chapter.trim()) { setNotice('Question statement and chapter are required.'); return }
    if (form.type === 'MCQ' && (!form.options.every((v) => v.trim()) || !['A','B','C','D'].includes(form.correctAnswer))) { setNotice('Add all four options and select the correct option.'); return }
    const nextQuestion = { ...form, id: editingId || (crypto.randomUUID?.() ?? String(Date.now())), createdAt: new Date().toISOString() }
    persistQuestions(editingId ? questions.map((q) => q.id === editingId ? nextQuestion : q) : [...questions, nextQuestion])
    setForm(blank); setEditingId(null); setNotice(editingId ? 'Question updated.' : 'Question saved on this device.')
  }
  const editQuestion = (q) => { setForm({ ...blank, ...q }); setEditingId(q.id); setTab('questions'); window.scrollTo({ top: 0, behavior: 'smooth' }) }
  const removeQuestion = (id) => { if (window.confirm('Delete this question?')) persistQuestions(questions.filter((q) => q.id !== id)) }
  const importCSV = async (event) => {
    const file = event.target.files?.[0]; if (!file) return
    const rows = parseCSV(await file.text())
    const names = rows.shift()?.map((v) => v.trim()) || []
    const index = Object.fromEntries(names.map((name, i) => [name, i]))
    const required = ['subject','chapter','type','statement','correctAnswer']
    if (!required.every((name) => index[name] !== undefined)) { setNotice('CSV headers are missing. Download the template and use its column names.'); event.target.value = ''; return }
    const imported = rows.map((r) => {
      const get = (name, fallback = '') => r[index[name]] ?? fallback
      return { ...blank, subject: get('subject','Physics'), chapter: get('chapter'), topic: get('topic'), difficulty: get('difficulty','Medium'), type: get('type','MCQ').toUpperCase(), statement: get('statement'), options: ['A','B','C','D'].map((letter) => get('option'+letter)), correctAnswer: get('correctAnswer','A').toUpperCase(), marks: Number(get('marks',4)), negativeMarks: Number(get('negativeMarks',1)), solution: get('solution'), imageUrl: get('imageUrl'), id: crypto.randomUUID?.() ?? String(Date.now()+Math.random()) }
    }).filter((q) => q.statement.trim() && q.chapter.trim())
    persistQuestions([...questions, ...imported]); setNotice(`Imported ${imported.length} questions. Check each question and answer before publishing a test.`); event.target.value = ''
  }
  const exportQuestions = () => download('nss-jee-question-bank.csv', [headers, ...questions.map((q) => [q.subject,q.chapter,q.topic,q.difficulty,q.type,q.statement,...q.options,q.correctAnswer,q.marks,q.negativeMarks,q.solution,q.imageUrl])].map((r) => r.map(csvCell).join(',')).join('\n'))
  const createTest = (event) => {
    event.preventDefault()
    if (!testForm.name.trim()) return
    persistTests([...tests, { ...testForm, id: crypto.randomUUID?.() ?? String(Date.now()), status: 'Draft', createdAt: new Date().toISOString() }])
    setTestForm({ name: '', examType: 'JEE Main', duration: 180, questionCount: 75, marks: 300 }); setNotice('Test draft created.')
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
    <div className="admin-warning"><b>Prototype storage:</b> changes are saved in this browser only. This is not yet a secure multi-user admin system; do not enter real student data or treat drafts as published tests.</div>
    <nav className="admin-tabs">{[['questions','Question bank'],['tests','Test builder'],['resources','Chapter resources']].map(([id,label]) => <button key={id} className={tab===id?'active':''} onClick={() => { setTab(id); setNotice('') }}>{label}</button>)}</nav>
    {notice && <div className="admin-notice" role="status">{notice}</div>}
    {tab === 'questions' && <section className="admin-panel">
      <div className="admin-panel-heading"><div><h2>{editingId ? 'Edit question' : 'Create a question'}</h2><p>Add a question with its answer, marking scheme and optional image URL.</p></div><div className="admin-tools"><button onClick={exportTemplate}>Download CSV template</button><button onClick={exportQuestions}>Export questions CSV</button><label className="admin-upload">Import CSV<input type="file" accept=".csv,text/csv" onChange={importCSV} /></label></div></div>
      <form className="admin-form" onSubmit={saveQuestion}>
        <label>Subject<select value={form.subject} onChange={(e)=>update('subject',e.target.value)}><option>Physics</option><option>Chemistry</option><option>Mathematics</option></select></label>
        <label>Chapter<input value={form.chapter} onChange={(e)=>update('chapter',e.target.value)} placeholder="e.g. Kinematics" required /></label>
        <label>Topic<input value={form.topic} onChange={(e)=>update('topic',e.target.value)} placeholder="Optional topic" /></label>
        <label>Difficulty<select value={form.difficulty} onChange={(e)=>update('difficulty',e.target.value)}><option>Easy</option><option>Medium</option><option>Hard</option></select></label>
        <label>Question type<select value={form.type} onChange={(e)=>update('type',e.target.value)}><option>MCQ</option><option>Numerical</option></select></label>
        <label className="wide">Question statement<textarea value={form.statement} onChange={(e)=>update('statement',e.target.value)} required rows="4" placeholder="Enter the complete question..." /></label>
        {form.type === 'MCQ' && <div className="admin-options wide">{form.options.map((option,i)=><label key={i}>Option {String.fromCharCode(65+i)}<input value={option} onChange={(e)=>update('options',form.options.map((v,j)=>j===i?e.target.value:v))} required /></label>)}</div>}
        <label>Correct answer{form.type==='MCQ'?<select value={form.correctAnswer} onChange={(e)=>update('correctAnswer',e.target.value)}>{['A','B','C','D'].map((v)=><option key={v}>{v}</option>)}</select>:<input value={form.correctAnswer} onChange={(e)=>update('correctAnswer',e.target.value)} placeholder="Exact numerical value" />}</label>
        <label>Marks<input type="number" value={form.marks} onChange={(e)=>update('marks',Number(e.target.value))} /></label>
        <label>Negative marks<input type="number" step="0.25" value={form.negativeMarks} onChange={(e)=>update('negativeMarks',Number(e.target.value))} /></label>
        <label>Image URL (optional)<input value={form.imageUrl} onChange={(e)=>update('imageUrl',e.target.value)} placeholder="https://..." /></label>
        <label className="wide">Solution / explanation<textarea rows="3" value={form.solution} onChange={(e)=>update('solution',e.target.value)} /></label>
        <div className="admin-form-actions wide"><button className="admin-primary" type="submit">{editingId?'Update question':'Save question'}</button>{editingId&&<button type="button" onClick={()=>{setEditingId(null);setForm(blank)}}>Cancel edit</button>}</div>
      </form>
      <div className="admin-list-heading"><h3>Saved questions ({questions.length})</h3><input value={search} onChange={(e)=>setSearch(e.target.value)} placeholder="Search questions..." /></div>
      <div className="admin-question-list">{filtered.map((q)=><article key={q.id}><div><span>{q.subject} · {q.chapter} · {q.difficulty}</span><b>{q.statement}</b><small>{q.type} · Answer: {q.correctAnswer} · +{q.marks} / −{q.negativeMarks}</small></div><div><button onClick={()=>editQuestion(q)}>Edit</button><button className="danger" onClick={()=>removeQuestion(q.id)}>Delete</button></div></article>)}</div>
    </section>}
    {tab === 'tests' && <section className="admin-panel"><div className="admin-panel-heading"><div><h2>Test builder</h2><p>Create and track test drafts from your question bank.</p></div><span className="admin-count">{questions.length} questions available</span></div>
      <form className="admin-form" onSubmit={createTest}><label className="wide">Test name<input required value={testForm.name} onChange={(e)=>setTestForm({...testForm,name:e.target.value})} placeholder="e.g. JEE Main Full Syllabus Test 01" /></label><label>Exam type<select value={testForm.examType} onChange={(e)=>setTestForm({...testForm,examType:e.target.value})}><option>JEE Main</option><option>JEE Advanced</option></select></label><label>Duration (minutes)<input type="number" min="1" value={testForm.duration} onChange={(e)=>setTestForm({...testForm,duration:Number(e.target.value)})}/></label><label>Question count<input type="number" min="1" value={testForm.questionCount} onChange={(e)=>setTestForm({...testForm,questionCount:Number(e.target.value)})}/></label><label>Total marks<input type="number" min="1" value={testForm.marks} onChange={(e)=>setTestForm({...testForm,marks:Number(e.target.value)})}/></label><div className="admin-form-actions wide"><button className="admin-primary">Save test draft</button></div></form>
      <h3 className="admin-subheading">Test drafts ({tests.length})</h3>{tests.map((t)=><article className="admin-row" key={t.id}><div><b>{t.name}</b><span>{t.examType} · {t.duration} min · {t.questionCount} questions · {t.marks} marks</span></div><span className="draft-pill">{t.status}</span></article>)}
      <p className="admin-footnote">Drafts are not yet connected to the live exam engine. Question selection, scheduling and publication will be enabled with the backend integration.</p>
    </section>}
    {tab === 'resources' && <section className="admin-panel"><div className="admin-panel-heading"><div><h2>Chapter-wise resources</h2><p>Attach Drive, Docs, PDF or other study links to a subject and chapter.</p></div></div><form className="admin-form" onSubmit={addResource}><label>Subject<select value={resourceForm.subject} onChange={(e)=>setResourceForm({...resourceForm,subject:e.target.value})}><option>Physics</option><option>Chemistry</option><option>Mathematics</option></select></label><label>Chapter<input required value={resourceForm.chapter} onChange={(e)=>setResourceForm({...resourceForm,chapter:e.target.value})}/></label><label>Resource title<input required value={resourceForm.title} onChange={(e)=>setResourceForm({...resourceForm,title:e.target.value})}/></label><label>Resource URL<input type="url" required value={resourceForm.url} onChange={(e)=>setResourceForm({...resourceForm,url:e.target.value})}/></label><div className="admin-form-actions wide"><button className="admin-primary">Add resource</button></div></form><h3 className="admin-subheading">Saved links ({resources.length})</h3>{resources.map((r)=><article className="admin-row" key={r.id}><div><b>{r.subject} · {r.chapter}</b><a href={r.url} target="_blank" rel="noreferrer">{r.title}</a></div><button className="danger" onClick={()=>persistResources(resources.filter((x)=>x.id!==r.id))}>Remove</button></article>)}</section>}
    <footer className="admin-footer">NSS JEE Cell · Admin prototype · Local browser storage</footer>
  </div>
}
export default Admin

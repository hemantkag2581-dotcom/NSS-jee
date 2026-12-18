import { useEffect, useMemo, useState } from 'react'
import './Admin.css'
import { supabase } from './lib/supabase'
import AiPaperImport from './AiPaperImport'
import { downloadXlsx, readXlsx } from './lib/exportXlsx'

const QUESTION_KEY = 'nss-jee-questions-v1'
const TEST_KEY = 'nss-jee-tests-v1'
const RESOURCE_KEY = 'nss-jee-resources-v1'
const defaultSiteContent = {
  gallery: { title: 'Moments from our work', description: 'Photos from NSS JEE Cell events and initiatives.', items: [] },
  about: { eyebrow: 'ABOUT NSS JEE CELL', heading: 'Students helping students move forward.', body: 'NSS JEE Cell, IIT Roorkee works to make quality JEE preparation more accessible. This platform is a student-led effort to bring structured practice and useful guidance to aspirants.', contact_email: 'nssjeecell@iitr.ac.in' },
  mentorship: { eyebrow: 'MENTORSHIP PROGRAMS', heading: 'Guidance from someone who has been there.', description: 'Register your interest in mentorship and learning resources from NSS JEE Cell.', program_details: 'Program details will be shared by NSS JEE Cell.', eligibility: 'Details will be shared by NSS JEE Cell.', schedule: 'Schedule will be shared by NSS JEE Cell.', registration_enabled: true },
}
const read = (key) => { try { return JSON.parse(localStorage.getItem(key) || '[]') } catch { return [] } }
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
const htmlText = (value) => String(value ?? '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;')
const download = (name, content, type = 'text/csv;charset=utf-8') => {
  const url = URL.createObjectURL(new Blob([content], { type }))
  const anchor = document.createElement('a'); anchor.href = url; anchor.download = name; anchor.click()
  URL.revokeObjectURL(url)
}
function printQuestionPaper(title, questions, metadata = {}, includeAnswers = false) {
  const popup = window.open('', '_blank')
  if (!popup) return false
  const paperQuestions = questions.map((question, index) => {
    const options = (question.options || []).filter((option) => option !== '' && option != null)
    return `<article class="question"><div class="question-heading"><b>Question ${index + 1}</b><span>${htmlText(question.subject || '')}${question.marks ? ` · ${htmlText(question.marks)} marks` : ''}</span></div>${question.passage ? `<blockquote>${htmlText(question.passage)}</blockquote>` : ''}<p>${htmlText(question.statement)}</p>${question.imageUrl ? `<img src="${htmlText(question.imageUrl)}" alt="Question ${index + 1} diagram">` : ''}${question.matrixRows ? `<pre>${htmlText(question.matrixRows)}</pre>` : ''}${options.length ? `<ol type="A">${options.map((option) => `<li>${htmlText(typeof option === 'string' ? option : option.text || option.value || JSON.stringify(option))}</li>`).join('')}</ol>` : ''}${includeAnswers ? `<div class="answer"><b>Correct answer:</b> ${htmlText((question.correctAnswers || [question.correctAnswer]).filter(Boolean).join(', '))}${question.matrixAnswers ? ` ${htmlText(question.matrixAnswers)}` : ''}${question.solution ? `<p><b>Solution:</b> ${htmlText(question.solution)}</p>` : ''}</div>` : ''}</article>`
  }).join('')
  const meta = [metadata.examType, metadata.paper, metadata.duration ? `${metadata.duration} minutes` : '', metadata.marks ? `${metadata.marks} marks` : ''].filter(Boolean).map(htmlText).join(' · ')
  popup.document.open()
  popup.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>${htmlText(title)}</title><style>body{max-width:850px;margin:36px auto;padding:0 28px;color:#202b24;font:14px/1.65 Arial,sans-serif}h1{margin:0 0 5px;font-size:25px}.meta{margin:0 0 24px;color:#617066;font-size:12px}.question{padding:18px 0;border-top:1px solid #d9e0d8;break-inside:avoid}.question-heading{display:flex;justify-content:space-between;color:#355842;font-size:12px}.question p{white-space:pre-wrap}.question img{display:block;max-width:100%;max-height:440px;object-fit:contain;margin:12px 0}.question pre,.question blockquote{white-space:pre-wrap}.question blockquote{margin:8px 0;padding:10px 14px;border-left:3px solid #91ad93;background:#f5f8f3}.question li{padding:2px 0}.answer{margin-top:14px;padding:10px;background:#f3f7f1}.answer p{margin-bottom:0}.empty{padding:24px;border:1px dashed #cbd5ca;color:#6d786e}@page{margin:18mm}@media print{body{margin:0 auto;padding:0}}</style></head><body><h1>${htmlText(title)}</h1><p class="meta">${htmlText(meta)}${meta ? ' · ' : ''}${questions.length} questions</p>${paperQuestions || '<div class="empty">No questions available in this selection.</div>'}</body></html>`)
  popup.document.close()
  popup.addEventListener('load', () => { popup.focus(); popup.print() }, { once: true })
  return true
}
const toLocalDateTimeInput = (date) => new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16)
async function getFunctionErrorMessage(error, fallback) {
  const response = error?.context
  if (response && typeof response.clone === 'function') {
    try {
      const payload = await response.clone().json()
      if (typeof payload?.error === 'string' && payload.error) return payload.error
      if (typeof payload?.message === 'string' && payload.message) return payload.message
    } catch {
      try {
        const body = await response.clone().text()
        if (body) return `${fallback} (HTTP ${response.status}: ${body.slice(0, 240)})`
      } catch { /* Use the SDK error below. */ }
    }
    if (response.status) return `${fallback} (HTTP ${response.status})`
  }
  return error?.message || fallback
}
const headers = ['subject','chapter','topic','difficulty','type','statement','passage','passageGroup','optionA','optionB','optionC','optionD','correctAnswer','correctAnswers','matrixRows','matrixAnswers','marks','negativeMarks','partialMarks','solution','imageUrl']

function Admin({ onExit }) {
  const [tab, setTab] = useState('questions')
  const [questions, setQuestions] = useState([])
  const [tests, setTests] = useState([])
  const [resources, setResources] = useState([])
  const [form, setForm] = useState(blank)
  const [questionImageFile, setQuestionImageFile] = useState(null)
  const [testForm, setTestForm] = useState({ name: '', examType: 'JEE Main', paper: 'Both papers', markingSchemePreset: 'Custom per question', duration: 180, questionCount: 75, marks: 300, startsAt: '', entryClosesAt: '' })
  const [selectedQuestionIds, setSelectedQuestionIds] = useState([])
  const [editingTestId, setEditingTestId] = useState(null)
  const [resourceForm, setResourceForm] = useState({ subject: 'Physics', chapter: '', title: '', url: '' })
  const [notice, setNotice] = useState('')
  const [editingId, setEditingId] = useState(null)
  const [search, setSearch] = useState('')
  const [students, setStudents] = useState([])
  const [adminResults, setAdminResults] = useState([])
  const [siteContent, setSiteContent] = useState(defaultSiteContent)
  const [galleryPhotoFile, setGalleryPhotoFile] = useState(null)
  const [galleryPhotoTitle, setGalleryPhotoTitle] = useState('')
  const [selectedAdminTestKey, setSelectedAdminTestKey] = useState(null)
  const [resultsSearch, setResultsSearch] = useState('')
  const [studentForm, setStudentForm] = useState({ fullName: '', password: '' })
  const [studentBusy, setStudentBusy] = useState(false)
  const [admins, setAdmins] = useState([])
  const [adminForm, setAdminForm] = useState({ fullName: '', email: '', password: '' })
  const [adminBusy, setAdminBusy] = useState(false)
  const [contentLoading, setContentLoading] = useState(true)
  const [contentBusy, setContentBusy] = useState(false)
  const [resultsLoading, setResultsLoading] = useState(false)
  const [hasLocalDrafts, setHasLocalDrafts] = useState(() => [QUESTION_KEY, TEST_KEY, RESOURCE_KEY].some((key) => read(key).length > 0))

  const loadContent = async () => {
    if (!supabase) { setNotice('Supabase is not configured. Add the project URL and publishable key first.'); setContentLoading(false); return }
    setContentLoading(true)
    const [questionResult, testResult, linkResult, resourceResult, siteResult] = await Promise.all([
      supabase.from('questions').select('id,subject,chapter,topic,difficulty,question_type,statement,options,marks,negative_marks,solution,image_url,passage,passage_group,matrix_rows,partial_marks,marking_scheme,created_at').order('created_at', { ascending: false }),
      supabase.from('tests').select('id,name,exam_type,paper,marking_scheme_preset,duration_minutes,question_count,total_marks,status,starts_at,entry_closes_at,ends_at,created_at').order('created_at', { ascending: false }),
      supabase.from('test_questions').select('test_id,question_id,position').order('position'),
      supabase.from('resources').select('id,subject,chapter,title,url,is_published,created_at').order('created_at', { ascending: false }),
      supabase.from('site_content').select('content_key,content'),
    ])
    const failed = [questionResult, testResult, linkResult, resourceResult, siteResult].find((result) => result.error)
    if (failed) {
      setNotice(`Could not load admin content: ${failed.error.message}`)
      setContentLoading(false)
      return
    }
    const questionRows = questionResult.data || []
    if (questionRows.length || (testResult.data || []).length || (resourceResult.data || []).length) setHasLocalDrafts(false)
    const { data: answerRows, error: answerError } = questionRows.length
      ? await supabase.rpc('get_admin_question_answers', { p_question_ids: questionRows.map((q) => q.id) })
      : { data: [], error: null }
    if (answerError) setNotice(`Questions loaded, but answer keys could not be read: ${answerError.message}`)
    const answerMap = new Map((answerRows || []).map((row) => [row.question_id, row.answer_data || {}]))
    setQuestions(questionRows.map((q) => {
      const answer = answerMap.get(q.id) || {}
      const type = q.question_type === 'MCQ' ? 'Single Correct' : q.question_type
      return {
        id: q.id, subject: q.subject, chapter: q.chapter, topic: q.topic || '', difficulty: q.difficulty,
        type, statement: q.statement, options: Array.isArray(q.options) ? q.options : [],
        correctAnswer: answer.correctAnswer || 'A', correctAnswers: answer.correctAnswers || [answer.correctAnswer || 'A'],
        matrixAnswers: answer.matrixAnswers || '', passage: q.passage || '', passageGroup: q.passage_group || '', matrixRows: q.matrix_rows || '',
        marks: Number(q.marks), negativeMarks: Number(q.negative_marks), partialMarks: Number(q.partial_marks || 0),
        markingScheme: q.marking_scheme || 'custom', solution: q.solution || '', imageUrl: q.image_url || '', createdAt: q.created_at,
      }
    }))
    const linksByTest = new Map()
    ;(linkResult.data || []).forEach((link) => linksByTest.set(link.test_id, [...(linksByTest.get(link.test_id) || []), link.question_id]))
    setTests((testResult.data || []).map((t) => ({
      id: t.id, name: t.name, examType: t.exam_type, paper: t.paper, markingSchemePreset: t.marking_scheme_preset,
      duration: t.duration_minutes, questionCount: t.question_count, marks: t.total_marks,
      status: t.status === 'draft' ? 'Draft' : t.status, startsAt: t.starts_at, entryClosesAt: t.entry_closes_at, endsAt: t.ends_at,
      createdAt: t.created_at, questionIds: linksByTest.get(t.id) || [],
    })))
    setResources((resourceResult.data || []).map((r) => ({ ...r, createdAt: r.created_at })))
    setSiteContent((current) => ({ ...current, ...(siteResult.data || []).reduce((content, row) => ({ ...content, [row.content_key]: { ...current[row.content_key], ...(row.content || {}) } }), {}) }))
    setContentLoading(false)
  }

  useEffect(() => { loadContent() }, [])

  const loadAdminResults = async () => {
    if (!supabase) return
    setResultsLoading(true)
    const { data, error } = await supabase.from('student_test_results')
      .select('id,student_id,test_key,test_title,score,maximum_score,positive_marks,negative_marks,correct_count,incorrect_count,unattempted_count,result_data,completed_at')
      .order('completed_at', { ascending: false })
    if (error) { setNotice(`Could not load student results: ${error.message}`); setResultsLoading(false); return }
    const rows = data || []
    const studentIds = [...new Set(rows.map((row) => row.student_id))]
    const { data: profiles, error: profileError } = studentIds.length
      ? await supabase.from('profiles').select('id,full_name,student_code').in('id', studentIds)
      : { data: [], error: null }
    if (profileError) { setNotice(`Results loaded, but student names could not be read: ${profileError.message}`); setResultsLoading(false); return }
    const byId = new Map((profiles || []).map((profile) => [profile.id, profile]))
    setAdminResults(rows.map((row) => ({ ...row, student: byId.get(row.student_id) || {} })))
    setResultsLoading(false)
  }

  const importLocalDrafts = async () => {
    if (!supabase) return
    setContentBusy(true); setNotice('Importing this browser’s saved content into Supabase…')
    const localQuestions = read(QUESTION_KEY)
    const localTests = read(TEST_KEY)
    const localResources = read(RESOURCE_KEY)
    const idMap = new Map()
    const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
    for (const question of localQuestions) {
      const oldId = question.id
      const id = uuidPattern.test(String(oldId)) ? oldId : crypto.randomUUID()
      const { data, error } = await supabase.rpc('admin_save_question', { p_question: { ...question, id, type: question.type === 'MCQ' ? 'Single Correct' : question.type } })
      if (error) { setNotice(`Question import stopped: ${error.message}`); setContentBusy(false); return }
      idMap.set(String(oldId), data)
    }
    for (const test of localTests) {
      const { data, error } = await supabase.from('tests').insert({
        name: test.name, exam_type: test.examType || 'JEE Main', paper: test.paper || 'Both papers',
        marking_scheme_preset: test.markingSchemePreset || 'Custom per question', duration_minutes: Number(test.duration) || 180,
        question_count: (test.questionIds || []).length, total_marks: Number(test.marks) || 300, status: 'draft',
      }).select('id').single()
      if (error || !data) { setNotice(`Question bank imported; test import stopped: ${error?.message || 'No test ID returned.'}`); setContentBusy(false); await loadContent(); return }
      const links = (test.questionIds || []).map((oldId) => idMap.get(String(oldId))).filter(Boolean).map((questionId, index) => ({ test_id: data.id, question_id: questionId, position: index + 1 }))
      if (links.length) {
        const { error: linkError } = await supabase.from('test_questions').insert(links)
        if (linkError) { setNotice(`Test import stopped while linking questions: ${linkError.message}`); setContentBusy(false); await loadContent(); return }
      }
    }
    if (localResources.length) {
      const { error } = await supabase.from('resources').insert(localResources.map(({ subject, chapter, title, url }) => ({ subject, chapter, title, url })))
      if (error) { setNotice(`Questions and tests imported; resource import failed: ${error.message}`); setContentBusy(false); await loadContent(); return }
    }
    setHasLocalDrafts(false); setNotice('This browser’s questions, test drafts, and resources are now in the shared database.')
    await loadContent(); setContentBusy(false)
  }

  const loadStudents = async () => {
    if (!supabase) return
    const { data, error } = await supabase.from('profiles').select('id,full_name,student_code,created_at').eq('role','student').order('created_at',{ascending:false})
    if (error) setNotice(error.message)
    else setStudents(data || [])
  }
  const loadAdmins = async () => {
    if (!supabase) return
    const { data, error } = await supabase.from('profiles').select('id,full_name,contact_email,created_at').eq('role','admin').order('created_at',{ascending:false})
    if (error) setNotice(error.message)
    else setAdmins(data || [])
  }
  const createStudent = async (event) => {
    event.preventDefault()
    if (!studentForm.fullName.trim() || studentForm.password.length < 8) { setNotice('Enter the student name and a password of at least 8 characters.'); return }
    setStudentBusy(true); setNotice('')
    try {
      const { data, error } = await supabase.functions.invoke('admin-create-student', { body: studentForm })
      if (error) throw error
      if (data?.error) throw new Error(data.error)
      setNotice('Student created: ' + data.student.student_code + '. Share the ID and password manually in your WhatsApp group.')
      setStudentForm({ fullName: '', password: '' })
      await loadStudents()
    } catch (error) {
      setNotice(await getFunctionErrorMessage(error, 'Unable to create student.'))
    }
    finally { setStudentBusy(false) }
  }
  const createAdmin = async (event) => {
    event.preventDefault()
    if (!adminForm.fullName.trim() || !adminForm.email.trim() || adminForm.password.length < 8) { setNotice('Enter the admin name, a valid email, and a password of at least 8 characters.'); return }
    setAdminBusy(true); setNotice('')
    try {
      const { data, error } = await supabase.functions.invoke('admin-create-admin', { body: adminForm })
      if (error) throw error
      if (data?.error) throw new Error(data.error)
      setNotice(`Admin account created for ${data.admin.email}. They can sign in with this email and the password you set.`)
      setAdminForm({ fullName: '', email: '', password: '' })
      await loadAdmins()
    } catch (error) {
      setNotice(await getFunctionErrorMessage(error, 'Unable to create admin.'))
    } finally { setAdminBusy(false) }
  }
  const filtered = useMemo(() => questions.filter((q) => [q.statement, q.subject, q.chapter, q.topic].join(' ').toLowerCase().includes(search.toLowerCase())), [questions, search])
  const resultGroups = useMemo(() => {
    const groups = new Map()
    adminResults.forEach((result) => {
      const group = groups.get(result.test_key) || { key: result.test_key, title: result.test_title, attempts: 0, studentIds: new Set(), latestAt: result.completed_at }
      group.attempts += 1; group.studentIds.add(result.student_id)
      if (new Date(result.completed_at) > new Date(group.latestAt)) group.latestAt = result.completed_at
      groups.set(result.test_key, group)
    })
    return [...groups.values()].map((group) => ({ ...group, participants: group.studentIds.size })).sort((a,b) => new Date(b.latestAt)-new Date(a.latestAt))
  }, [adminResults])
  const rankedAdminResults = useMemo(() => {
    if (!selectedAdminTestKey) return []
    const bestByStudent = new Map()
    adminResults.filter((row) => row.test_key === selectedAdminTestKey).forEach((row) => {
      const previous = bestByStudent.get(row.student_id)
      if (!previous || Number(row.score) > Number(previous.score)) bestByStudent.set(row.student_id, row)
    })
    const ranked = [...bestByStudent.values()].sort((a,b) => Number(b.score)-Number(a.score) || String(a.student.full_name).localeCompare(String(b.student.full_name)))
    let previousScore = null, currentRank = 0
    return ranked.map((row, index) => {
      if (Number(row.score) !== previousScore) { currentRank = index + 1; previousScore = Number(row.score) }
      return { ...row, rank: currentRank }
    }).filter((row) => `${row.student.full_name || ''} ${row.student.student_code || ''}`.toLowerCase().includes(resultsSearch.trim().toLowerCase()))
  }, [adminResults, selectedAdminTestKey, resultsSearch])
  const update = (field, value) => setForm((old) => ({ ...old, [field]: value }))
  const updateMarkingScheme = (scheme) => setForm((old) => scheme === 'jee-advanced-multiple-correct'
    ? { ...old, markingScheme: scheme, marks: 4, negativeMarks: 2, partialMarks: 1 }
    : { ...old, markingScheme: scheme })
  const updateMarkValue = (field, value) => setForm((old) => ({ ...old, [field]: value, markingScheme: old.markingScheme === 'jee-advanced-multiple-correct' ? 'custom' : old.markingScheme }))
  const saveQuestion = async (event) => {
    event.preventDefault()
    if (!supabase) { setNotice('Supabase is not configured.'); return }
    if (!form.statement.trim() || !form.chapter.trim()) { setNotice('Question statement and chapter are required.'); return }
    if (['Single Correct','Multiple Correct'].includes(form.type) && (!form.options.every((v) => v.trim()) || (form.type === 'Single Correct' && !['A','B','C','D'].includes(form.correctAnswer)) || (form.type === 'Multiple Correct' && !(form.correctAnswers || []).length))) { setNotice('Add all four options and select the correct answer(s).'); return }
    if (form.type === 'Matrix Match' && (!form.matrixRows.trim() || !form.matrixAnswers.trim())) { setNotice('Enter matrix rows and the correct matching.'); return }
    if (form.type.startsWith('Paragraph') && !form.passage.trim()) { setNotice('Add the common paragraph/passage for this question.'); return }
    if (questionImageFile && (!['image/png','image/jpeg','image/webp'].includes(questionImageFile.type) || questionImageFile.size > 5 * 1024 * 1024)) { setNotice('Question image must be PNG, JPG or WebP and no larger than 5 MB.'); return }
    setContentBusy(true); setNotice('Saving question to Supabase…')
    let imageUrl = form.imageUrl
    if (questionImageFile) {
      const { data: authData } = await supabase.auth.getUser()
      const extension = questionImageFile.type === 'image/jpeg' ? 'jpg' : questionImageFile.type.split('/')[1]
      const path = `ai-imports/${authData.user.id}/${crypto.randomUUID()}.${extension}`
      const { error: uploadError } = await supabase.storage.from('nss-question-images').upload(path, questionImageFile, { contentType: questionImageFile.type, upsert: false })
      if (uploadError) { setNotice(`Could not upload question image: ${uploadError.message}`); setContentBusy(false); return }
      imageUrl = supabase.storage.from('nss-question-images').getPublicUrl(path).data.publicUrl
    }
    const nextQuestion = { ...form, imageUrl, id: editingId || (crypto.randomUUID?.() ?? String(Date.now())), createdAt: new Date().toISOString() }
    const { error } = await supabase.rpc('admin_save_question', { p_question: { ...nextQuestion, type: nextQuestion.type === 'MCQ' ? 'Single Correct' : nextQuestion.type } })
    if (error) { setNotice(`Could not save question: ${error.message}`); setContentBusy(false); return }
    setForm(blank); setQuestionImageFile(null); setEditingId(null); setNotice(editingId ? 'Question updated in the shared question bank.' : 'Question saved to the shared question bank.')
    await loadContent()
    setContentBusy(false)
  }
  const editQuestion = (q) => { setForm({ ...blank, ...q, type: q.type === 'MCQ' ? 'Single Correct' : q.type, correctAnswers: q.correctAnswers?.length ? q.correctAnswers : [q.correctAnswer || 'A'] }); setQuestionImageFile(null); setEditingId(q.id); setTab('questions'); window.scrollTo({ top: 0, behavior: 'smooth' }) }
  const removeQuestion = async (id) => {
    if (!window.confirm('Delete this question from the shared question bank?')) return
    const { error } = await supabase.from('questions').delete().eq('id', id)
    if (error) setNotice(`Could not delete question: ${error.message}`)
    else { setNotice('Question deleted from the shared question bank.'); await loadContent() }
  }
  const importCSV = async (event) => {
    if (!supabase) { setNotice('Supabase is not configured.'); return }
    const file = event.target.files?.[0]; if (!file) return
    let rows
    try {
      if (file.size > 10 * 1024 * 1024) throw new Error('Question file must be smaller than 10 MB.')
      rows = file.name.toLowerCase().endsWith('.xlsx') ? await readXlsx(file) : parseCSV(await file.text())
    } catch (error) { setNotice(`Could not read question file: ${error.message}`); event.target.value = ''; return }
    const names = rows.shift()?.map((v) => v.trim()) || []
    const index = Object.fromEntries(names.map((name, i) => [name, i]))
    const required = ['subject','chapter','type','statement']
    if (!required.every((name) => index[name] !== undefined)) { setNotice('CSV headers are missing. Download the template and use its column names.'); event.target.value = ''; return }
    const imported = rows.map((r) => {
      const get = (name, fallback = '') => r[index[name]] ?? fallback
      return { ...blank, subject: get('subject','Physics'), chapter: get('chapter'), topic: get('topic'), difficulty: get('difficulty','Medium'), type: ({ MCQ: 'Single Correct', NUMERICAL: 'Numerical', 'MULTIPLE CORRECT': 'Multiple Correct', 'MATRIX MATCH': 'Matrix Match' }[get('type','Single Correct').toUpperCase()] || get('type','Single Correct')), statement: get('statement'), passage: get('passage'), passageGroup: get('passageGroup'), options: ['A','B','C','D'].map((letter) => get('option'+letter)), correctAnswer: get('correctAnswer','A').toUpperCase(), correctAnswers: get('correctAnswers','A').split(/[;| ]+/).filter(Boolean), matrixRows: get('matrixRows'), matrixAnswers: get('matrixAnswers'), marks: Number(get('marks',4)), negativeMarks: Number(get('negativeMarks',1)), partialMarks: Number(get('partialMarks',0)), solution: get('solution'), imageUrl: get('imageUrl'), id: crypto.randomUUID?.() ?? String(Date.now()+Math.random()) }
    }).filter((q) => q.statement.trim() && q.chapter.trim())
    setContentBusy(true); setNotice(`Importing ${imported.length} questions to Supabase…`)
    for (const question of imported) {
      const { error } = await supabase.rpc('admin_save_question', { p_question: { ...question, type: question.type === 'MCQ' ? 'Single Correct' : question.type } })
      if (error) { setNotice(`Imported part of the CSV; failed at a question: ${error.message}`); setContentBusy(false); event.target.value = ''; await loadContent(); return }
    }
    setNotice(`Imported ${imported.length} questions to the shared bank. Check each answer before use.`); event.target.value = ''; await loadContent(); setContentBusy(false)
  }
  const exportQuestions = () => download('nss-jee-question-bank.csv', [headers, ...questions.map((q) => [q.subject,q.chapter,q.topic,q.difficulty,q.type,q.statement,q.passage,q.passageGroup,...q.options,q.correctAnswer,(q.correctAnswers||[]).join(';'),q.matrixRows,q.matrixAnswers,q.marks,q.negativeMarks,q.partialMarks,q.solution,q.imageUrl])].map((r) => r.map(csvCell).join(',')).join('\n'))
  const questionExportRows = () => [headers, ...questions.map((q) => [q.subject,q.chapter,q.topic,q.difficulty,q.type,q.statement,q.passage,q.passageGroup,...q.options,q.correctAnswer,(q.correctAnswers||[]).join(';'),q.matrixRows,q.matrixAnswers,q.marks,q.negativeMarks,q.partialMarks,q.solution,q.imageUrl])]
  const exportQuestionsXlsx = () => downloadXlsx('nss-jee-question-bank.xlsx', questionExportRows(), 'Question Bank')
  const printQuestionBank = () => { if (!printQuestionPaper('NSS JEE Question Bank', filtered, {}, true)) setNotice('Allow the browser pop-up to print the question paper as PDF.') }
  const testExportRows = () => {
    const rows = [['testName','examType','paper','status','durationMinutes','totalMarks','scheduledStart','entryClosesAt','questionPosition','subject','chapter','questionType','statement','optionA','optionB','optionC','optionD','correctAnswers','marks','negativeMarks','solution']]
    tests.forEach((test) => {
      const selected = test.questionIds.map((id) => questions.find((q) => q.id === id)).filter(Boolean)
      const base = [test.name,test.examType,test.paper,test.status,test.duration,test.marks,test.startsAt,test.entryClosesAt]
      if (!selected.length) rows.push([...base,'','','','','','','','','','','','',''])
      selected.forEach((q, index) => rows.push([...base,index + 1,q.subject,q.chapter,q.type,q.statement,...q.options.slice(0, 4), (q.correctAnswers || [q.correctAnswer]).join(';'),q.marks,q.negativeMarks,q.solution]))
    })
    return rows
  }
  const exportTests = () => download('nss-jee-tests-and-answer-key.csv', testExportRows().map((row) => row.map(csvCell).join(',')).join('\n'))
  const exportTestsXlsx = () => downloadXlsx('nss-jee-tests-and-answer-key.xlsx', testExportRows(), 'Tests and Answer Keys')
  const printTest = (test, includeAnswers = false) => {
    const selected = test.questionIds.map((id) => questions.find((question) => question.id === id)).filter(Boolean)
    if (!printQuestionPaper(`${test.name}${includeAnswers ? ' · Answer Key' : ''}`, selected, test, includeAnswers)) setNotice('Allow the browser pop-up to print the question paper as PDF.')
  }
  const resultExportRows = () => [['rank','studentName','studentCode','testName','score','maximumScore','positiveMarks','negativeMarks','correct','incorrect','unanswered','subjectBreakdown','completedAt'], ...(selectedAdminTestKey ? rankedAdminResults : adminResults).map((row) => { const subjects = Object.entries(row.result_data?.resultStats?.bySubject || {}).map(([name, stats]) => `${name}: ${stats.score} marks (${stats.correct} correct, ${stats.incorrect} incorrect, ${stats.unattempted} unanswered)`).join(' | '); return [row.rank ?? '',row.student.full_name,row.student.student_code,row.test_title,row.score,row.maximum_score,row.positive_marks,row.negative_marks,row.correct_count,row.incorrect_count,row.unattempted_count,subjects,row.completed_at] })]
  const exportAdminResults = () => {
    download('nss-jee-all-student-results.csv', resultExportRows().map((row) => row.map(csvCell).join(',')).join('\n'))
  }
  const exportAdminResultsXlsx = () => downloadXlsx('nss-jee-all-student-results.xlsx', resultExportRows(), 'Student Results')
  const createTest = async (event) => {
    event.preventDefault()
    if (!supabase) { setNotice('Supabase is not configured.'); return }
    if (!testForm.name.trim()) return
    if (!selectedQuestionIds.length) { setNotice('Select at least one question from the question bank.'); return }
    if (!Number.isFinite(Number(testForm.duration)) || Number(testForm.duration) < 1) { setNotice('Test duration must be at least one minute.'); return }
    let startsAt = null
    let entryClosesAt = null
    let endsAt = null
    if (testForm.startsAt) {
      const scheduledStart = new Date(testForm.startsAt)
      if (Number.isNaN(scheduledStart.getTime()) || (!editingTestId && scheduledStart.getTime() <= Date.now())) {
        setNotice('Choose a start time in the future, or leave it blank to save a draft.')
        return
      }
      startsAt = scheduledStart.toISOString()
      const entryCloseDate = testForm.entryClosesAt
        ? new Date(testForm.entryClosesAt)
        : new Date(scheduledStart.getTime() + 30 * 60000)
      if (Number.isNaN(entryCloseDate.getTime()) || entryCloseDate.getTime() <= scheduledStart.getTime()) {
        setNotice('The last entry time must be after the scheduled start time.')
        return
      }
      entryClosesAt = entryCloseDate.toISOString()
      endsAt = new Date(entryCloseDate.getTime() + Number(testForm.duration) * 60000).toISOString()
    }
    const selectedQuestions = questions.filter((q) => selectedQuestionIds.includes(q.id))
    setContentBusy(true); setNotice(editingTestId ? 'Updating test settings and question order…' : startsAt ? 'Scheduling test for students…' : 'Saving test draft to Supabase…')
    if (editingTestId) {
      const { error } = await supabase.rpc('admin_update_scheduled_test', {
        p_test_id: editingTestId,
        p_test: {
          name: testForm.name.trim(), exam_type: testForm.examType, paper: testForm.paper,
          marking_scheme_preset: testForm.markingSchemePreset, duration_minutes: Number(testForm.duration),
          total_marks: Number(testForm.marks), starts_at: startsAt, entry_closes_at: entryClosesAt,
        },
        p_question_ids: selectedQuestionIds,
      })
      if (error) { setNotice(`Could not update test: ${error.message}`); setContentBusy(false); return }
    } else {
      const { data: created, error } = await supabase.from('tests').insert({
        name: testForm.name.trim(), exam_type: testForm.examType, paper: testForm.paper,
        marking_scheme_preset: testForm.markingSchemePreset, duration_minutes: Number(testForm.duration),
        question_count: selectedQuestions.length, total_marks: Number(testForm.marks),
        status: startsAt ? 'published' : 'draft', starts_at: startsAt,
        entry_closes_at: entryClosesAt, ends_at: endsAt,
      }).select('id').single()
      if (error || !created) { setNotice(`Could not create test: ${error?.message || 'No test record returned.'}`); setContentBusy(false); return }
      const links = selectedQuestionIds.map((questionId, index) => ({ test_id: created.id, question_id: questionId, position: index + 1 }))
      const { error: linkError } = await supabase.from('test_questions').insert(links)
      if (linkError) {
        await supabase.from('tests').delete().eq('id', created.id)
        setNotice(`Test draft rolled back because its questions could not be linked: ${linkError.message}`); setContentBusy(false); return
      }
    }
    setTestForm({ name: '', examType: 'JEE Main', paper: 'Both papers', markingSchemePreset: 'Custom per question', duration: 180, questionCount: 75, marks: 300, startsAt: '', entryClosesAt: '' })
    setSelectedQuestionIds([]); setEditingTestId(null)
    setNotice(editingTestId ? 'Test updated. Students will use the latest schedule and question set.' : startsAt ? `Test scheduled for ${new Date(startsAt).toLocaleString()}. Entry closes ${new Date(entryClosesAt).toLocaleString()}; the exam timer runs for ${testForm.duration} minutes after each student starts.` : 'Test draft and question order saved to the shared database.')
    await loadContent(); setContentBusy(false)
  }
  const addResource = async (event) => {
    event.preventDefault()
    if (!supabase) { setNotice('Supabase is not configured.'); return }
    try { new URL(resourceForm.url) } catch { setNotice('Enter a valid resource URL.'); return }
    setContentBusy(true); setNotice('Saving resource to Supabase…')
    const { error } = await supabase.from('resources').insert({ ...resourceForm, created_by: (await supabase.auth.getUser()).data.user?.id })
    if (error) { setNotice(`Could not save resource: ${error.message}`); setContentBusy(false); return }
    setResourceForm({ subject: 'Physics', chapter: '', title: '', url: '' }); setNotice('Resource saved to the shared database.')
    await loadContent(); setContentBusy(false)
  }
  const deleteResource = async (id) => {
    const { error } = await supabase.from('resources').delete().eq('id', id)
    if (error) setNotice(`Could not remove resource: ${error.message}`)
    else { setNotice('Resource removed from the shared database.'); await loadContent() }
  }
  const updateSiteField = (key, field, value) => setSiteContent((current) => ({ ...current, [key]: { ...current[key], [field]: value } }))
  const saveSiteSection = async (key, content = siteContent[key]) => {
    if (!supabase) { setNotice('Supabase is not configured.'); return false }
    setContentBusy(true); setNotice(`Saving ${key} content…`)
    const { data: authData } = await supabase.auth.getUser()
    const { error } = await supabase.from('site_content').upsert({ content_key: key, content, updated_by: authData.user?.id }, { onConflict: 'content_key' })
    if (error) { setNotice(`Could not save ${key} content: ${error.message}`); setContentBusy(false); return false }
    setSiteContent((current) => ({ ...current, [key]: content }))
    setNotice(`${key[0].toUpperCase()}${key.slice(1)} content saved.`); setContentBusy(false)
    return true
  }
  const addGalleryPhoto = async (event) => {
    event.preventDefault()
    if (!galleryPhotoFile) { setNotice('Choose a gallery image first.'); return }
    if (!['image/png','image/jpeg','image/webp'].includes(galleryPhotoFile.type) || galleryPhotoFile.size > 5 * 1024 * 1024) { setNotice('Gallery image must be PNG, JPG or WebP and no larger than 5 MB.'); return }
    setContentBusy(true); setNotice('Uploading gallery image…')
    const { data: authData } = await supabase.auth.getUser()
    if (!authData.user) { setNotice('Your admin session expired. Sign in again.'); setContentBusy(false); return }
    const extension = galleryPhotoFile.type === 'image/jpeg' ? 'jpg' : galleryPhotoFile.type.split('/')[1]
    const path = `${authData.user.id}/${crypto.randomUUID()}.${extension}`
    const { error: uploadError } = await supabase.storage.from('nss-gallery').upload(path, galleryPhotoFile, { contentType: galleryPhotoFile.type, upsert: false })
    if (uploadError) { setNotice(`Could not upload gallery image: ${uploadError.message}`); setContentBusy(false); return }
    const imageUrl = supabase.storage.from('nss-gallery').getPublicUrl(path).data.publicUrl
    const nextContent = { ...siteContent.gallery, items: [...(siteContent.gallery.items || []), { title: galleryPhotoTitle.trim() || galleryPhotoFile.name, image_url: imageUrl }] }
    const saved = await saveSiteSection('gallery', nextContent)
    if (saved) { setGalleryPhotoFile(null); setGalleryPhotoTitle('') }
    setContentBusy(false)
  }
  const removeGalleryPhoto = async (index) => {
    const item = siteContent.gallery.items[index]
    if (!item || !window.confirm(`Remove “${item.title || 'this photo'}” from the gallery? Uploaded gallery photos will also be deleted.`)) return
    const saved = await saveSiteSection('gallery', { ...siteContent.gallery, items: siteContent.gallery.items.filter((_, itemIndex) => itemIndex !== index) })
    if (!saved) return
    const marker = '/storage/v1/object/public/nss-gallery/'
    const encodedPath = item.image_url?.split(marker)[1]?.split('?')[0]
    if (encodedPath) {
      const { error } = await supabase.storage.from('nss-gallery').remove([decodeURIComponent(encodedPath)])
      if (error) { setNotice(`Photo removed from the gallery, but its image file could not be deleted: ${error.message}`); return }
    }
  }
  const editTest = (test) => {
    setEditingTestId(test.id)
    setTestForm({
      name: test.name, examType: test.examType, paper: test.paper || 'Both papers',
      markingSchemePreset: test.markingSchemePreset || 'Custom per question', duration: test.duration,
      questionCount: test.questionCount, marks: test.marks,
      startsAt: test.startsAt ? toLocalDateTimeInput(new Date(test.startsAt)) : '',
      entryClosesAt: test.entryClosesAt ? toLocalDateTimeInput(new Date(test.entryClosesAt)) : '',
    })
    setSelectedQuestionIds(test.questionIds || [])
    setTab('tests')
    setNotice(`Editing “${test.name}”. Schedule, duration and question order can be changed while it is live.`)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }
  const exportTemplate = () => download('nss-jee-question-template.csv', [headers].map((r) => r.map(csvCell).join(',')).join('\n'))
  return <div className="admin-page">
    <header className="admin-header"><div><span className="admin-kicker">NSS JEE CELL · MANAGEMENT</span><h1>Admin workspace</h1><p>Manage the question bank, test drafts and chapter resources.</p></div><button className="admin-back" onClick={onExit}>← Back to website</button></header>
    <div className="admin-warning"><b>Shared admin content:</b> questions, answer keys, tests and chapter resources load from Supabase. Set a future start time in Test builder to schedule and publish a test for all students.{hasLocalDrafts && <button type="button" className="admin-import-local" disabled={contentBusy} onClick={importLocalDrafts}>Import this browser’s saved content</button>}</div>
    <nav className="admin-tabs">{[['students','Students'],['admins','Admins'],['questions','Question bank'],['tests','Test builder'],['results','Results'],['ai-import','AI paper import'],['resources','Chapter resources'],['site-content','Site content']].map(([id,label]) => <button key={id} className={tab===id?'active':''} onClick={() => { setTab(id); setNotice(''); if (id==='students') loadStudents(); if (id==='admins') loadAdmins(); if (id==='results') { setSelectedAdminTestKey(null); setResultsSearch(''); loadAdminResults() } }}>{label}</button>)}</nav>
    {contentLoading && <div className="admin-notice" role="status">Loading shared question bank, tests and resources…</div>}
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
    {tab === 'admins' && <section className="admin-panel">
      <div className="admin-panel-heading"><div><h2>Add an administrator</h2><p>Only a signed-in admin can create another admin account.</p></div><span className="admin-count">{admins.length} admins</span></div>
      <form className="admin-form" onSubmit={createAdmin}>
        <label>Admin full name<input required minLength="2" maxLength="100" value={adminForm.fullName} onChange={e=>setAdminForm({...adminForm,fullName:e.target.value})} placeholder="Admin name" /></label>
        <label>Email address<input required type="email" maxLength="254" value={adminForm.email} onChange={e=>setAdminForm({...adminForm,email:e.target.value})} placeholder="admin@example.com" autoComplete="off" /></label>
        <label>Password (minimum 8 characters)<input required minLength="8" maxLength="72" type="password" value={adminForm.password} onChange={e=>setAdminForm({...adminForm,password:e.target.value})} placeholder="Set admin password" autoComplete="new-password" /></label>
        <div className="admin-form-actions wide"><button className="admin-primary" disabled={adminBusy}>{adminBusy?'Creating…':'Create admin account'}</button></div>
      </form>
      <div className="admin-list-heading"><h3>Registered admins ({admins.length})</h3><button onClick={loadAdmins}>Refresh list</button></div>
      <div className="admin-question-list">{admins.map(admin=><article key={admin.id}><div><span>Administrator</span><b>{admin.full_name}</b><small>{admin.contact_email || 'Email unavailable'} · Created {new Date(admin.created_at).toLocaleDateString()}</small></div></article>)}{!admins.length&&<p className="admin-footnote">No admin profiles loaded yet.</p>}</div>
      <p className="admin-footnote">Passwords are not shown or stored here after account creation. Share login details directly with the new admin.</p>
    </section>}
    {tab === 'questions' && <section className="admin-panel">
      <div className="admin-panel-heading"><div><h2>{editingId ? 'Edit question' : 'Create a question'}</h2><p>Add a question with its answer, marking scheme and optional image URL.</p></div><div className="admin-tools"><button onClick={exportTemplate}>Download CSV template</button><button onClick={exportQuestions}>Export CSV</button><button onClick={exportQuestionsXlsx}>Export Excel</button><button onClick={printQuestionBank} disabled={!questions.length}>Print / Save PDF</button><label className="admin-upload">Import CSV / Excel<input type="file" accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" onChange={importCSV} /></label></div></div>
      <form className="admin-form" onSubmit={saveQuestion}>
        <label>Subject<select value={form.subject} onChange={(e)=>update('subject',e.target.value)}><option>Physics</option><option>Chemistry</option><option>Mathematics</option></select></label>
        <label>Chapter<input value={form.chapter} onChange={(e)=>update('chapter',e.target.value)} placeholder="e.g. Kinematics" required /></label>
        <label>Topic<input value={form.topic} onChange={(e)=>update('topic',e.target.value)} placeholder="Optional topic" /></label>
        <label>Difficulty<select value={form.difficulty} onChange={(e)=>update('difficulty',e.target.value)}><option>Easy</option><option>Medium</option><option>Hard</option></select></label>
        <label>Question type<select value={form.type} onChange={(e)=>{const type=e.target.value; if(!['Multiple Correct','Paragraph Multiple Correct'].includes(type)&&form.markingScheme==='jee-advanced-multiple-correct') updateMarkingScheme('custom'); update('type',type)}}><option>Single Correct</option><option>Multiple Correct</option><option>Numerical</option><option>Matrix Match</option><option>Paragraph Single Correct</option><option>Paragraph Multiple Correct</option></select></label>
        <label className="wide">Question statement<textarea value={form.statement} onChange={(e)=>update('statement',e.target.value)} required rows="4" placeholder="Enter the complete question..." /></label>
        {form.type.startsWith('Paragraph') && <><label className="wide">Common paragraph / comprehension passage<textarea rows="5" value={form.passage} onChange={(e)=>update('passage',e.target.value)} placeholder="Paste the shared passage used by this question..." required /></label><label>Passage group ID<input value={form.passageGroup} onChange={(e)=>update('passageGroup',e.target.value)} placeholder="e.g. PHY-PASSAGE-01" /></label></>}
        {['Single Correct','Multiple Correct','Paragraph Single Correct','Paragraph Multiple Correct'].includes(form.type) && <div className="admin-options wide">{form.options.map((option,i)=><label key={i}>Option {String.fromCharCode(65+i)}<input value={option} onChange={(e)=>update('options',form.options.map((v,j)=>j===i?e.target.value:v))} required /></label>)}</div>}
        {['Multiple Correct','Paragraph Multiple Correct'].includes(form.type) && <fieldset className="admin-advanced-field wide"><legend>Correct options (select all that apply)</legend><div className="admin-checks">{['A','B','C','D'].map((letter)=><label key={letter}><input type="checkbox" checked={(form.correctAnswers||[]).includes(letter)} onChange={(e)=>update('correctAnswers',e.target.checked?[...(form.correctAnswers||[]),letter]:(form.correctAnswers||[]).filter((v)=>v!==letter))}/>{letter}</label>)}</div></fieldset>}
        {form.type === 'Matrix Match' && <><label className="wide">Matrix rows / columns<textarea rows="4" value={form.matrixRows} onChange={(e)=>update('matrixRows',e.target.value)} placeholder="Enter Column I and Column II items, one per line..." /></label><label className="wide">Correct matching<textarea rows="3" value={form.matrixAnswers} onChange={(e)=>update('matrixAnswers',e.target.value)} placeholder="e.g. A-2, B-4, C-1, D-3" /></label></>}
        {!['Multiple Correct','Paragraph Multiple Correct','Matrix Match'].includes(form.type) && <label>Correct answer{['Single Correct','Paragraph Single Correct'].includes(form.type)?<select value={form.correctAnswer} onChange={(e)=>update('correctAnswer',e.target.value)}>{['A','B','C','D'].map((v)=><option key={v}>{v}</option>)}</select>:<input value={form.correctAnswer} onChange={(e)=>update('correctAnswer',e.target.value)} placeholder="Exact numerical value / accepted answer" />}</label>}
        <label>Marks<input type="number" value={form.marks} onChange={(e)=>updateMarkValue('marks',Number(e.target.value))} /></label>
        <label>Negative marks<input type="number" step="0.25" value={form.negativeMarks} onChange={(e)=>updateMarkValue('negativeMarks',Number(e.target.value))} /></label>
        <label>Partial-credit marks<input type="number" step="0.25" value={form.partialMarks} onChange={(e)=>updateMarkValue('partialMarks',Number(e.target.value))} /></label>
        <label>Marking scheme<select value={form.markingScheme} onChange={(e)=>updateMarkingScheme(e.target.value)}><option value="custom">Custom / per-question</option><option value="full-or-zero">Full marks or zero</option><option value="partial">Partial credit enabled</option>{['Multiple Correct','Paragraph Multiple Correct'].includes(form.type) && <option value="jee-advanced-multiple-correct">JEE Advanced multiple correct (+4 / −2; +1 per correct selection)</option>}</select></label>
        {form.markingScheme === 'jee-advanced-multiple-correct' && <p className="admin-footnote wide">Auto-filled: +4 if all correct choices are selected; +1 per correct selected choice if no wrong choice is selected; −2 if any wrong choice is selected. You can change the marks above to switch to a custom rule.</p>}
        <label>Question diagram/image (optional)<input type="file" accept="image/png,image/jpeg,image/webp" onChange={(e)=>setQuestionImageFile(e.target.files?.[0]||null)} /><small>PNG, JPG or WebP · max 5 MB. A new upload replaces the current image; you can also paste an existing image URL below.</small>{questionImageFile&&<small>Selected: {questionImageFile.name}</small>}</label>
        <label>Image URL (optional)<input value={form.imageUrl} onChange={(e)=>update('imageUrl',e.target.value)} placeholder="https://..." /></label>
        <label className="wide">Solution / explanation<textarea rows="3" value={form.solution} onChange={(e)=>update('solution',e.target.value)} /></label>
        <div className="admin-form-actions wide"><button className="admin-primary" type="submit" disabled={contentBusy || contentLoading}>{contentBusy?'Saving…':editingId?'Update question':'Save question'}</button>{editingId&&<button type="button" onClick={()=>{setEditingId(null);setForm(blank);setQuestionImageFile(null)}}>Cancel edit</button>}</div>
      </form>
      <div className="admin-list-heading"><h3>Saved questions ({questions.length})</h3><input value={search} onChange={(e)=>setSearch(e.target.value)} placeholder="Search questions..." /></div>
      <div className="admin-question-list">{filtered.map((q)=><article key={q.id}><div><span>{q.subject} · {q.chapter} · {q.difficulty}</span><b>{q.statement}</b><small>{q.type} · Answer: {(q.correctAnswers||[]).length ? q.correctAnswers.join(', ') : q.correctAnswer} · +{q.marks} / −{q.negativeMarks} · Partial: {q.partialMarks||0}</small></div><div><button onClick={()=>editQuestion(q)}>Edit</button><button className="danger" onClick={()=>removeQuestion(q.id)}>Delete</button></div></article>)}</div>
    </section>}
    {tab === 'tests' && <section className="admin-panel"><div className="admin-panel-heading"><div><h2>{editingTestId ? 'Edit test' : 'Test builder'}</h2><p>Create a draft or schedule a shared exam window for students. Admins can update a live test too.</p></div><div className="admin-tools"><button type="button" onClick={exportTests} disabled={!tests.length}>Export CSV</button><button type="button" onClick={exportTestsXlsx} disabled={!tests.length}>Export Excel</button><span className="admin-count">{questions.length} questions available</span></div></div>
      <form className="admin-form" onSubmit={createTest}><label className="wide">Test name<input required value={testForm.name} onChange={(e)=>setTestForm({...testForm,name:e.target.value})} placeholder="e.g. JEE Main Full Syllabus Test 01" /></label><label>Exam type<select value={testForm.examType} onChange={(e)=>setTestForm({...testForm,examType:e.target.value})}><option>JEE Main</option><option>JEE Advanced</option></select></label>{testForm.examType==='JEE Advanced' && <><label>Advanced paper<select value={testForm.paper} onChange={(e)=>setTestForm({...testForm,paper:e.target.value})}><option>Paper 1</option><option>Paper 2</option><option>Both papers</option></select></label><label>Default marking scheme<select value={testForm.markingSchemePreset} onChange={(e)=>setTestForm({...testForm,markingSchemePreset:e.target.value})}><option>Custom per question</option><option>Full marks or zero</option><option>Partial credit enabled</option></select></label></>}<label>Exam duration (minutes)<input type="number" min="1" value={testForm.duration} onChange={(e)=>setTestForm({...testForm,duration:Number(e.target.value)})}/></label><label>Selected question count<input type="number" value={selectedQuestionIds.length} readOnly /></label><label>Total marks<input type="number" min="1" value={testForm.marks} onChange={(e)=>setTestForm({...testForm,marks:Number(e.target.value)})}/></label><label className="wide">Scheduled start time<input type="datetime-local" value={testForm.startsAt} min={editingTestId ? undefined : toLocalDateTimeInput(new Date(Date.now() + 60000))} onChange={(e)=>{const value=e.target.value;setTestForm({...testForm,startsAt:value,entryClosesAt:value?toLocalDateTimeInput(new Date(new Date(value).getTime()+30*60000)):''})}}/><small>Leave blank to save as draft. When scheduled, students can start from this time.</small></label><label className="wide">Last entry time<input type="datetime-local" value={testForm.entryClosesAt.trim()} min={testForm.startsAt || undefined} onChange={(e)=>setTestForm({...testForm,entryClosesAt:e.target.value})} disabled={!testForm.startsAt}/><small>Choose when new students can no longer enter. Each student gets the full exam duration from their first start, so a 3-hour test with a 30-minute entry window stays open for up to 3½ hours.</small></label><div className="admin-form-actions wide"><button className="admin-primary" disabled={contentBusy || contentLoading}>{contentBusy?'Saving…':editingTestId?'Save test changes':testForm.startsAt?'Schedule test':'Save test draft'}</button>{editingTestId&&<button type="button" onClick={()=>{setEditingTestId(null);setSelectedQuestionIds([]);setTestForm({name:'',examType:'JEE Main',paper:'Both papers',markingSchemePreset:'Custom per question',duration:180,questionCount:75,marks:300,startsAt:'',entryClosesAt:''});setNotice('Test edit cancelled.')}}>Cancel edit</button>}</div></form>
      <div className="admin-test-question-picker"><div><h3 className="admin-subheading">Choose questions</h3><p>Select questions from the bank. Selected: {selectedQuestionIds.length}</p></div><div className="admin-test-question-list">{questions.map((q)=><label key={q.id}><input type="checkbox" checked={selectedQuestionIds.includes(q.id)} onChange={(e)=>setSelectedQuestionIds((old)=>e.target.checked?[...old,q.id]:old.filter((id)=>id!==q.id))}/><span><b>{q.subject} · {q.chapter}</b><small>{q.type} · {q.marks} marks · {q.statement}</small></span></label>)}{!questions.length && <p className="admin-footnote">Question bank is empty. Add questions first.</p>}</div></div>
      <h3 className="admin-subheading">Saved tests ({tests.length})</h3>{tests.map((t)=><article className="admin-row" key={t.id}><div><b>{t.name}</b><span>{t.examType}{t.examType==='JEE Advanced' ? ` · ${t.paper || 'Both papers'} · ${t.markingSchemePreset || 'Custom'}` : ''} · {t.duration} min · {t.questionCount} questions · {t.marks} marks{t.startsAt ? ` · Starts ${new Date(t.startsAt).toLocaleString()}` : ''}{t.entryClosesAt ? ` · Entry closes ${new Date(t.entryClosesAt).toLocaleString()}` : ''}</span></div><span className="draft-pill">{t.status === 'published' && t.startsAt ? (Date.now() < new Date(t.startsAt).getTime() ? 'Scheduled' : Date.now() < new Date(t.endsAt).getTime() ? 'Live' : 'Closed') : t.status}</span><button type="button" onClick={()=>printTest(t)}>Paper PDF</button><button type="button" onClick={()=>printTest(t,true)}>Answer key PDF</button><button type="button" onClick={()=>editTest(t)}>Edit</button></article>)}
      <p className="admin-footnote">One attempt is allowed per student. The entry cutoff and exam duration can be changed by an admin while the test is live; active timers update automatically.</p>
    </section>}
    {tab === 'results' && <section className="admin-panel">
      {selectedAdminTestKey && <button type="button" className="admin-result-back" onClick={()=>{setSelectedAdminTestKey(null);setResultsSearch('')}}>← All exams</button>}
      <div className="admin-panel-heading"><div><h2>{selectedAdminTestKey ? resultGroups.find((group)=>group.key===selectedAdminTestKey)?.title || 'Exam results' : 'Results by exam'}</h2><p>{selectedAdminTestKey ? 'Students are ranked by their best score. Ties share the same rank.' : 'Choose an exam to view its rank-wise student results.'}</p></div><div className="admin-tools"><button type="button" onClick={loadAdminResults}>Refresh</button>{selectedAdminTestKey && <><button type="button" onClick={exportAdminResults} disabled={!rankedAdminResults.length}>Export CSV</button><button type="button" onClick={exportAdminResultsXlsx} disabled={!rankedAdminResults.length}>Export Excel</button><button type="button" onClick={()=>window.print()} disabled={!rankedAdminResults.length}>Print / Save PDF</button></>}</div></div>
      {resultsLoading ? <p className="admin-footnote">Loading submitted results…</p> : !adminResults.length ? <p className="admin-footnote">No submitted student tests are available yet.</p> : !selectedAdminTestKey ? <div className="admin-result-exams">{resultGroups.map((group)=><button className="admin-result-exam" type="button" key={group.key} onClick={()=>setSelectedAdminTestKey(group.key)}><span className="admin-result-exam-icon">↗</span><span className="admin-result-exam-copy"><b>{group.title}</b><small>{group.participants} students · {group.attempts} submissions · Latest {new Date(group.latestAt).toLocaleString()}</small></span><span className="admin-result-exam-open">View ranking →</span></button>)}</div> : <>
        <label className="admin-result-search">Search student<input type="search" value={resultsSearch} onChange={(event)=>setResultsSearch(event.target.value)} placeholder="Name or NSS student ID" /></label>
        {rankedAdminResults.length ? <div className="admin-results-table-wrap"><table className="admin-results-table"><thead><tr><th>Rank</th><th>Student</th><th>Score</th><th>Positive</th><th>Negative</th><th>Correct / wrong / blank</th><th>Subject breakdown</th><th>Submitted</th></tr></thead><tbody>{rankedAdminResults.map((row)=><tr key={row.id}><td><b>#{row.rank}</b></td><td><b>{row.student.full_name || 'Student'}</b><small>{row.student.student_code || ''}</small></td><td><b>{row.score}</b> / {row.maximum_score}</td><td>+{row.positive_marks}</td><td>−{row.negative_marks}</td><td>{row.correct_count} / {row.incorrect_count} / {row.unattempted_count}</td><td>{Object.entries(row.result_data?.resultStats?.bySubject || {}).map(([subject,stats])=><small key={subject}>{subject}: {stats.score} marks · {stats.correct} correct / {stats.incorrect} wrong / {stats.unattempted} blank</small>)}</td><td>{new Date(row.completed_at).toLocaleString()}</td></tr>)}</tbody></table></div> : <p className="admin-footnote">No students match this search.</p>}
      </>}
    </section>}
    {tab === 'ai-import' && <AiPaperImport onImported={async () => { await loadContent(); setTab('tests') }} />}
    {tab === 'resources' && <section className="admin-panel"><div className="admin-panel-heading"><div><h2>Chapter-wise resources</h2><p>Attach Drive, Docs, PDF or other study links to a subject and chapter.</p></div></div><form className="admin-form" onSubmit={addResource}><label>Subject<select value={resourceForm.subject} onChange={(e)=>setResourceForm({...resourceForm,subject:e.target.value})}><option>Physics</option><option>Chemistry</option><option>Mathematics</option></select></label><label>Chapter<input required value={resourceForm.chapter} onChange={(e)=>setResourceForm({...resourceForm,chapter:e.target.value})}/></label><label>Resource title<input required value={resourceForm.title} onChange={(e)=>setResourceForm({...resourceForm,title:e.target.value})}/></label><label>Resource URL<input type="url" required value={resourceForm.url} onChange={(e)=>setResourceForm({...resourceForm,url:e.target.value})}/></label><div className="admin-form-actions wide"><button className="admin-primary" disabled={contentBusy || contentLoading}>{contentBusy?'Saving…':'Add resource'}</button></div></form><h3 className="admin-subheading">Saved links ({resources.length})</h3>{resources.map((r)=><article className="admin-row" key={r.id}><div><b>{r.subject} · {r.chapter}</b><a href={r.url} target="_blank" rel="noreferrer">{r.title}</a></div><button className="danger" onClick={()=>deleteResource(r.id)}>Remove</button></article>)}</section>}
    {tab === 'site-content' && <section className="admin-panel site-content-admin">
      <div className="admin-panel-heading"><div><h2>Manage website sections</h2><p>Changes are saved to Supabase and shown on the student homepage.</p></div></div>
      <article className="site-edit-card"><span className="admin-kicker">GALLERY</span><h3>Gallery content</h3><div className="admin-form"><label className="wide">Section title<input maxLength="120" value={siteContent.gallery.title} onChange={(e)=>updateSiteField('gallery','title',e.target.value)} /></label><label className="wide">Description<textarea rows="2" maxLength="500" value={siteContent.gallery.description} onChange={(e)=>updateSiteField('gallery','description',e.target.value)} /></label><div className="admin-form-actions wide"><button className="admin-primary" type="button" disabled={contentBusy} onClick={()=>saveSiteSection('gallery')}>{contentBusy?'Saving…':'Save gallery text'}</button></div></div>
        <form className="admin-form site-photo-form" onSubmit={addGalleryPhoto}><label>Photo title<input maxLength="120" value={galleryPhotoTitle} onChange={(e)=>setGalleryPhotoTitle(e.target.value)} placeholder="Event or initiative" /></label><label>Upload photo<input type="file" accept="image/png,image/jpeg,image/webp" onChange={(e)=>setGalleryPhotoFile(e.target.files?.[0]||null)} /><small>PNG, JPG or WebP · max 5 MB</small></label><div className="admin-form-actions wide"><button className="admin-primary" disabled={contentBusy}>{contentBusy?'Saving…':'Add photo'}</button></div></form>
        <div className="site-gallery-admin-grid">{(siteContent.gallery.items||[]).map((item,index)=><article key={`${item.image_url}-${index}`}><img src={item.image_url} alt={item.title||'Gallery photo'} /><div><b>{item.title}</b><button className="danger" type="button" onClick={()=>removeGalleryPhoto(index)}>Remove from gallery</button></div></article>)}</div>
      </article>
      <article className="site-edit-card"><span className="admin-kicker">ABOUT US</span><h3>About section</h3><div className="admin-form"><label>Eyebrow<input maxLength="100" value={siteContent.about.eyebrow} onChange={(e)=>updateSiteField('about','eyebrow',e.target.value)} /></label><label>Contact email<input type="email" maxLength="254" value={siteContent.about.contact_email} onChange={(e)=>updateSiteField('about','contact_email',e.target.value)} /></label><label className="wide">Heading<input maxLength="160" value={siteContent.about.heading} onChange={(e)=>updateSiteField('about','heading',e.target.value)} /></label><label className="wide">About text<textarea rows="4" maxLength="2000" value={siteContent.about.body} onChange={(e)=>updateSiteField('about','body',e.target.value)} /></label><div className="admin-form-actions wide"><button className="admin-primary" type="button" disabled={contentBusy} onClick={()=>saveSiteSection('about')}>{contentBusy?'Saving…':'Save About section'}</button></div></div></article>
      <article className="site-edit-card"><span className="admin-kicker">MENTORSHIP</span><h3>Mentorship section</h3><div className="admin-form"><label>Eyebrow<input maxLength="100" value={siteContent.mentorship.eyebrow} onChange={(e)=>updateSiteField('mentorship','eyebrow',e.target.value)} /></label><label>Registration<select value={siteContent.mentorship.registration_enabled?'on':'off'} onChange={(e)=>updateSiteField('mentorship','registration_enabled',e.target.value==='on')}><option value="on">Open</option><option value="off">Closed</option></select></label><label className="wide">Heading<input maxLength="160" value={siteContent.mentorship.heading} onChange={(e)=>updateSiteField('mentorship','heading',e.target.value)} /></label><label className="wide">Description<textarea rows="3" maxLength="1000" value={siteContent.mentorship.description} onChange={(e)=>updateSiteField('mentorship','description',e.target.value)} /></label><label className="wide">Program details<textarea rows="2" maxLength="1000" value={siteContent.mentorship.program_details} onChange={(e)=>updateSiteField('mentorship','program_details',e.target.value)} /></label><label>Eligibility<textarea rows="2" maxLength="500" value={siteContent.mentorship.eligibility} onChange={(e)=>updateSiteField('mentorship','eligibility',e.target.value)} /></label><label>Schedule<textarea rows="2" maxLength="500" value={siteContent.mentorship.schedule} onChange={(e)=>updateSiteField('mentorship','schedule',e.target.value)} /></label><div className="admin-form-actions wide"><button className="admin-primary" type="button" disabled={contentBusy} onClick={()=>saveSiteSection('mentorship')}>{contentBusy?'Saving…':'Save Mentorship section'}</button></div></div></article>
    </section>}
      <footer className="admin-footer">NSS JEE Cell · Shared Supabase content · Use the downloaded CSV or Excel files for records and offline reuse; use Print / Save PDF for result reports.</footer>
  </div>
}
export default Admin

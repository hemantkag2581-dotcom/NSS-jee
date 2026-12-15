import sourcePaper from './jee-main-2026-apr-5-shift-1.json'
const subjects = ['Physics', 'Chemistry', 'Mathematics']
const sections = subjects.flatMap((subject) => {
  const subjectQuestions = sourcePaper.questions.filter((question) => question.subject === subject)
  const makeQuestion = (question, index, type) => ({
    id: question.id, number: index + 1, pdfPage: question.sourcePage,
    sourceQuestionNumber: question.questionNumber, text: question.text,
    options: question.options, image: question.image || null, type,
    unavailable: Boolean(question.unavailable), missingNote: question.missingNote || null,
    acceptedOptionIndexes: [], subject,
  })
  return [
    { name: `${subject} - Section A (MCQ)`, subject, type: 'mcq', questions: subjectQuestions.slice(0,20).map((q,i)=>makeQuestion(q,i,'mcq')) },
    { name: `${subject} - Section B (Numerical)`, subject, type: 'numeric', questions: subjectQuestions.slice(20,25).map((q,i)=>makeQuestion(q,i,'numeric')) },
  ]
})
export const jeeMain2026Paper = {
  title: 'JEE MAIN 2026 · 5 APRIL · SHIFT 1', durationSeconds: sourcePaper.durationMinutes * 60,
  totalMarks: sourcePaper.totalMarks, questionCount: sourcePaper.questions.length,
  pdfPageCount: 14, pdfUrl: '/jee-main-2026-apr-5-shift-1.pdf', hasAnswerKey: false, sections,
}

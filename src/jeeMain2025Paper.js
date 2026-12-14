const sectionDefinitions = [
  {
    name: 'Physics - Section A (MCQ)', subject: 'Physics', type: 'mcq', firstId: 7364751526,
    firstOptionId: 7364755186,
    pages: [21, 22, 24, 25, 26, 27, 29, 29, 30, 31, 32, 33, 34, 36, 36, 37, 38, 39, 40, 41],
    answers: [5187, 5193, 5195, 5199, 5202, 5206, 5213, 5216, 5220, 5222, 5226, 5231, 5236, 5240, 5243, 5247, 5250, 5255, 5260, 5263],
  },
  {
    name: 'Physics - Section B (Numerical)', subject: 'Physics', type: 'numeric', firstId: 7364751546,
    pages: [42, 42, 43, 43, 44], answers: [0, 3, 16, 4, 11],
  },
  {
    name: 'Chemistry - Section A (MCQ)', subject: 'Chemistry', type: 'mcq', firstId: 7364751551,
    firstOptionId: 7364755271,
    pages: [46, 46, 47, 47, 48, 49, 50, 52, 53, 54, 55, 56, 57, 58, 59, 60, 61, 62, 64, 65],
    answers: [5271, 5277, 5281, 5285, 5290, 5293, 5297, 5301, 5306, 5307, 5313, 5315, 5319, 5323, [5327, 5330], 5334, 5335, 5342, 5346, 5347],
  },
  {
    name: 'Chemistry - Section B (Numerical)', subject: 'Chemistry', type: 'numeric', firstId: 7364751571,
    pages: [66, 67, 68, 69, 69], answers: [125, 466, 150, 1655, 93],
  },
  {
    name: 'Mathematics - Section A (MCQ)', subject: 'Mathematics', type: 'mcq', firstId: 7364751501,
    firstOptionId: 7364755101,
    pages: [1, 2, 3, 4, 4, 5, 6, 6, 7, 8, 9, 10, 11, 11, 12, 13, 14, 15, 15, 16],
    answers: [5104, 5106, 5109, 5113, 5120, 5123, 5125, 5131, 5135, 5138, 5141, 5146, 5149, 5155, 5159, 5163, 5165, 5169, 5174, 5178],
  },
  {
    name: 'Mathematics - Section B (Numerical)', subject: 'Mathematics', type: 'numeric', firstId: 7364751521,
    pages: [17, 18, 18, 19, 20], answers: [1613, 5, 54, 6, 5],
  },
]

export const jeeMainSections = sectionDefinitions.map((section, sectionIndex) => ({
  ...section,
  questions: section.pages.map((pdfPage, index) => {
    const rawAnswer = section.answers[index]
    const acceptedOptionIds = Array.isArray(rawAnswer) ? rawAnswer : [rawAnswer]
    return {
      id: section.firstId + index,
      number: index + 1,
      pdfPage,
      type: section.type,
      acceptedOptionIds: section.type === 'mcq' ? acceptedOptionIds : [],
      acceptedOptionIndexes: section.type === 'mcq'
        ? acceptedOptionIds.map((optionId) => optionId - section.firstOptionId - index * 4)
        : [],
      correctValue: section.type === 'numeric' ? String(rawAnswer) : undefined,
      subject: section.subject,
      sectionIndex,
    }
  }),
}))

export const jeeMainPaper = {
  title: 'JEE Main 2025 · 28 January · Shift 1',
  durationSeconds: 3 * 60 * 60,
  totalMarks: 300,
  questionCount: 75,
  pdfUrl: '/jee-main-2025-jan-28-shift-1.pdf',
  sections: jeeMainSections,
}

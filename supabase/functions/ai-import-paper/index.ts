import { createClient } from 'npm:@supabase/supabase-js@2'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const MAX_PAGE_IMAGE_BASE64 = 5 * 1024 * 1024
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
})

function schema() {
  const text = { type: 'string' }
  const integer = { type: 'integer' }
  const question = {
    type: 'object', additionalProperties: false,
    properties: {
      questionNumber: integer,
      pageNumber: integer,
      subject: { type: 'string', enum: ['Physics', 'Chemistry', 'Mathematics'] },
      chapter: text, topic: text,
      type: { type: 'string', enum: ['Single Correct', 'Multiple Correct', 'Numerical', 'Matrix Match', 'Paragraph Single Correct', 'Paragraph Multiple Correct'] },
      statement: text, passage: text, passageGroup: text,
      options: { type: 'array', items: { type: 'object', additionalProperties: false, properties: { key: text, text }, required: ['key', 'text'] } },
      correctAnswer: text,
      correctAnswers: { type: 'array', items: text },
      matrixRows: text, matrixAnswers: text, solution: text,
      answerSource: { type: 'string', enum: ['provided_key', 'ai_inferred', 'missing'] },
      confidence: { type: 'string', enum: ['high', 'medium', 'low'] },
      warning: text,
      hasVisual: { type: 'boolean' },
      visualPage: integer,
      visualBox: { type: 'object', additionalProperties: false, properties: { x: integer, y: integer, width: integer, height: integer }, required: ['x', 'y', 'width', 'height'] },
    },
    required: ['questionNumber','pageNumber','subject','chapter','topic','type','statement','passage','passageGroup','options','correctAnswer','correctAnswers','matrixRows','matrixAnswers','solution','answerSource','confidence','warning','hasVisual','visualPage','visualBox'],
  }
  return {
    type: 'object', additionalProperties: false,
    properties: { paperTitle: text, durationMinutes: integer, questions: { type: 'array', items: question } },
    required: ['paperTitle','durationMinutes','questions'],
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (req.method !== 'POST') return json({ error: 'Method not allowed.' }, 405)

  const authorization = req.headers.get('Authorization')
  if (!authorization) return json({ error: 'Admin sign-in is required.' }, 401)

  const url = Deno.env.get('SUPABASE_URL')!
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
  const caller = createClient(url, anonKey, {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false, autoRefreshToken: false },
  })
  const { data: callerData, error: callerError } = await caller.auth.getUser()
  if (callerError || !callerData.user) return json({ error: 'Admin sign-in is required.' }, 401)

  const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } })
  const { data: profile, error: profileError } = await admin.from('profiles').select('role').eq('id', callerData.user.id).maybeSingle()
  if (profileError || profile?.role !== 'admin') return json({ error: 'Only an admin can import a paper.' }, 403)

  try {
    const body = await req.json()
    const apiKey = Deno.env.get('GEMINI_API_KEY')
    if (!apiKey) return json({ error: 'AI import is not configured yet. Add GEMINI_API_KEY to Supabase Function Secrets.' }, 503)
    const questionPageImage = typeof body.questionPageImage === 'string' ? body.questionPageImage : ''
    const pageNumber = Number(body.pageNumber)
    const totalPdfPages = Number(body.totalPdfPages)
    if (!questionPageImage.startsWith('/9j/') || questionPageImage.length > MAX_PAGE_IMAGE_BASE64) {
      return json({ error: 'The rendered question-page image is invalid or too large. Please retry with a smaller/clearer PDF.' }, 413)
    }
    if (!Number.isInteger(pageNumber) || !Number.isInteger(totalPdfPages) || pageNumber < 1 || pageNumber > totalPdfPages || totalPdfPages > 300) {
      return json({ error: 'The PDF page number is invalid.' }, 400)
    }
    const answerKeyText = typeof body.answerKeyText === 'string' ? body.answerKeyText.slice(0, 16000) : ''
    const input: Array<Record<string, unknown>> = [
      { type: 'image', data: questionPageImage, mime_type: 'image/jpeg' },
      { type: 'text', text: `This image is PDF page ${pageNumber} of ${totalPdfPages} from one JEE paper. Extract EVERY complete question visible on this page, in order. Do not stop after the first question or omit a question sharing this page. Preserve complete wording, all choices, mathematical symbols and units; do not merge questions or invent unreadable text. Classify each question by subject and type. Keep questionNumber as printed. Set pageNumber and visualPage to ${pageNumber}. For essential diagrams, graphs or circuits set hasVisual=true and visualBox to a tight 0-1000 normalized top-left bounding box relative to this full page image; otherwise use a zero box. If a question continues on another page, extract only the readable part and flag that it continues. Report warnings for ambiguous or cut-off content. Include paper title and duration only if visible. ${answerKeyText ? `Use this extracted answer-key text to verify answers; the question page image remains the only source for question wording and options. Mark answerSource=provided_key only when the key clearly supports the answer:\n${answerKeyText}` : 'No answer key text was supplied. Solve only when confident; otherwise leave the answer blank and mark answerSource=missing.'}` },
    ]
    let payload: { output_text?: string; steps?: Array<{ content?: Array<{ type?: string; text?: string }> }>; [key: string]: unknown }
    try {
      let response: Response | null = null
      for (let attempt = 0; attempt < 3; attempt += 1) {
        response = await fetch('https://generativelanguage.googleapis.com/v1beta/interactions', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
          signal: AbortSignal.timeout(125_000),
          body: JSON.stringify({
            model: Deno.env.get('GEMINI_MODEL') || 'gemini-4-hydrogen',
            input,
            response_format: { type: 'text', mime_type: 'application/json', schema: schema() },
            generation_config: { thinking_level: 'low' },
          }),
        })
        payload = await response.json()
        if (response.ok) break
        if (![429, 503].includes(response.status) || attempt === 2) {
          const providerError = payload.error
          const detail = typeof providerError === 'string' ? providerError : providerError && typeof providerError === 'object' && 'message' in providerError ? String(providerError.message) : ''
          console.error('ai-import-paper: Gemini page failed:', response.status, JSON.stringify(payload).slice(0, 1000))
          return json({ error: `AI extraction failed on PDF page ${pageNumber} (HTTP ${response.status})${detail ? `: ${detail.slice(0, 300)}` : '.'}` }, response.status === 503 ? 503 : 502)
        }
        await new Promise((resolve) => setTimeout(resolve, 1200 * (attempt + 1)))
      }
      if (!response?.ok) return json({ error: `AI extraction failed on PDF page ${pageNumber} after retries.` }, 503)
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error)
      console.error(`ai-import-paper: Gemini timed out/failed on page ${pageNumber}:`, detail)
      return json({ error: `AI timed out while reading PDF page ${pageNumber}. Try again; if it repeats, remove the answer-key PDF or try a smaller/clearer scan.` }, 504)
    }
    const outputText = payload.output_text || (payload.steps || []).flatMap((step: { content?: Array<{ type?: string; text?: string }> }) => step.content || []).filter((part: { type?: string }) => part.type === 'text').map((part: { text?: string }) => part.text || '').join('')
    let extracted: { paperTitle?: string; durationMinutes?: number; questions?: Array<Record<string, unknown>> }
    try { extracted = JSON.parse(outputText) } catch { return json({ error: `AI returned unreadable data for PDF page ${pageNumber}. Retry the paper or check this page's scan quality.` }, 502) }
    if (!Array.isArray(extracted.questions)) return json({ error: `AI returned an invalid question list for PDF page ${pageNumber}.` }, 502)
    if (extracted.questions.length > 100) return json({ error: `AI returned too many questions for PDF page ${pageNumber}.` }, 422)
    return json({ paperTitle: extracted.paperTitle || '', durationMinutes: Number(extracted.durationMinutes) || 0, totalPdfPages, pageNumber, questions: extracted.questions })
  } catch (error) {
    console.error('ai-import-paper: unexpected failure:', error instanceof Error ? error.message : String(error))
    return json({ error: error instanceof Error ? error.message : 'Unable to process these PDFs.' }, 500)
  }
})

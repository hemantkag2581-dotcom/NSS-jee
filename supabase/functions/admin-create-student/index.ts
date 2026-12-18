import { createClient } from 'npm:@supabase/supabase-js@2'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
    status, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  })
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405)

  try {
    const authorization = req.headers.get('Authorization')
    if (!authorization) return json({ error: 'Admin sign-in is required.' }, 401)

    const url = Deno.env.get('SUPABASE_URL')!
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    const callerClient = createClient(url, anonKey, {
      global: { headers: { Authorization: authorization } },
      auth: { persistSession: false, autoRefreshToken: false },
    })
    const { data: callerData, error: callerError } = await callerClient.auth.getUser()
    if (callerError || !callerData.user) {
      console.warn('admin-create-student: caller authentication failed:', callerError?.message || 'No user returned')
      return json({ error: 'Admin sign-in is required.' }, 401)
    }

    const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } })
    const { data: callerProfile, error: roleError } = await admin
      .from('profiles').select('role').eq('id', callerData.user.id).maybeSingle()
    if (roleError || callerProfile?.role !== 'admin') {
      console.warn('admin-create-student: admin role check failed:', roleError?.message || 'Caller profile role is not admin')
      return json({ error: 'Only an authorized admin can create student accounts.' }, 403)
    }

    const body = await req.json()
    const fullName = typeof body.fullName === 'string' ? body.fullName.trim() : ''
    const password = typeof body.password === 'string' ? body.password : ''
    if (fullName.length < 2 || fullName.length > 100) return json({ error: 'Enter a student name (2–100 characters).' }, 400)
    if (password.length < 8 || password.length > 72) return json({ error: 'Password must be 8–72 characters long.' }, 400)

    // Supabase Auth requires an email identifier. This private, non-deliverable
    // address is internal only; students sign in with their NSS ID.
    const internalEmail = `nss-${crypto.randomUUID()}@example.com`
    const { data: created, error: createError } = await admin.auth.admin.createUser({
      email: internalEmail,
      password,
      email_confirm: true,
      user_metadata: { full_name: fullName },
    })
    if (createError || !created.user) {
      return json({ error: createError?.message || 'Could not create the student account.' }, 400)
    }

    const { data: profile, error: profileError } = await admin
      .from('profiles').select('id,full_name,student_code,created_at')
      .eq('id', created.user.id).single()
    if (profileError || !profile?.student_code) {
      await admin.auth.admin.deleteUser(created.user.id)
      return json({ error: 'Student profile could not be created. Please try again.' }, 500)
    }

    return json({ student: profile })
  } catch (error) {
    console.error('admin-create-student: unexpected failure:', error instanceof Error ? error.message : String(error))
    return json({ error: 'Unable to create student. Please check the details and try again.' }, 500)
  }
})

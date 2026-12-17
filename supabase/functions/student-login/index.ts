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
    const { studentCode, password } = await req.json()
    if (typeof studentCode !== 'string' || studentCode.trim().length < 3 || studentCode.trim().length > 254) {
      return json({ error: 'Enter your NSS Student ID or registered email.' }, 400)
    }
    const loginId = studentCode.trim()
    const isEmail = loginId.includes('@')
    if (isEmail && !/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(loginId)) {
      return json({ error: 'Invalid Student ID or password.' }, 401)
    }
    if (!isEmail && !/^NSS\\d{2}-\\d{5}$/i.test(loginId)) {
      return json({ error: 'Invalid Student ID or password.' }, 401)
    }
    if (typeof password !== 'string' || password.length < 8) {
      return json({ error: 'Invalid Student ID or password.' }, 400)
    }

    const url = Deno.env.get('SUPABASE_URL')!
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!
    const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } })
    const { data: profile, error: profileError } = await admin
      .from('profiles').select('id,role').eq(isEmail ? 'contact_email' : 'student_code', isEmail ? loginId.toLowerCase() : loginId.toUpperCase()).maybeSingle()

    if (profileError || !profile || profile.role !== 'student') {
      return json({ error: 'Invalid Student ID or password.' }, 401)
    }

    const { data: userData, error: userError } = await admin.auth.admin.getUserById(profile.id)
    if (userError || !userData.user?.email) return json({ error: 'Student account is not ready. Contact the administrator.' }, 401)

    const publicClient = createClient(url, anonKey, { auth: { persistSession: false, autoRefreshToken: false } })
    const { data, error } = await publicClient.auth.signInWithPassword({
      email: userData.user.email,
      password,
    })
    if (error || !data.session) return json({ error: 'Invalid Student ID or password.' }, 401)

    return json({ session: data.session, user: data.user })
  } catch {
    return json({ error: 'Unable to sign in. Check your details and try again.' }, 400)
  }
})

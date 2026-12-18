// CI check: describes the Supabase settings without printing them.
// The anon/publishable key is public anyway, but we only print its type,
// role and whether it belongs to the same project as the URL.
const clean = (v) => (v || '').trim().replace(/^["']|["']$/g, '').trim()
const url = clean(process.env.VITE_SUPABASE_URL)
const key = clean(process.env.VITE_SUPABASE_ANON_KEY)
const ref = (url.match(/^https:\/\/([a-z0-9]+)\.supabase\.co\/?$/) || [])[1]

if (!url) console.log('::warning::VITE_SUPABASE_URL is not set - the site will run in local demo mode')
else if (!ref) console.log(`::warning::VITE_SUPABASE_URL does not look like https://<project-ref>.supabase.co`)
else console.log(`VITE_SUPABASE_URL: set (project ref ${ref})`)

if (!key) console.log('::warning::VITE_SUPABASE_ANON_KEY is not set - the site will run in local demo mode')
else if (key.startsWith('sb_secret_')) console.log('::error::VITE_SUPABASE_ANON_KEY is a SECRET key. Use the publishable or anon public key instead.')
else if (key.startsWith('sb_publishable_')) console.log(`VITE_SUPABASE_ANON_KEY: set (publishable key, ${key.length} characters)`)
else if (key.split('.').length === 3) {
  try {
    const p = JSON.parse(Buffer.from(key.split('.')[1], 'base64url').toString())
    const same = p.ref === ref
    console.log(`VITE_SUPABASE_ANON_KEY: set (legacy JWT, role=${p.role}, project ref ${p.ref}${same ? ', matches the URL' : ''})`)
    if (p.role !== 'anon') console.log('::error::This key is not the anon key. Use the anon public key.')
    if (!same) console.log('::error::This key belongs to a different Supabase project than VITE_SUPABASE_URL.')
  } catch {
    console.log(`::warning::VITE_SUPABASE_ANON_KEY looks like a JWT but could not be read (${key.length} characters) - it may be cut off`)
  }
} else console.log(`::warning::VITE_SUPABASE_ANON_KEY format not recognised (${key.length} characters, starts with "${key.slice(0, 4)}")`)

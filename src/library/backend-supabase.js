// ─────────────────────────────────────────────────────────────
//  CLOUD BACKEND — Supabase (free tier is plenty for one school).
//  Files → Storage bucket "materials" · cards → table "library".
//  Everyone can read; only the signed-in teacher can add / delete.
//  Setup steps + the SQL to paste are in  supabase-setup.sql / README.
// ─────────────────────────────────────────────────────────────
import { createClient } from '@supabase/supabase-js'
import { safeFileName } from './detect'

const URL_ = import.meta.env.VITE_SUPABASE_URL
const KEY = import.meta.env.VITE_SUPABASE_ANON_KEY
const BUCKET = 'materials'
const TABLE = 'library'

// Only this e-mail may sign in as admin (also enforced on the server by is_admin() in supabase-setup.sql).
const ADMIN = (import.meta.env.VITE_ADMIN_EMAIL || '').trim().toLowerCase()
const allowed = (session) => !!session && (!ADMIN || (session.user?.email || '').toLowerCase() === ADMIN)
// storage folders must not contain ":" etc. (override keys look like "item:abc")
const dirOf = (key) => String(key).replace(/[^\w/-]+/g, '_')

const sb = createClient(URL_, KEY)
const publicUrl = (path) => (path ? sb.storage.from(BUCKET).getPublicUrl(path).data.publicUrl : null)

const hydrate = (r) => ({
  id: r.id, kind: r.kind, folderKey: r.folder_key, data: r.data, createdAt: r.created_at,
  filePath: r.file_path, thumbPath: r.thumb_path,
  fileUrl: publicUrl(r.file_path),
  thumbUrl: publicUrl(r.thumb_path),
  downloadUrl: r.file_path ? `${publicUrl(r.file_path)}?download=${encodeURIComponent(r.data?.fileName || '')}` : null,
})

const fail = (error, fallback) => { throw new Error(error?.message || fallback) }

export default {
  mode: 'cloud',

  async init(onAuthChange) {
    const { data } = await sb.auth.getSession()
    if (data.session && !allowed(data.session)) await sb.auth.signOut() // a stale session of someone else
    sb.auth.onAuthStateChange((_e, session) => onAuthChange?.(allowed(session)))
    return { isTeacher: allowed(data.session) }
  },

  async login({ email, password }) {
    const { data, error } = await sb.auth.signInWithPassword({ email: (email || '').trim(), password })
    if (error) fail(error, 'login-failed')
    if (!allowed(data.session)) { await sb.auth.signOut(); throw new Error('not-allowed') }
  },
  async logout() { await sb.auth.signOut() },

  async list() {
    const { data, error } = await sb.from(TABLE).select('*').order('created_at', { ascending: true })
    if (error) fail(error, 'list-failed')
    return data.map(hydrate)
  },

  async add({ id, kind, folderKey, data, file, thumb }) {
    let file_path = null
    let thumb_path = null
    if (file) {
      file_path = `${dirOf(folderKey)}/${id}-${safeFileName(file.name)}`
      const { error } = await sb.storage.from(BUCKET).upload(file_path, file, { contentType: file.type || undefined, cacheControl: '31536000' })
      if (error) fail(error, 'upload-failed')
    }
    if (thumb instanceof Blob) {
      thumb_path = `${dirOf(folderKey)}/${id}-thumb.jpg`
      const { error } = await sb.storage.from(BUCKET).upload(thumb_path, thumb, { contentType: 'image/jpeg', cacheControl: '31536000' })
      if (error) thumb_path = null // a missing thumbnail must never block the upload
    }
    const row = { id, kind, folder_key: folderKey, data: { ...data, fileName: file?.name }, file_path, thumb_path }
    const { data: saved, error } = await sb.from(TABLE).insert(row).select().single()
    if (error) {
      await sb.storage.from(BUCKET).remove([file_path, thumb_path].filter(Boolean)) // don't leave orphans
      fail(error, 'save-failed')
    }
    return hydrate(saved)
  },

  /** Edit a saved record: new data, and optionally a replacement file / cover picture. */
  async update(record, { data, file, thumb, clearThumb }) {
    let file_path = record.filePath || null
    let thumb_path = record.thumbPath || null
    const fresh = [] // uploaded now — removed again if saving fails
    const stale = [] // replaced — removed once saving worked
    const stamp = Date.now()
    if (file) {
      const np = `${dirOf(record.folderKey)}/${record.id}-${stamp}-${safeFileName(file.name)}`
      const { error } = await sb.storage.from(BUCKET).upload(np, file, { contentType: file.type || undefined, cacheControl: '31536000' })
      if (error) fail(error, 'upload-failed')
      fresh.push(np); if (file_path) stale.push(file_path); file_path = np
    }
    if (thumb instanceof Blob) {
      const np = `${dirOf(record.folderKey)}/${record.id}-thumb-${stamp}.jpg`
      const { error } = await sb.storage.from(BUCKET).upload(np, thumb, { contentType: 'image/jpeg', cacheControl: '31536000' })
      if (!error) { fresh.push(np); if (thumb_path) stale.push(thumb_path); thumb_path = np }
    } else if (clearThumb && thumb_path) { stale.push(thumb_path); thumb_path = null }
    const row = { data: { ...data, fileName: file ? file.name : (data?.fileName ?? record.data?.fileName) }, file_path, thumb_path }
    const { data: saved, error } = await sb.from(TABLE).update(row).eq('id', record.id).select().single()
    if (error) {
      if (fresh.length) await sb.storage.from(BUCKET).remove(fresh)
      fail(error, 'save-failed')
    }
    if (stale.length) await sb.storage.from(BUCKET).remove(stale)
    return hydrate(saved)
  },

  async remove(record) {
    const { error } = await sb.from(TABLE).delete().eq('id', record.id)
    if (error) fail(error, 'delete-failed')
    const paths = [record.filePath, record.thumbPath].filter(Boolean)
    if (paths.length) await sb.storage.from(BUCKET).remove(paths)
  },
}

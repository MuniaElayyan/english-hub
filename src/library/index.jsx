// ─────────────────────────────────────────────────────────────
//  LIBRARY — material the teacher adds from the website itself.
//
//  The built-in tree (src/data/resources.js) is merged with the
//  teacher's own folders + items, and the rest of the site simply
//  reads the merged tree from  useLibrary().grades .
//
//  Storage:  Supabase when .env is filled (everyone sees uploads),
//            otherwise this browser's IndexedDB (this device only).
// ─────────────────────────────────────────────────────────────
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { grades as staticGrades, allItems as flatten, countAllItems as countAll } from '../data/resources'
import { teacher as defaultTeacher, siteMeta as defaultMeta } from '../data/site'

const cloudConfigured = !!(import.meta.env.VITE_SUPABASE_URL && import.meta.env.VITE_SUPABASE_ANON_KEY)
const loadBackend = () => (cloudConfigured ? import('./backend-supabase') : import('./backend-local')).then((m) => m.default)

const uid = () => (crypto.randomUUID ? crypto.randomUUID()
  : '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, (c) => (c ^ (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (c / 4)))).toString(16)))

export const AR_ORDINALS = { 1: 'الأول', 2: 'الثاني', 3: 'الثالث', 4: 'الرابع', 5: 'الخامس', 6: 'السادس', 7: 'السابع', 8: 'الثامن', 9: 'التاسع', 10: 'العاشر', 11: 'الحادي عشر', 12: 'الثاني عشر' }
export const EN_NUMBERS = { 1: 'one', 2: 'two', 3: 'three', 4: 'four', 5: 'five', 6: 'six', 7: 'seven', 8: 'eight', 9: 'nine', 10: 'ten', 11: 'eleven', 12: 'twelve' }

export const folderKey = (gradeId, segments = []) => [gradeId, ...segments].join('/')

const slugify = (s) => (s || '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40)

/** Built-in tree + the teacher's records (+ her edits of built-in cards) → one tree. */
function merge(records) {
  const index = new Map()
  const overrides = new Map() // "grade:grade-4" | "folder:grade-4/semester-1" | "item:<id>" → record
  for (const r of records) if (r.kind === 'override') overrides.set(r.folderKey, r)

  const applyItem = (it) => {
    const r = overrides.get(`item:${it.id}`)
    if (!r) return it
    const { hidden, ...p } = r.data
    if (hidden) return null
    const pic = r.thumbUrl || p.thumbUrl
    return {
      ...it, ...p,
      file: r.fileUrl || p.file || it.file,
      downloadUrl: r.downloadUrl || it.downloadUrl,
      thumbnail: pic || it.thumbnail,
      thumbnailFallback: pic ? undefined : it.thumbnailFallback,
      overrideRecord: r, edited: true,
    }
  }
  const clone = (node, key, kind) => {
    const r = overrides.get(`${kind}:${key}`)
    const { hidden, ...p } = r?.data || {}
    if (hidden) return null
    const base = { ...node, ...p, overrideRecord: r, edited: !!r }
    if (node.link) return base
    const copy = { ...base, children: (node.children || []).map((c) => clone(c, `${key}/${c.id}`, 'folder')).filter(Boolean), items: (node.items || []).map(applyItem).filter(Boolean) }
    index.set(key, copy)
    return copy
  }
  const tree = staticGrades.map((g) => clone(g, g.id, 'grade')).filter(Boolean)

  // grades the teacher created
  for (const r of records) {
    if (r.kind !== 'grade' || index.has(r.data.id)) continue
    const g = { ...r.data, children: [], items: [], added: true, record: r }
    tree.push(g)
    index.set(g.id, g)
  }
  tree.sort((a, b) => a.number - b.number)

  // folders first (oldest first, so parents exist before their children)
  for (const r of records) {
    if (r.kind !== 'folder') continue
    const parent = index.get(r.folderKey)
    if (!parent || parent.children.some((c) => c.id === r.data.slug)) continue
    const { slug, ...rest } = r.data
    const node = { ...rest, id: slug, children: [], items: [], added: true, record: r }
    parent.children.push(node)
    index.set(`${r.folderKey}/${node.id}`, node)
  }
  for (const r of records) {
    if (r.kind !== 'item') continue
    const folder = index.get(r.folderKey)
    if (!folder) continue
    folder.items.push({
      ...r.data,
      id: r.id,
      file: r.fileUrl || r.data.file,
      downloadUrl: r.downloadUrl || undefined,
      thumbnail: r.thumbUrl || r.data.thumbUrl || undefined,
      added: true,
      record: r,
    })
  }
  return tree
}

const LibraryContext = createContext(null)

export function LibraryProvider({ children }) {
  const backend = useRef(null)
  const [records, setRecords] = useState([])
  const [isTeacher, setIsTeacher] = useState(false)
  const [ready, setReady] = useState(false)
  const [error, setError] = useState(null)

  useEffect(() => {
    let alive = true
    ;(async () => {
      try {
        const b = await loadBackend()
        backend.current = b
        const { isTeacher: t } = await b.init((signedIn) => alive && setIsTeacher(signedIn))
        if (!alive) return
        setIsTeacher(t)
        setRecords(await b.list())
      } catch (e) {
        console.error('[library]', e)
        if (alive) setError(e.message || String(e))
      } finally { if (alive) setReady(true) }
    })()
    return () => { alive = false }
  }, [])

  const recs = useRef(records)
  recs.current = records

  const grades = useMemo(() => merge(records), [records])

  // site texts the teacher rewrote:  key → { en, ar }
  const texts = useMemo(() => {
    const m = {}
    for (const r of records) if (r.kind === 'text') m[r.folderKey.slice(5)] = r.data
    return m
  }, [records])

  // teacher info + hero video + photo (defaults come from src/data/site.js)
  const site = useMemo(() => {
    const byKey = new Map(records.filter((r) => r.kind === 'setting').map((r) => [r.folderKey, r]))
    const info = byKey.get('site:teacher')?.data || {}
    const video = byKey.get('media:heroVideo')
    const photo = byKey.get('media:teacherPhoto')
    return {
      teacher: { ...defaultTeacher, ...info, photo: photo?.fileUrl || defaultTeacher.photo },
      siteMeta: defaultMeta,
      media: {
        heroVideo: video?.fileUrl || '/videos/hero-classroom.mp4',
        heroPoster: video?.thumbUrl || '/hero-classroom-poster.jpg',
        custom: { heroVideo: !!video, teacherPhoto: !!photo, info: byKey.has('site:teacher') },
      },
    }
  }, [records])

  const login = useCallback(async (cred) => { await backend.current.login(cred); setIsTeacher(true) }, [])
  const logout = useCallback(async () => { await backend.current.logout(); setIsTeacher(false) }, [])

  /** Create the record, or update it when one with this kind + key already exists. */
  const upsert = useCallback(async (kind, key, { data, file, thumb, clearThumb }) => {
    const existing = recs.current.find((r) => r.kind === kind && r.folderKey === key)
    const saved = existing
      ? await backend.current.update(existing, { data: data ?? existing.data, file, thumb, clearThumb })
      : await backend.current.add({ id: uid(), kind, folderKey: key, data: data ?? {}, file, thumb })
    setRecords((r) => (existing ? r.map((x) => (x.id === saved.id ? saved : x)) : [...r, saved]))
    return saved
  }, [])

  const dropRecords = useCallback(async (list) => {
    for (const rec of list) await backend.current.remove(rec)
    const ids = new Set(list.map((x) => x.id))
    setRecords((r) => r.filter((x) => !ids.has(x.id)))
  }, [])

  /** draft = { data, file?, thumb? (Blob | url string | null) } */
  const addItem = useCallback(async (key, { data, file, thumb }) => {
    const payload = { ...data }
    if (typeof thumb === 'string') payload.thumbUrl = thumb
    const rec = await backend.current.add({ id: uid(), kind: 'item', folderKey: key, data: payload, file, thumb })
    setRecords((r) => [...r, rec])
    return rec
  }, [])

  const addFolder = useCallback(async (key, { name, description, icon }, siblings = []) => {
    const taken = new Set(siblings.map((s) => s.id))
    let slug = slugify(name.en) || `folder-${uid().slice(0, 6)}`
    for (let i = 2; taken.has(slug); i++) slug = `${slugify(name.en) || 'folder'}-${i}`
    const rec = await backend.current.add({ id: uid(), kind: 'folder', folderKey: key, data: { slug, name, description, icon } })
    setRecords((r) => [...r, rec])
    return slug
  }, [])

  const addGrade = useCallback(async ({ number, tagline, description }) => {
    const id = `grade-${number}`
    const accents = ['wine', 'green', 'blue']
    const data = {
      id, number,
      name: { en: `Grade ${number}`, ar: `الصف ${AR_ORDINALS[number] || number}` },
      tagline, description,
      accent: accents[number % 3],
    }
    const rec = await backend.current.add({ id: uid(), kind: 'grade', folderKey: 'root', data })
    setRecords((r) => [...r, rec])
    return id
  }, [])

  // ── editing ──────────────────────────────────────────────
  // target = { kind: 'grade' | 'folder' | 'item', key, node }   (key = folder path, "grade-4/semester-1")
  const overrideKey = (t) => (t.kind === 'item' ? `item:${t.node.id}` : t.kind === 'grade' ? `grade:${t.node.id}` : `folder:${t.key}`)

  /** thumb: undefined = keep · Blob = new picture · string = remote picture · null = no picture */
  const prep = (base, patch, thumb) => {
    const data = { ...base, ...patch }
    let blob, clear = false
    if (thumb instanceof Blob) { blob = thumb; delete data.thumbUrl }
    else if (typeof thumb === 'string') { data.thumbUrl = thumb; clear = true }
    else if (thumb === null) { delete data.thumbUrl; clear = true }
    return { data, blob, clear }
  }

  /** Edit anything — cards she added are updated in place, built-in ones get an "override" on top. */
  const saveEdit = useCallback(async (t, { patch = {}, file, thumb } = {}) => {
    if (t.node.added) {
      const rec = t.node.record
      const { data, blob, clear } = prep(rec.data, patch, thumb)
      const saved = await backend.current.update(rec, { data, file, thumb: blob, clearThumb: clear })
      setRecords((r) => r.map((x) => (x.id === saved.id ? saved : x)))
      return saved
    }
    const key = overrideKey(t)
    const existing = recs.current.find((r) => r.kind === 'override' && r.folderKey === key)
    const { data, blob, clear } = prep(existing?.data || {}, patch, thumb)
    return upsert('override', key, { data, file, thumb: blob, clearThumb: clear })
  }, [upsert])

  /** Delete: her own cards are removed (with everything inside); built-in ones are hidden. */
  const deleteNode = useCallback(async (t) => {
    if (!t.node.added) { await saveEdit(t, { patch: { hidden: true } }); return }
    const base = t.kind === 'grade' ? t.node.id : t.key
    const list = t.kind === 'item' ? [t.node.record]
      : recs.current.filter((r) => r.id === t.node.record.id || r.folderKey === base || r.folderKey.startsWith(`${base}/`) || r.folderKey === `folder:${base}` || r.folderKey.startsWith(`folder:${base}/`))
    await dropRecords(list)
  }, [saveEdit, dropRecords])

  /** Undo every edit of a built-in card. */
  const restoreNode = useCallback(async (t) => {
    const rec = recs.current.find((r) => r.kind === 'override' && r.folderKey === overrideKey(t))
    if (rec) await dropRecords([rec])
  }, [dropRecords])

  /** Everything the teacher hid, so it can be brought back. */
  const hiddenList = useMemo(() => records.filter((r) => r.kind === 'override' && r.data?.hidden), [records])
  const unhide = useCallback(async (rec) => { await dropRecords([rec]) }, [dropRecords])

  // ── site texts, teacher info, hero video / photo ──
  const saveText = useCallback((key, value) => upsert('text', `text:${key}`, { data: value }), [upsert])
  const resetText = useCallback(async (key) => {
    const rec = recs.current.find((r) => r.kind === 'text' && r.folderKey === `text:${key}`)
    if (rec) await dropRecords([rec])
  }, [dropRecords])
  const saveTeacher = useCallback((patch) => {
    const existing = recs.current.find((r) => r.kind === 'setting' && r.folderKey === 'site:teacher')
    return upsert('setting', 'site:teacher', { data: { ...(existing?.data || {}), ...patch } })
  }, [upsert])
  const resetTeacher = useCallback(async () => {
    const rec = recs.current.find((r) => r.kind === 'setting' && r.folderKey === 'site:teacher')
    if (rec) await dropRecords([rec])
  }, [dropRecords])
  const saveMedia = useCallback((name, file, thumb) => upsert('setting', `media:${name}`, { data: {}, file, thumb }), [upsert])
  const resetMedia = useCallback(async (name) => {
    const rec = recs.current.find((r) => r.kind === 'setting' && r.folderKey === `media:${name}`)
    if (rec) await dropRecords([rec])
  }, [dropRecords])

  const value = useMemo(() => ({
    grades,
    getGrade: (id) => grades.find((g) => g.id === id),
    allItems: () => flatten(grades),
    countAllItems: () => countAll(grades),
    mode: cloudConfigured ? 'cloud' : 'local',
    ready, error, isTeacher, login, logout, addItem, addFolder, addGrade,
    saveEdit, deleteNode, restoreNode, hiddenList, unhide,
    texts, site, saveText, resetText, saveTeacher, resetTeacher, saveMedia, resetMedia,
  }), [grades, ready, error, isTeacher, login, logout, addItem, addFolder, addGrade, saveEdit, deleteNode, restoreNode, hiddenList, unhide, texts, site, saveText, resetText, saveTeacher, resetTeacher, saveMedia, resetMedia])

  return <LibraryContext.Provider value={value}>{children}</LibraryContext.Provider>
}

export const useLibrary = () => useContext(LibraryContext)

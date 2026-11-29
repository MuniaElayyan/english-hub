import { useMemo, useRef, useState } from 'react'
import { Loader2, Plus, Trash2, Undo2, UploadCloud, Search, Eye, Check } from 'lucide-react'
import Modal from './Modal'
import { useLang } from '../i18n'
import { strings } from '../i18n/strings'
import { useLibrary } from '../library'
import { grades as builtIn } from '../data/resources'
import { thumbFromFile } from '../library/thumbs'

// strings that belong to the editor itself — never offered as "page text"
const ADMIN_KEYS = new Set(['edit', 'editTitle', 'saveChanges', 'savedOk', 'restoreOriginal', 'restoreConfirm', 'descEn', 'descAr', 'titleEn', 'titleAr', 'taglineEn', 'taglineAr', 'iconLabel', 'urlLabel', 'replaceFile', 'fileKept', 'coverAuto', 'coverNone', 'hiddenNote', 'editSection', 'editGradeCard', 'notAllowed', 'siteEditor', 'pageTexts', 'teacherInfo', 'mediaTab', 'hiddenTab', 'searchTexts', 'showAllTexts', 'showPageTexts', 'resetText', 'changed', 'save', 'nothingHidden', 'unhideBtn', 'infoName', 'infoTitle', 'infoSchool', 'infoYears', 'infoEmail', 'infoIntro', 'infoBio', 'infoPhil', 'addParagraph', 'addCard', 'removeLine', 'cardTitle', 'cardText', 'heroVideoLabel', 'heroVideoHint', 'teacherPhotoLabel', 'resetToDefault', 'chooseFile', 'usingCustom', 'usingDefault', 'resetInfoConfirm'].concat(['teacherMode', 'signOut', 'teacherLogin']))

// ── one editable text (English + Arabic) ────────────────────
function TextRow({ k }) {
  const { defaultText } = useLang()
  const { texts, saveText, resetText } = useLibrary()
  const t = useLang().t
  const cur = texts[k]
  const defEn = defaultText(k, 'en'), defAr = defaultText(k, 'ar')
  const [en, setEn] = useState(cur?.en ?? defEn)
  const [ar, setAr] = useState(cur?.ar ?? defAr)
  const [busy, setBusy] = useState(false)
  const dirty = en !== (cur?.en ?? defEn) || ar !== (cur?.ar ?? defAr)
  const rows = (v) => Math.min(6, Math.max(1, Math.ceil((v || '').length / 46)))

  const save = async () => { setBusy(true); try { await saveText(k, { en, ar }) } catch (e) { window.alert(`${t('saveFailed')} ${e.message || ''}`) } finally { setBusy(false) } }
  const reset = async () => { setBusy(true); try { await resetText(k); setEn(defEn); setAr(defAr) } finally { setBusy(false) } }

  return (
    <div className="sp-row">
      <div className="sp-key"><code>{k}</code>{cur && <span className="chip outline">{t('changed')}</span>}</div>
      <div className="two-col">
        <textarea className="sp-input" dir="ltr" rows={rows(en)} value={en} onChange={(e) => setEn(e.target.value)} />
        <textarea className="sp-input" dir="rtl" rows={rows(ar)} value={ar} onChange={(e) => setAr(e.target.value)} />
      </div>
      <div className="sp-actions">
        {dirty && <button type="button" className="btn sm" onClick={save} disabled={busy}>{busy ? <Loader2 className="spin" /> : <Check />} {t('save')}</button>}
        {cur && <button type="button" className="btn sm ghost" onClick={reset} disabled={busy}><Undo2 /> {t('resetText')}</button>}
      </div>
    </div>
  )
}

function TextsTab({ pageKeys }) {
  const { t } = useLang()
  const [all, setAll] = useState(false)
  const [q, setQ] = useState('')
  const keys = useMemo(() => {
    const base = (all ? Object.keys(strings.en) : pageKeys).filter((k) => k in strings.en && !ADMIN_KEYS.has(k))
    const needle = q.trim().toLowerCase()
    if (!needle) return base
    return base.filter((k) => k.toLowerCase().includes(needle) || strings.en[k].toLowerCase().includes(needle) || (strings.ar[k] || '').includes(needle))
  }, [all, pageKeys, q])
  return (
    <>
      <div className="sp-bar">
        <label className="sp-search"><Search /><input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('searchTexts')} /></label>
        <button type="button" className="btn sm soft" onClick={() => setAll((a) => !a)}>{all ? t('showPageTexts') : t('showAllTexts')}</button>
      </div>
      {keys.map((k) => <TextRow key={k} k={k} />)}
    </>
  )
}

// ── teacher + site info ─────────────────────────────────────
const Bi = ({ label, en, ar, setEn, setAr, rows = 1 }) => (
  <div className="form-field">
    <span>{label}</span>
    <div className="two-col">
      <textarea className="sp-input" dir="ltr" rows={rows} value={en} onChange={(e) => setEn(e.target.value)} />
      <textarea className="sp-input" dir="rtl" rows={rows} value={ar} onChange={(e) => setAr(e.target.value)} />
    </div>
  </div>
)

function InfoTab() {
  const { t } = useLang()
  const { site, saveTeacher, resetTeacher } = useLibrary()
  const T = site.teacher
  const [f, setF] = useState(() => ({
    name: { ...T.name }, title: { ...T.title }, school: { ...T.school }, intro: { ...T.intro },
    yearsTeaching: T.yearsTeaching, email: T.email,
    bio: Array.from({ length: Math.max(T.bio.en.length, T.bio.ar.length) }, (_, i) => ({ en: T.bio.en[i] || '', ar: T.bio.ar[i] || '' })),
    philosophy: T.philosophy.map((p) => ({ title: { ...p.title }, text: { ...p.text } })),
  }))
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(false)
  const set = (patch) => { setDone(false); setF((x) => ({ ...x, ...patch })) }
  const bi = (key) => ({ en: f[key].en, ar: f[key].ar, setEn: (v) => set({ [key]: { ...f[key], en: v } }), setAr: (v) => set({ [key]: { ...f[key], ar: v } }) })
  const setBio = (i, patch) => set({ bio: f.bio.map((p, j) => (j === i ? { ...p, ...patch } : p)) })
  const setPhil = (i, patch) => set({ philosophy: f.philosophy.map((p, j) => (j === i ? { ...p, ...patch } : p)) })

  const save = async () => {
    setBusy(true)
    try {
      const bio = f.bio.filter((p) => p.en.trim() || p.ar.trim())
      await saveTeacher({
        name: f.name, title: f.title, school: f.school, intro: f.intro, yearsTeaching: f.yearsTeaching.trim(), email: f.email.trim(),
        bio: { en: bio.map((p) => p.en || p.ar), ar: bio.map((p) => p.ar || p.en) },
        philosophy: f.philosophy.filter((p) => p.title.en.trim() || p.title.ar.trim()),
      })
      setDone(true)
    } catch (e) { window.alert(`${t('saveFailed')} ${e.message || ''}`) } finally { setBusy(false) }
  }
  const reset = async () => {
    if (!window.confirm(t('resetInfoConfirm'))) return
    setBusy(true); try { await resetTeacher() } finally { setBusy(false) }
    // re-open with the original values
    window.location.reload()
  }

  return (
    <div className="contact-form" style={{ gap: 16 }}>
      <Bi label={t('infoName')} {...bi('name')} />
      <Bi label={t('infoTitle')} {...bi('title')} />
      <Bi label={t('infoSchool')} {...bi('school')} />
      <div className="two-col">
        <label className="form-field"><span>{t('infoYears')}</span><input type="text" dir="ltr" value={f.yearsTeaching} onChange={(e) => set({ yearsTeaching: e.target.value })} /></label>
        <label className="form-field"><span>{t('infoEmail')}</span><input type="email" dir="ltr" value={f.email} onChange={(e) => set({ email: e.target.value })} /></label>
      </div>
      <Bi label={t('infoIntro')} rows={4} {...bi('intro')} />

      <div className="form-field">
        <span>{t('infoBio')}</span>
        {f.bio.map((p, i) => (
          <div className="sp-row" key={i}>
            <div className="two-col">
              <textarea className="sp-input" dir="ltr" rows={4} value={p.en} onChange={(e) => setBio(i, { en: e.target.value })} />
              <textarea className="sp-input" dir="rtl" rows={4} value={p.ar} onChange={(e) => setBio(i, { ar: e.target.value })} />
            </div>
            <div className="sp-actions"><button type="button" className="btn sm ghost" onClick={() => set({ bio: f.bio.filter((_, j) => j !== i) })}><Trash2 /> {t('removeLine')}</button></div>
          </div>
        ))}
        <button type="button" className="btn sm soft" style={{ alignSelf: 'flex-start' }} onClick={() => set({ bio: [...f.bio, { en: '', ar: '' }] })}><Plus /> {t('addParagraph')}</button>
      </div>

      <div className="form-field">
        <span>{t('infoPhil')}</span>
        {f.philosophy.map((p, i) => (
          <div className="sp-row" key={i}>
            <Bi label={t('cardTitle')} en={p.title.en} ar={p.title.ar} setEn={(v) => setPhil(i, { title: { ...p.title, en: v } })} setAr={(v) => setPhil(i, { title: { ...p.title, ar: v } })} />
            <Bi label={t('cardText')} rows={2} en={p.text.en} ar={p.text.ar} setEn={(v) => setPhil(i, { text: { ...p.text, en: v } })} setAr={(v) => setPhil(i, { text: { ...p.text, ar: v } })} />
            <div className="sp-actions"><button type="button" className="btn sm ghost" onClick={() => set({ philosophy: f.philosophy.filter((_, j) => j !== i) })}><Trash2 /> {t('removeLine')}</button></div>
          </div>
        ))}
        <button type="button" className="btn sm soft" style={{ alignSelf: 'flex-start' }} onClick={() => set({ philosophy: [...f.philosophy, { title: { en: '', ar: '' }, text: { en: '', ar: '' } }] })}><Plus /> {t('addCard')}</button>
      </div>

      <div className="sp-sticky">
        {site.media.custom.info && <button type="button" className="btn sm ghost" onClick={reset} disabled={busy}><Undo2 /> {t('resetToDefault')}</button>}
        <span style={{ flex: 1 }} />
        {done && <span className="sp-ok"><Check /> {t('savedOk')}</span>}
        <button type="button" className="btn" onClick={save} disabled={busy}>{busy ? <Loader2 className="spin" /> : <Check />} {t('saveChanges')}</button>
      </div>
    </div>
  )
}

// ── hero video + teacher photo ──────────────────────────────
function MediaTab() {
  const { t } = useLang()
  const { site, saveMedia, resetMedia, mode } = useLibrary()
  const [busy, setBusy] = useState('')
  const vid = useRef(null), pic = useRef(null)
  const run = async (name, fn) => { setBusy(name); try { await fn() } catch (e) { window.alert(`${t('saveFailed')} ${e.message || ''}`) } finally { setBusy('') } }
  const onVideo = (f) => f && run('video', async () => {
    const r = await thumbFromFile(f, 'video') // the poster is a frame of the video itself
    await saveMedia('heroVideo', f, r.thumb instanceof Blob ? r.thumb : undefined)
  })
  const onPhoto = (f) => f && run('photo', () => saveMedia('teacherPhoto', f))

  return (
    <div className="sp-media">
      <div className="sp-card">
        <h4>{t('heroVideoLabel')} <span className="chip outline">{site.media.custom.heroVideo ? t('usingCustom') : t('usingDefault')}</span></h4>
        <video src={site.media.heroVideo} poster={site.media.heroPoster} muted playsInline controls preload="metadata" />
        <small className="field-hint">{t('heroVideoHint')}</small>
        {mode === 'local' && <small className="field-hint">{t('localNote')}</small>}
        <input ref={vid} type="file" accept="video/mp4,video/webm,.mp4,.webm,.mov" hidden onChange={(e) => { onVideo(e.target.files?.[0]); e.target.value = '' }} />
        <div className="sp-actions">
          <button type="button" className="btn sm" onClick={() => vid.current?.click()} disabled={!!busy}>{busy === 'video' ? <Loader2 className="spin" /> : <UploadCloud />} {t('chooseFile')}</button>
          {site.media.custom.heroVideo && <button type="button" className="btn sm ghost" onClick={() => run('video', () => resetMedia('heroVideo'))} disabled={!!busy}><Undo2 /> {t('resetToDefault')}</button>}
        </div>
      </div>

      <div className="sp-card">
        <h4>{t('teacherPhotoLabel')} <span className="chip outline">{site.media.custom.teacherPhoto ? t('usingCustom') : t('usingDefault')}</span></h4>
        <img src={site.teacher.photo} alt="" />
        <input ref={pic} type="file" accept="image/*" hidden onChange={(e) => { onPhoto(e.target.files?.[0]); e.target.value = '' }} />
        <div className="sp-actions">
          <button type="button" className="btn sm" onClick={() => pic.current?.click()} disabled={!!busy}>{busy === 'photo' ? <Loader2 className="spin" /> : <UploadCloud />} {t('chooseFile')}</button>
          {site.media.custom.teacherPhoto && <button type="button" className="btn sm ghost" onClick={() => run('photo', () => resetMedia('teacherPhoto'))} disabled={!!busy}><Undo2 /> {t('resetToDefault')}</button>}
        </div>
      </div>
    </div>
  )
}

// ── cards that were hidden ──────────────────────────────────
function nameOfKey(key, tx) {
  const [kind, rest] = [key.slice(0, key.indexOf(':')), key.slice(key.indexOf(':') + 1)]
  if (kind === 'grade') return tx(builtIn.find((g) => g.id === rest)?.name) || rest
  if (kind === 'folder') {
    const [gid, ...segs] = rest.split('/')
    let node = builtIn.find((g) => g.id === gid)
    const trail = [node]
    for (const s of segs) { node = node?.children?.find((c) => c.id === s); trail.push(node) }
    return trail.filter(Boolean).map((n) => tx(n.name)).join(' › ') || rest
  }
  const find = (n) => (n.items || []).find((i) => i.id === rest) || (n.children || []).map(find).find(Boolean)
  const it = builtIn.map(find).find(Boolean)
  return it ? tx(it.title) : rest
}

function HiddenTab() {
  const { t, tx } = useLang()
  const { hiddenList, unhide } = useLibrary()
  if (!hiddenList.length) return <p className="muted">{t('nothingHidden')}</p>
  return (
    <div className="sp-hidden">
      {hiddenList.map((r) => (
        <div className="sp-row sp-line" key={r.id}>
          <span dir="auto">{nameOfKey(r.folderKey, tx)}</span>
          <button type="button" className="btn sm soft" onClick={() => unhide(r)}><Eye /> {t('unhideBtn')}</button>
        </div>
      ))}
    </div>
  )
}

/** The site editor: page texts · teacher info · hero video / photo · hidden cards. */
export default function SitePanel({ open, onClose, pageKeys }) {
  const { t } = useLang()
  const [tab, setTab] = useState('texts')
  const tabs = [['texts', t('pageTexts')], ['info', t('teacherInfo')], ['media', t('mediaTab')], ['hidden', t('hiddenTab')]]
  return (
    <Modal open={open} onClose={onClose} title={t('siteEditor')}>
      <div className="sp-tabs" role="tablist">
        {tabs.map(([k, label]) => <button key={k} type="button" role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{label}</button>)}
      </div>
      {tab === 'texts' && <TextsTab pageKeys={pageKeys} />}
      {tab === 'info' && <InfoTab />}
      {tab === 'media' && <MediaTab />}
      {tab === 'hidden' && <HiddenTab />}
    </Modal>
  )
}

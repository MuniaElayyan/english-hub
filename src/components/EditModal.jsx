import { useEffect, useRef, useState } from 'react'
import { Loader2, ImagePlus, RefreshCw, X, Trash2, Undo2, UploadCloud, Check, Film } from 'lucide-react'
import Modal from './Modal'
import Icon, { iconNames } from './Icon'
import { useLang } from '../i18n'
import { useLibrary } from '../library'
import { ACCEPT, typeOfFile, describeUrl, normalizeUrl } from '../library/detect'
import { thumbFromFile, thumbFromLink, thumbFromImage } from '../library/thumbs'

const LINK_TYPES = ['link', 'youtube', 'wordwall', 'facebook', 'game']
const typeNames = { image: 'IMG', pdf: 'PDF', docx: 'DOCX', video: 'MP4', audio: 'AUDIO', file: 'FILE', youtube: 'YouTube', facebook: 'Facebook', wordwall: 'Wordwall', game: 'Game', link: 'Link' }

/** Fetch an already-published file and read it again (to remake its cover picture). */
async function fileFromUrl(src, type) {
  const blob = await (await fetch(src)).blob()
  const name = decodeURIComponent(src.split('?')[0].split('/').pop() || 'file')
  return new File([blob], name, { type: blob.type || undefined })
}

/**
 * Edit any grade / section / card — names, descriptions, icon, link, file and cover picture.
 * target = { kind: 'grade' | 'folder' | 'item', key, node }
 */
export default function EditModal({ target, onClose }) {
  const { t, tx } = useLang()
  const { saveEdit, deleteNode, restoreNode } = useLibrary()
  const { kind, node: n } = target
  const isItem = kind === 'item'
  const isGrade = kind === 'grade'
  const nameOf = isItem ? n.title : n.name

  const [nameEn, setNameEn] = useState(nameOf?.en ?? '')
  const [nameAr, setNameAr] = useState(nameOf?.ar ?? '')
  const [descEn, setDescEn] = useState(n.description?.en ?? '')
  const [descAr, setDescAr] = useState(n.description?.ar ?? '')
  const [tagEn, setTagEn] = useState(n.tagline?.en ?? '')
  const [tagAr, setTagAr] = useState(n.tagline?.ar ?? '')
  const [icon, setIcon] = useState(n.icon || 'Folder')
  const [url, setUrl] = useState(n.url || '')
  const [file, setFile] = useState(null)
  const [thumb, setThumb] = useState(undefined) // undefined = keep · Blob · url · null = none
  const [thumbSrc, setThumbSrc] = useState(null)
  const [reading, setReading] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const fileInput = useRef(null)
  const picInput = useRef(null)

  const showUrl = isItem && LINK_TYPES.includes(n.type) && !n.file
  const canReplaceFile = isItem && !LINK_TYPES.includes(n.type)
  const type = file ? typeOfFile(file) : n.type

  const currentCover = n.thumbnail || (n.type === 'image' ? n.file : null) || (n.type === 'youtube' ? `https://img.youtube.com/vi/${n.youtubeId}/hqdefault.jpg` : null)
  useEffect(() => {
    if (thumb instanceof Blob) { const u = URL.createObjectURL(thumb); setThumbSrc(u); return () => URL.revokeObjectURL(u) }
    setThumbSrc(thumb === undefined ? currentCover : thumb)
  }, [thumb]) // eslint-disable-line react-hooks/exhaustive-deps

  const pickFile = async (f) => {
    if (!f) return
    setFile(f); setErr(''); setReading(true)
    const r = await thumbFromFile(f, typeOfFile(f)) // an image becomes its own cover, a video gives a frame…
    setThumb(r.thumb || null); setReading(false)
  }
  const remake = async () => {
    setReading(true); setErr('')
    try {
      let r = null
      if (file) r = await thumbFromFile(file, type)
      else if (n.file) r = await thumbFromFile(await fileFromUrl(n.file), n.type)
      else if (normalizeUrl(url)) r = await thumbFromLink(describeUrl(normalizeUrl(url)))
      setThumb(r?.thumb || null)
    } catch { setThumb(null) } finally { setReading(false) }
  }
  const customPicture = async (f) => { if (!f) return; try { setThumb(await thumbFromImage(f)) } catch { /* not an image */ } }

  const submit = async (e) => {
    e.preventDefault()
    const a = nameEn.trim(), b = nameAr.trim()
    if (!a && !b) { setErr(t('nameRequired')); return }
    setBusy(true); setErr('')
    try {
      const patch = {}
      const name = { en: a || b, ar: b || a }
      const description = { en: descEn.trim(), ar: descAr.trim() }
      if (isItem) { patch.title = name; patch.description = description } else { patch.name = name; patch.description = description }
      if (isGrade) patch.tagline = { en: tagEn.trim(), ar: tagAr.trim() }
      if (kind === 'folder' && !n.link) patch.icon = icon
      let nextThumb = thumb
      if (showUrl) {
        const clean = normalizeUrl(url)
        if (!clean) { setErr(t('pasteLinkFirst')); setBusy(false); return }
        if (clean !== n.url) {
          const { remoteThumb, ...fields } = describeUrl(clean)
          Object.assign(patch, fields)
          if (nextThumb === undefined) nextThumb = (await thumbFromLink({ ...fields, remoteThumb })).thumb || null
        }
      }
      if (file) patch.type = typeOfFile(file)
      await saveEdit(target, { patch, file, thumb: nextThumb })
      onClose()
    } catch (e2) { setErr(`${t('saveFailed')} ${e2.message || ''}`) } finally { setBusy(false) }
  }

  const del = async () => {
    const msg = n.added ? t('confirmDelete') : `${t('confirmDelete')}\n\n${t('hiddenNote')}`
    if (!window.confirm(`${msg}\n\n${tx(nameOf)}`)) return
    setBusy(true)
    try { await deleteNode(target); onClose() } catch (e2) { setErr(`${t('deleteFailed')} ${e2.message || ''}`); setBusy(false) }
  }
  const restore = async () => {
    if (!window.confirm(t('restoreConfirm'))) return
    setBusy(true)
    try { await restoreNode(target); onClose() } catch (e2) { setErr(`${t('saveFailed')} ${e2.message || ''}`); setBusy(false) }
  }

  return (
    <Modal open onClose={busy ? () => {} : onClose} title={t('editTitle')} subtitle={tx(nameOf)} narrow>
      <form className="contact-form add-form" onSubmit={submit}>
        <div className="two-col">
          <label className="form-field"><span>{isItem ? t('titleEn') : t('nameEn')}</span><input type="text" dir="ltr" value={nameEn} onChange={(e) => setNameEn(e.target.value)} /></label>
          <label className="form-field"><span>{isItem ? t('titleAr') : t('nameAr')}</span><input type="text" dir="rtl" value={nameAr} onChange={(e) => setNameAr(e.target.value)} /></label>
        </div>

        {isGrade && (
          <div className="two-col">
            <label className="form-field"><span>{t('taglineEn')}</span><input type="text" dir="ltr" value={tagEn} onChange={(e) => setTagEn(e.target.value)} /></label>
            <label className="form-field"><span>{t('taglineAr')}</span><input type="text" dir="rtl" value={tagAr} onChange={(e) => setTagAr(e.target.value)} /></label>
          </div>
        )}

        <div className="two-col">
          <label className="form-field"><span>{t('descEn')}</span><textarea rows={3} dir="ltr" value={descEn} onChange={(e) => setDescEn(e.target.value)} /></label>
          <label className="form-field"><span>{t('descAr')}</span><textarea rows={3} dir="rtl" value={descAr} onChange={(e) => setDescAr(e.target.value)} /></label>
        </div>

        {kind === 'folder' && !n.link && (
          <div className="form-field">
            <span>{t('iconLabel')}</span>
            <div className="preset-grid icon-grid">
              {iconNames.map((name) => (
                <button type="button" key={name} className={`preset ${icon === name ? 'on' : ''}`} onClick={() => setIcon(name)} aria-label={name} title={name}><Icon name={name} /></button>
              ))}
            </div>
          </div>
        )}

        {showUrl && (
          <label className="form-field">
            <span>{t('urlLabel')}</span>
            <input type="text" inputMode="url" dir="ltr" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://…" />
          </label>
        )}

        {canReplaceFile && (
          <div className="form-field">
            <span>{t('replaceFile')}</span>
            <input ref={fileInput} type="file" accept={ACCEPT} hidden onChange={(e) => { pickFile(e.target.files?.[0]); e.target.value = '' }} />
            <button type="button" className="btn sm soft" style={{ alignSelf: 'flex-start' }} onClick={() => fileInput.current?.click()}>
              <UploadCloud /> {file ? file.name : t('chooseFile')}
            </button>
            {!file && <small className="field-hint">{t('fileKept')}</small>}
          </div>
        )}

        {isItem && (
          <div className="thumb-preview">
            <div className="tp-img">
              {reading ? <span className="tp-state"><Loader2 className="spin" /> {t('readingSource')}</span>
                : thumbSrc ? <img src={thumbSrc} alt="" />
                : <span className="tp-state"><Film /> {t('coverNone')}</span>}
            </div>
            <div className="tp-side">
              <span className="filetype">{typeNames[type] || type}</span>
              <p>{t('cardPicture')}</p>
              <input ref={picInput} type="file" accept="image/*" hidden onChange={(e) => { customPicture(e.target.files?.[0]); e.target.value = '' }} />
              <div className="tp-actions" style={{ flexWrap: 'wrap' }}>
                <button type="button" className="btn sm soft" onClick={remake} disabled={reading}><RefreshCw /> {t('coverAuto')}</button>
                <button type="button" className="btn sm soft" onClick={() => picInput.current?.click()}><ImagePlus /> {t('choosePicture')}</button>
                {thumbSrc && !reading && <button type="button" className="btn sm ghost" onClick={() => setThumb(null)} aria-label={t('removePicture')}><X /></button>}
              </div>
            </div>
          </div>
        )}

        {err && <p className="form-warn">{err}</p>}

        <div className="modal-foot edit-foot" style={{ padding: 0 }}>
          <button type="button" className="btn sm danger" onClick={del} disabled={busy}><Trash2 /> {t('delete')}</button>
          {!n.added && n.overrideRecord && <button type="button" className="btn sm ghost" onClick={restore} disabled={busy}><Undo2 /> {t('restoreOriginal')}</button>}
          <span style={{ flex: 1 }} />
          <button type="button" className="btn ghost" onClick={onClose} disabled={busy}>{t('cancel')}</button>
          <button type="submit" className="btn" disabled={busy || reading}>{busy ? <Loader2 className="spin" /> : <Check />} {t('saveChanges')}</button>
        </div>
      </form>
    </Modal>
  )
}

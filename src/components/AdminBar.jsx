import { useState } from 'react'
import { SlidersHorizontal } from 'lucide-react'
import SitePanel from './SitePanel'
import { useLang } from '../i18n'
import { useLibrary } from '../library'

/** Floating "Site editor" button — only visible to the signed-in admin. */
export default function AdminBar() {
  const { t, usedKeys } = useLang()
  const { isTeacher } = useLibrary()
  const [open, setOpen] = useState(false)
  const [keys, setKeys] = useState([])
  if (!isTeacher) return null
  return (
    <>
      <button
        type="button" className="admin-fab"
        // snapshot the texts this page showed, before the editor itself adds its own
        onClick={() => { setKeys(usedKeys()); setOpen(true) }}
      >
        <SlidersHorizontal /> {t('siteEditor')}
      </button>
      {open && <SitePanel open onClose={() => setOpen(false)} pageKeys={keys} />}
    </>
  )
}

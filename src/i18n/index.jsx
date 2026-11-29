import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { strings } from './strings'
import { useLibrary } from '../library'

const KEY = 'eh-lang'
const LangContext = createContext(null)

export function LangProvider({ children }) {
  const [lang, setLang] = useState(() => {
    try { return localStorage.getItem(KEY) || 'en' } catch { return 'en' }
  })

  useEffect(() => {
    const html = document.documentElement
    html.setAttribute('lang', lang)
    html.setAttribute('dir', lang === 'ar' ? 'rtl' : 'ltr')
    try { localStorage.setItem(KEY, lang) } catch {}
  }, [lang])

  // texts the teacher rewrote (stored in the library) win over the defaults in strings.js
  const { texts } = useLibrary()
  const used = useRef(new Set()) // keys shown on the current page — the "edit page texts" panel lists these
  const t = useCallback((key) => {
    used.current.add(key)
    return texts?.[key]?.[lang] ?? strings[lang][key] ?? strings.en[key] ?? key
  }, [lang, texts])
  const usedKeys = useCallback(() => [...used.current], [])
  const resetUsed = useCallback(() => { used.current = new Set() }, [])
  const defaultText = useCallback((key, l) => strings[l]?.[key] ?? strings.en[key] ?? '', [])
  /** Resolve a bilingual field: 'text' | { en, ar } */
  const tx = useCallback((v) => (v && typeof v === 'object' ? (v[lang] ?? v.en ?? '') : v ?? ''), [lang])
  const toggle = useCallback(() => setLang((l) => (l === 'ar' ? 'en' : 'ar')), [])

  const value = useMemo(() => ({ lang, setLang, toggle, t, tx, usedKeys, resetUsed, defaultText, isAr: lang === 'ar', dir: lang === 'ar' ? 'rtl' : 'ltr', locale: lang === 'ar' ? 'ar-EG' : 'en-GB' }), [lang, t, tx, toggle, usedKeys, resetUsed, defaultText])
  return <LangContext.Provider value={value}>{children}</LangContext.Provider>
}

export const useLang = () => useContext(LangContext)

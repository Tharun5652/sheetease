import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useState } from 'react'
import { db } from '@/database/db'

/** An object URL for a stored photo, released when no longer shown. */
export function usePhotoUrl(id: string | undefined) {
  const att = useLiveQuery(() => (id ? db.attachments.get(id) : undefined), [id])
  const [url, setUrl] = useState<string>()
  useEffect(() => {
    if (!att?.blob) return setUrl(undefined)
    const u = URL.createObjectURL(att.blob)
    setUrl(u)
    return () => URL.revokeObjectURL(u)
  }, [att])
  return { url, att }
}

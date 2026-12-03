export const LIGHTBOX_SLUG = 'media-gallery-lightbox'

export interface SizeEntry {
  url?: string | null
  width?: number | null
  height?: number | null
  filesize?: number | null
}

export interface MediaDoc {
  id: number
  alt?: string
  filename?: string
  mimeType?: string
  filesize?: number
  url?: string
  thumbnailURL?: string
  width?: number
  height?: number
  createdAt?: string
  updatedAt?: string
  sizes?: Record<string, SizeEntry | undefined>
}

export function isImage(mimeType?: string | null): boolean {
  return !!mimeType?.startsWith('image/')
}

export function isVideo(mimeType?: string | null): boolean {
  return !!mimeType?.startsWith('video/')
}

/** `0:07`, `12:30`, `1:02:03`. Empty for a missing or broken duration. */
export function formatDuration(seconds?: number | null): string {
  if (seconds == null || !Number.isFinite(seconds) || seconds < 0) return ''
  const total = Math.round(seconds)
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = String(total % 60).padStart(2, '0')
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`
}

export function formatBytes(bytes?: number | null): string {
  if (bytes == null) return ''
  if (bytes === 0) return '0 B'
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1048576) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / 1048576).toFixed(1)} MB`
}

export function formatType(mimeType?: string | null): string {
  if (!mimeType) return ''
  const sub = mimeType.split('/')[1] ?? ''
  return sub.replace(/^x-/, '').toUpperCase()
}

export function formatDate(dateStr?: string | null): string {
  if (!dateStr) return ''
  return new Date(dateStr).toLocaleString(undefined, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

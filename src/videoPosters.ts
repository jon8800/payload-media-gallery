import type { CollectionSlug, Payload } from 'payload'

import type { VideoPosterResolver } from './types.js'

/** Key in `collection.custom` that holds the `videoPoster` option. */
export const VIDEO_POSTER_KEY = 'mediaGalleryVideoPoster'

type Doc = Record<string, unknown>

interface FieldLike {
  name?: string
  type?: string
  relationTo?: string | string[]
  hasMany?: boolean
}

interface CollectionConfigLike {
  custom?: Record<string, unknown>
  fields?: unknown[]
}

export function isVideoMime(mimeType: unknown): boolean {
  return typeof mimeType === 'string' && mimeType.startsWith('video/')
}

/** The smallest useful picture URL of an upload document. */
export function pictureUrl(doc: unknown): string | undefined {
  if (!doc || typeof doc !== 'object') return undefined
  const d = doc as {
    sizes?: Record<string, { url?: string | null } | undefined>
    thumbnailURL?: string | null
    url?: string | null
  }
  return d.sizes?.thumbnail?.url || d.thumbnailURL || d.url || undefined
}

function looksLikeUrl(value: string): boolean {
  return /^(https?:)?\/\//.test(value) || value.startsWith('/') || value.startsWith('data:image/')
}

/** Polymorphic relationships store `{ relationTo, value }`. */
function unwrap(value: unknown): { id?: number | string; doc?: Doc; relationTo?: string } {
  if (value == null) return {}
  if (typeof value === 'string' || typeof value === 'number') return { id: value }
  if (typeof value !== 'object') return {}
  const v = value as Doc
  if ('relationTo' in v && 'value' in v) {
    const inner = unwrap(v.value)
    return { ...inner, relationTo: String(v.relationTo) }
  }
  return { doc: v }
}

async function fromField(
  fieldName: string,
  collectionConfig: CollectionConfigLike,
  videos: Doc[],
  payload: Payload,
): Promise<Record<string, string>> {
  const posters: Record<string, string> = {}
  const field = (collectionConfig.fields as FieldLike[] | undefined)?.find((f) => f?.name === fieldName)

  // IDs to look up, grouped by the collection they live in.
  const lookups = new Map<string, Map<string, string[]>>()
  const want = (collection: string, posterId: string, videoId: string) => {
    const byPoster = lookups.get(collection) ?? new Map<string, string[]>()
    byPoster.set(posterId, [...(byPoster.get(posterId) ?? []), videoId])
    lookups.set(collection, byPoster)
  }

  for (const video of videos) {
    const videoId = String(video.id)
    const raw = Array.isArray(video[fieldName]) ? (video[fieldName] as unknown[])[0] : video[fieldName]

    if (typeof raw === 'string' && field?.type !== 'upload' && field?.type !== 'relationship') {
      if (looksLikeUrl(raw)) posters[videoId] = raw
      continue
    }

    const { id, doc, relationTo } = unwrap(raw)
    const url = pictureUrl(doc)
    if (url) {
      posters[videoId] = url
      continue
    }
    if (id == null) continue
    const collection = relationTo ?? (typeof field?.relationTo === 'string' ? field.relationTo : undefined)
    if (collection) want(collection, String(id), videoId)
  }

  await Promise.all(
    [...lookups].map(async ([collection, byPoster]) => {
      const result = await payload.find({
        collection: collection as CollectionSlug,
        where: { id: { in: [...byPoster.keys()] } },
        depth: 0,
        limit: byPoster.size,
        pagination: false,
      })
      for (const posterDoc of result.docs as Doc[]) {
        const url = pictureUrl(posterDoc)
        if (!url) continue
        for (const videoId of byPoster.get(String(posterDoc.id)) ?? []) posters[videoId] = url
      }
    }),
  )

  return posters
}

async function fromFunction(
  resolve: VideoPosterResolver,
  videos: Doc[],
  payload: Payload,
): Promise<Record<string, string>> {
  const posters: Record<string, string> = {}
  await Promise.all(
    videos.map(async (doc) => {
      try {
        const url = await resolve({ doc, payload })
        if (typeof url === 'string' && url) posters[String(doc.id)] = url
      } catch (err) {
        payload.logger?.error?.({ err, msg: `[payload-media-gallery] videoPoster failed for ${String(doc.id)}` })
      }
    }),
  )
  return posters
}

/**
 * Poster URLs for the video documents in `docs`, keyed by document ID.
 * Never throws: a failed lookup only means the tile falls back to the first frame.
 */
export async function resolveVideoPosters({
  collectionConfig,
  docs,
  payload,
}: {
  collectionConfig?: CollectionConfigLike
  docs?: unknown[]
  payload?: Payload
}): Promise<Record<string, string>> {
  const option = collectionConfig?.custom?.[VIDEO_POSTER_KEY] as string | VideoPosterResolver | undefined
  if (!option || !payload || !collectionConfig) return {}

  const videos = (docs ?? []).filter(
    (d): d is Doc => !!d && typeof d === 'object' && isVideoMime((d as Doc).mimeType),
  )
  if (videos.length === 0) return {}

  try {
    return typeof option === 'function'
      ? await fromFunction(option, videos, payload)
      : await fromField(option, collectionConfig, videos, payload)
  } catch (err) {
    payload.logger?.error?.({ err, msg: '[payload-media-gallery] videoPoster lookup failed' })
    return {}
  }
}

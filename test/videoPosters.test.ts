import type { Payload } from 'payload'
import { describe, expect, it, vi } from 'vitest'

import { resolveVideoPosters, VIDEO_POSTER_KEY } from '../src/videoPosters.js'

const docs = [
  { id: 1, mimeType: 'video/mp4', url: '/m/a.mp4', filename: 'a.mp4', poster: 10 },
  { id: 2, mimeType: 'image/jpeg', url: '/m/b.jpg', filename: 'b.jpg', poster: 11 },
  { id: 3, mimeType: 'video/mp4', url: '/m/c.mp4', filename: 'c.mp4', poster: null },
  { id: 4, mimeType: 'video/webm', url: '/m/d.webm', filename: 'd.webm', poster: 12 },
]

function fakePayload(found: Array<Record<string, unknown>> = []) {
  const find = vi.fn(async () => ({ docs: found }))
  const error = vi.fn()
  return { payload: { find, logger: { error } } as unknown as Payload, find, error }
}

function collection(option: unknown, fields: unknown[] = []) {
  return { custom: { [VIDEO_POSTER_KEY]: option }, fields }
}

describe('resolveVideoPosters', () => {
  it('returns nothing without the option', async () => {
    const { payload, find } = fakePayload()
    expect(await resolveVideoPosters({ collectionConfig: { custom: {} }, docs, payload })).toEqual({})
    expect(find).not.toHaveBeenCalled()
  })

  it('looks up an upload field in one query and uses the thumbnail size', async () => {
    const { payload, find } = fakePayload([
      { id: 10, url: '/m/a.jpg', sizes: { thumbnail: { url: '/m/a-400x300.jpg' } } },
      { id: 12, url: '/m/d.jpg', thumbnailURL: '/m/d-thumb.jpg' },
    ])
    const config = collection('poster', [{ name: 'poster', type: 'upload', relationTo: 'media' }])

    const posters = await resolveVideoPosters({ collectionConfig: config, docs, payload })

    expect(posters).toEqual({ '1': '/m/a-400x300.jpg', '4': '/m/d-thumb.jpg' })
    expect(find).toHaveBeenCalledTimes(1)
    expect(find).toHaveBeenCalledWith(
      expect.objectContaining({ collection: 'media', depth: 0, where: { id: { in: ['10', '12'] } } }),
    )
  })

  it('uses a populated document or a polymorphic value without a query', async () => {
    const { payload, find } = fakePayload()
    const config = collection('poster', [{ name: 'poster', type: 'relationship', relationTo: ['media'] }])
    const posters = await resolveVideoPosters({
      collectionConfig: config,
      docs: [
        { id: 1, mimeType: 'video/mp4', poster: { id: 10, url: '/m/a.jpg' } },
        { id: 2, mimeType: 'video/mp4', poster: { relationTo: 'media', value: { id: 11, url: '/m/b.jpg' } } },
      ],
      payload,
    })
    expect(posters).toEqual({ '1': '/m/a.jpg', '2': '/m/b.jpg' })
    expect(find).not.toHaveBeenCalled()
  })

  it('reads a URL from a text field and ignores text that is not a URL', async () => {
    const { payload } = fakePayload()
    const config = collection('posterUrl', [{ name: 'posterUrl', type: 'text' }])
    const posters = await resolveVideoPosters({
      collectionConfig: config,
      docs: [
        { id: 1, mimeType: 'video/mp4', posterUrl: 'https://cdn.example.com/a.jpg' },
        { id: 2, mimeType: 'video/mp4', posterUrl: '/media/b.jpg' },
        { id: 3, mimeType: 'video/mp4', posterUrl: 'not a url' },
      ],
      payload,
    })
    expect(posters).toEqual({ '1': 'https://cdn.example.com/a.jpg', '2': '/media/b.jpg' })
  })

  it('calls a function for video documents only', async () => {
    const { payload } = fakePayload()
    const resolve = vi.fn(({ doc }: { doc: Record<string, unknown> }) =>
      doc.id === 3 ? null : `/posters/${String(doc.filename).replace(/\.\w+$/, '.jpg')}`,
    )
    const posters = await resolveVideoPosters({ collectionConfig: collection(resolve), docs, payload })
    expect(resolve).toHaveBeenCalledTimes(3)
    expect(posters).toEqual({ '1': '/posters/a.jpg', '4': '/posters/d.jpg' })
  })

  it('logs a failing function and keeps the other posters', async () => {
    const { payload, error } = fakePayload()
    const resolve = async ({ doc }: { doc: Record<string, unknown> }) => {
      if (doc.id === 1) throw new Error('boom')
      return '/ok.jpg'
    }
    const posters = await resolveVideoPosters({ collectionConfig: collection(resolve), docs, payload })
    expect(posters).toEqual({ '3': '/ok.jpg', '4': '/ok.jpg' })
    expect(error).toHaveBeenCalledTimes(1)
  })

  it('never throws when the lookup query fails', async () => {
    const { payload, error } = fakePayload()
    ;(payload.find as unknown as ReturnType<typeof vi.fn>).mockRejectedValueOnce(new Error('db down'))
    const config = collection('poster', [{ name: 'poster', type: 'upload', relationTo: 'media' }])
    expect(await resolveVideoPosters({ collectionConfig: config, docs, payload })).toEqual({})
    expect(error).toHaveBeenCalledTimes(1)
  })
})

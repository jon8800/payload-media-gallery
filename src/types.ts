import type { Payload } from 'payload'

/**
 * Finds the poster picture for one video document. Return a URL, or `null`/`undefined` for none.
 * Runs on the server, once for each video on the current gallery page.
 */
export type VideoPosterResolver = (args: {
  /** The video document, read at depth 0. */
  doc: Record<string, unknown>
  payload: Payload
}) => Promise<string | null | undefined> | string | null | undefined

export interface MediaGalleryPluginOptions {
  /** The slug of the upload collection to attach the gallery view to */
  collectionSlug: string
  /**
   * The poster picture for video tiles. Without a poster, a video tile shows the video's first frame.
   *
   * - A field name: a top-level `upload` or `relationship` field (the poster is the related
   *   document's thumbnail or file), or a `text` field that holds a URL.
   * - A function `({ doc, payload }) => url`: runs on the server for each video on the page.
   */
  videoPoster?: string | VideoPosterResolver
}

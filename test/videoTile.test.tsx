import { renderToString } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'

import { formatDuration } from '../src/components/internal.js'
import { createLoadQueue } from '../src/components/loadQueue.js'
import { VideoTile } from '../src/components/VideoTile.js'

describe('createLoadQueue', () => {
  it('runs at most `limit` jobs and starts the next one when a job ends', () => {
    const queue = createLoadQueue(2)
    const started: number[] = []
    const done = [1, 2, 3, 4].map((n) => queue.request(() => started.push(n)))

    expect(started).toEqual([1, 2])
    expect(queue.waiting).toBe(2)

    done[0]!()
    expect(started).toEqual([1, 2, 3])
    expect(queue.running).toBe(2)
  })

  it('drops a waiting job without starting it', () => {
    const queue = createLoadQueue(1)
    const start = vi.fn()
    queue.request(() => {})
    const cancel = queue.request(start)
    cancel()
    expect(queue.waiting).toBe(0)
    expect(start).not.toHaveBeenCalled()
  })

  it('frees a slot once, even when done is called twice', () => {
    const queue = createLoadQueue(1)
    const first = queue.request(() => {})
    const second = vi.fn()
    const third = vi.fn()
    queue.request(second)
    queue.request(third)

    first()
    first()
    expect(second).toHaveBeenCalledTimes(1)
    expect(third).not.toHaveBeenCalled()
    expect(queue.running).toBe(1)
  })
})

describe('formatDuration', () => {
  it.each([
    [0, '0:00'],
    [7.4, '0:07'],
    [59.6, '1:00'],
    [750, '12:30'],
    [3723, '1:02:03'],
  ])('%s seconds -> %s', (seconds, text) => {
    expect(formatDuration(seconds)).toBe(text)
  })

  it('is empty for a missing or broken duration', () => {
    expect(formatDuration(undefined)).toBe('')
    expect(formatDuration(Number.NaN)).toBe('')
    expect(formatDuration(Number.POSITIVE_INFINITY)).toBe('')
  })
})

describe('VideoTile on the server', () => {
  it('renders no <video>, so nothing downloads before the tile is on screen', () => {
    const html = renderToString(<VideoTile url="/m/a.mp4" alt="A" />)
    expect(html).not.toContain('<video')
    expect(html).toContain('<canvas')
    expect(html).toContain('media-gallery__video-badge')
  })

  it('shows a lazy poster picture when there is one', () => {
    const html = renderToString(<VideoTile url="/m/a.mp4" poster="/m/a.jpg" alt="A" />)
    expect(html).toMatch(/<img[^>]*src="\/m\/a\.jpg"/)
    expect(html).toContain('loading="lazy"')
    expect(html).not.toContain('<video')
  })
})

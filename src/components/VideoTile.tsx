'use client'

import { useCallback, useEffect, useRef, useState } from 'react'

import { formatDuration } from './internal.js'
import { videoLoadQueue } from './loadQueue.js'

interface Props {
  url: string
  /** A picture to show instead of the first frame. */
  poster?: string
  alt: string
}

/** Where the first frame is taken. A frame at 0 is often black. */
const FRAME_TIME = 0.1
/** Give up on a video that sends no frame in this time, and free its queue slot. */
const LOAD_TIMEOUT_MS = 12_000
/** The width of the stored first frame. The tile is never wider. */
const FRAME_WIDTH = 640
const HOVER_DELAY_MS = 200

type Phase = 'idle' | 'loading' | 'done' | 'failed'

/** Stops a video element's download and frees its decoder. */
function unload(video: HTMLVideoElement | null) {
  if (!video) return
  video.pause()
  video.removeAttribute('src')
  video.load()
}

function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
}

/**
 * A gallery tile for a video file.
 *
 * - It shows the poster, or else the first frame. The first frame is drawn into a canvas,
 *   then the video element is removed, so an idle tile holds no video connection.
 * - It loads only when the tile is near the screen, and through a shared queue that runs
 *   at most three loads at once.
 * - With a mouse, it plays muted while the pointer rests on the tile. Never under reduced motion.
 */
export function VideoTile({ url, poster, alt }: Props) {
  const rootRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const loaderRef = useRef<HTMLVideoElement>(null)
  const releaseRef = useRef<(() => void) | null>(null)
  const hoverTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  const [phase, setPhase] = useState<Phase>('idle')
  const [hasFrame, setHasFrame] = useState(false)
  const [duration, setDuration] = useState<number>()
  const [playing, setPlaying] = useState(false)
  const [playingVisible, setPlayingVisible] = useState(false)

  // Ask for a queue slot when the tile comes near the screen. Drop the request when the
  // tile scrolls away before its turn, so fast scrolling does not fill the queue.
  useEffect(() => {
    const el = rootRef.current
    if (!el) return
    let granted = false
    let observer: IntersectionObserver | undefined
    const start = () => {
      granted = true
      observer?.disconnect()
      setPhase('loading')
    }

    if (typeof IntersectionObserver === 'undefined') {
      releaseRef.current = videoLoadQueue.request(start)
      return () => releaseRef.current?.()
    }

    observer = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) {
          if (!releaseRef.current) releaseRef.current = videoLoadQueue.request(start)
        } else if (releaseRef.current && !granted) {
          releaseRef.current()
          releaseRef.current = null
        }
      },
      { rootMargin: '200px' },
    )
    observer.observe(el)
    return () => {
      observer?.disconnect()
      releaseRef.current?.()
      releaseRef.current = null
    }
  }, [])

  const finish = useCallback((next: 'done' | 'failed') => {
    unload(loaderRef.current)
    releaseRef.current?.()
    setPhase(next)
  }, [])

  // A video that never answers must not hold its queue slot.
  useEffect(() => {
    if (phase !== 'loading') return
    const timer = setTimeout(() => finish('failed'), LOAD_TIMEOUT_MS)
    return () => clearTimeout(timer)
  }, [phase, finish])

  const onLoadedMetadata = useCallback(() => {
    const video = loaderRef.current
    if (!video) return
    if (Number.isFinite(video.duration)) setDuration(video.duration)
    // With a poster, the video is needed only for its duration.
    if (poster) {
      finish('done')
      return
    }
    video.currentTime = Math.min(FRAME_TIME, (video.duration || 0) / 2)
  }, [poster, finish])

  const onSeeked = useCallback(() => {
    const video = loaderRef.current
    const canvas = canvasRef.current
    if (!video || !canvas || !video.videoWidth) {
      finish('failed')
      return
    }
    const width = Math.min(FRAME_WIDTH, video.videoWidth)
    canvas.width = width
    canvas.height = Math.round((video.videoHeight / video.videoWidth) * width)
    try {
      canvas.getContext('2d')?.drawImage(video, 0, 0, canvas.width, canvas.height)
      setHasFrame(true)
      finish('done')
    } catch {
      finish('failed')
    }
  }, [finish])

  const onPointerEnter = useCallback((e: React.PointerEvent) => {
    if (e.pointerType !== 'mouse' || prefersReducedMotion()) return
    hoverTimer.current = setTimeout(() => setPlaying(true), HOVER_DELAY_MS)
  }, [])

  const onPointerLeave = useCallback(() => {
    if (hoverTimer.current) clearTimeout(hoverTimer.current)
    hoverTimer.current = null
    setPlaying(false)
    setPlayingVisible(false)
  }, [])

  useEffect(
    () => () => {
      if (hoverTimer.current) clearTimeout(hoverTimer.current)
    },
    [],
  )

  const showLabel = !poster && phase === 'failed'

  return (
    <div
      ref={rootRef}
      className="media-gallery__video"
      onPointerEnter={onPointerEnter}
      onPointerLeave={onPointerLeave}
    >
      {poster ? (
        <img src={poster} alt={alt} loading="lazy" />
      ) : (
        <canvas
          ref={canvasRef}
          role="img"
          aria-label={alt}
          className={`media-gallery__video-frame ${hasFrame ? 'media-gallery__video-frame--ready' : ''}`}
        />
      )}

      {showLabel && (
        <div className="media-gallery__file-icon">
          <span>VIDEO</span>
        </div>
      )}

      {phase === 'loading' && (
        <video
          ref={loaderRef}
          className="media-gallery__video-loader"
          src={url}
          preload="metadata"
          muted
          playsInline
          aria-hidden
          tabIndex={-1}
          onLoadedMetadata={onLoadedMetadata}
          onSeeked={onSeeked}
          // `unload` removes the src. Only an error while loading counts.
          onError={(e) => {
            if (e.currentTarget.getAttribute('src')) finish('failed')
          }}
        />
      )}

      {playing && (
        <HoverVideo
          url={url}
          visible={playingVisible}
          onPlaying={() => setPlayingVisible(true)}
          onDuration={setDuration}
        />
      )}

      <span className="media-gallery__video-badge">
        <svg width="10" height="10" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
          <path d="M7 4.5v15a1 1 0 0 0 1.5.86l12.5-7.5a1 1 0 0 0 0-1.72L8.5 3.64A1 1 0 0 0 7 4.5Z" />
        </svg>
        {formatDuration(duration) || <span className="media-gallery__sr-only">Video</span>}
      </span>
    </div>
  )
}

function HoverVideo({
  url,
  visible,
  onPlaying,
  onDuration,
}: {
  url: string
  visible: boolean
  onPlaying: () => void
  onDuration: (seconds: number) => void
}) {
  const ref = useRef<HTMLVideoElement>(null)

  // Set the src here, not as a prop: the cleanup removes it, and under Strict Mode React
  // runs the cleanup once on mount without setting the prop again.
  useEffect(() => {
    const video = ref.current
    if (!video) return
    video.src = url
    void video.play().catch(() => {})
    return () => unload(video)
  }, [url])

  return (
    <video
      ref={ref}
      className={`media-gallery__video-play ${visible ? 'media-gallery__video-play--visible' : ''}`}
      muted
      loop
      playsInline
      aria-hidden
      tabIndex={-1}
      onPlaying={onPlaying}
      onLoadedMetadata={(e) => {
        if (Number.isFinite(e.currentTarget.duration)) onDuration(e.currentTarget.duration)
      }}
    />
  )
}

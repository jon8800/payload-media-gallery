/**
 * Lets at most `limit` jobs run at once. The video tiles use it so a long gallery
 * never opens a video connection for every tile at the same time.
 */
export function createLoadQueue(limit: number) {
  let running = 0
  const waiting: Array<() => void> = []

  function pump() {
    while (running < limit && waiting.length > 0) {
      running++
      waiting.shift()!()
    }
  }

  return {
    /**
     * Calls `start` when a slot is free (at once, if one is free now).
     * Returns `done`: call it when the job ends, or to drop a job that has not started.
     * Calling `done` more than once does nothing.
     */
    request(start: () => void): () => void {
      let state: 'waiting' | 'running' | 'done' = 'waiting'
      const run = () => {
        state = 'running'
        start()
      }
      waiting.push(run)
      pump()

      return () => {
        if (state === 'waiting') {
          const index = waiting.indexOf(run)
          if (index >= 0) waiting.splice(index, 1)
        } else if (state === 'running') {
          running--
          pump()
        }
        state = 'done'
      }
    },
    get running() {
      return running
    },
    get waiting() {
      return waiting.length
    },
  }
}

/** Shared by every video tile on the page. */
export const videoLoadQueue = createLoadQueue(3)

import { useEffect, useState } from 'react'

export function useClock(): Date {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>
    const tick = () => {
      setNow(new Date())
      timer = setTimeout(tick, 1000 - Date.now() % 1000 + 8)
    }
    tick()
    document.addEventListener('visibilitychange', tick)
    return () => {
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', tick)
    }
  }, [])
  return now
}

export function useWakeLock(enabled: boolean): boolean {
  const supported = typeof navigator !== 'undefined' && 'wakeLock' in navigator && typeof navigator.wakeLock.request === 'function'
  useEffect(() => {
    if (!enabled || !supported) return
    let alive = true
    let requesting = false
    let sentinel: WakeLockSentinel | null = null
    const acquire = async () => {
      if (!alive || document.visibilityState !== 'visible' || requesting || (sentinel && !sentinel.released)) return
      requesting = true
      try {
        const lock = await navigator.wakeLock.request('screen')
        if (!alive) await lock.release()
        else sentinel = lock
      } catch {
        // OS and browser may refuse wake lock; the clock still works.
      } finally {
        requesting = false
      }
    }
    const onVisibility = () => {
      if (document.visibilityState === 'visible') void acquire()
      else {
        void sentinel?.release()
        sentinel = null
      }
    }
    void acquire()
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      alive = false
      document.removeEventListener('visibilitychange', onVisibility)
      void sentinel?.release()
    }
  }, [enabled, supported])
  return supported
}

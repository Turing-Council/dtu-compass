import { useEffect, useEffectEvent } from "react"

type Watcher = { onclose: (() => void) | null; destroy: () => void }

/**
 * Android's back gesture closes what lies over the page, instead of leaving the page. A sheet does this by itself (Base UI's
 * Drawer, with the same two limits): only on Android, because elsewhere Escape would close two windows at once, and only
 * where the browser has CloseWatcher. On an iPhone the swipe back still leaves the page.
 */
export function useBackCloses(open: boolean, close: () => void) {
  const closed = useEffectEvent(close)
  useEffect(() => {
    const CloseWatcher = (window as { CloseWatcher?: new () => Watcher }).CloseWatcher
    if (!open || !CloseWatcher || !/android/i.test(navigator.userAgent)) return
    const watcher = new CloseWatcher()
    watcher.onclose = () => closed()
    return () => watcher.destroy()
  }, [open])
}

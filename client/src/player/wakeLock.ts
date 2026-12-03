interface Lock { release(): Promise<void> }
interface WakeLockApi { request(type: 'screen'): Promise<Lock> }

/** Keeps the screen on while possible. Resolves to a function that lets it sleep again. */
export async function keepAwake(): Promise<() => void> {
  const wakeLock = (navigator as { wakeLock?: WakeLockApi }).wakeLock;
  if (!wakeLock) return () => {};
  let lock: Lock | undefined;
  let released = false;
  const drop = () => void lock?.release().catch(() => {});

  const acquire = async () => {
    if (released || document.visibilityState !== 'visible') return;
    try {
      drop();
      lock = await wakeLock.request('screen');
      if (released) drop();
    } catch {
      // refused (e.g. low battery); try again on the next visibility change
    }
  };
  // The browser drops the lock whenever the page is hidden.
  const onVisible = () => void acquire();
  document.addEventListener('visibilitychange', onVisible);
  await acquire();

  return () => {
    released = true;
    document.removeEventListener('visibilitychange', onVisible);
    drop();
  };
}

import { useCallback, useEffect, useState } from 'react';

export function useToast(ms = 3500) {
  const [toast, setToast] = useState<{ text: string } | null>(null);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), ms);
    return () => clearTimeout(t);
  }, [toast, ms]);
  const show = useCallback((text: string) => setToast({ text }), []);
  return [toast?.text ?? '', show] as const;
}

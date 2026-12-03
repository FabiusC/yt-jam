import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';

/**
 * After the host rotates the party code, move this tab to the new one:
 * re-store its credentials under the new code, then replace the URL.
 */
export function useFollowCode(
  base: 'host' | 'j', urlCode: string, stateCode: string | undefined, persist: (code: string) => void,
) {
  const navigate = useNavigate();
  useEffect(() => {
    if (!stateCode || stateCode === urlCode) return;
    persist(stateCode);
    navigate(`/${base}/${stateCode}`, { replace: true });
  }, [stateCode]);
}

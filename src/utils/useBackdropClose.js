import { useRef, useCallback } from 'react';

/**
 * Returns backdrop mouse handlers that only trigger `onClose` when BOTH
 * `mousedown` and `click` occur directly on the backdrop element.
 * Prevents closing modals when a user starts dragging/selecting text inside
 * an input/dialog and releases the mouse button outside on the backdrop.
 */
export function useBackdropClose(onClose, disabled = false) {
  const startedOnBackdropRef = useRef(false);

  const onMouseDown = useCallback((e) => {
    startedOnBackdropRef.current = e.target === e.currentTarget;
  }, []);

  const onClick = useCallback((e) => {
    if (disabled) {
      startedOnBackdropRef.current = false;
      return;
    }
    if (startedOnBackdropRef.current && e.target === e.currentTarget && typeof onClose === 'function') {
      onClose();
    }
    startedOnBackdropRef.current = false;
  }, [onClose, disabled]);

  return { onMouseDown, onClick };
}

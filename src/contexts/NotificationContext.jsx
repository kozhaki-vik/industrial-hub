import React, { createContext, useContext, useState, useCallback, useRef, useEffect } from 'react';

const NotificationContext = createContext(null);

const EXIT_ANIMATION_MS = 240;
const MAX_USER_TOASTS = 4;

export const useNotification = () => useContext(NotificationContext);

export const NotificationProvider = ({ children }) => {
  const [userToasts, setUserToasts] = useState([]);
  const [adminNotifications, setAdminNotifications] = useState([]);

  const userToastsRef = useRef([]);
  const timersRef = useRef(new Map());

  const clearTimer = useCallback((key) => {
    const timer = timersRef.current.get(key);
    if (timer) {
      clearTimeout(timer);
      timersRef.current.delete(key);
    }
  }, []);

  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      timers.forEach((timerId) => clearTimeout(timerId));
      timers.clear();
    };
  }, []);

  const removeNotification = useCallback((id) => {
    clearTimer(`user:dismiss:${id}`);
    if (timersRef.current.has(`user:remove:${id}`)) return;

    setUserToasts((prev) => {
      if (!prev.some((n) => n.id === id)) return prev;
      const next = prev.map((n) => (n.id === id ? { ...n, closing: true } : n));
      userToastsRef.current = next;
      return next;
    });

    const removeTimer = setTimeout(() => {
      timersRef.current.delete(`user:remove:${id}`);
      setUserToasts((prev) => {
        const next = prev.filter((n) => n.id !== id);
        userToastsRef.current = next;
        return next;
      });
    }, EXIT_ANIMATION_MS);
    timersRef.current.set(`user:remove:${id}`, removeTimer);
  }, [clearTimer]);

  const addNotification = useCallback((message, type = 'info', duration = null, title = null) => {
    const effectiveDuration = duration == null
      ? (type === 'error' || type === 'warning' ? 4800 : 3200)
      : duration;

    const existing = userToastsRef.current.find(
      (n) => n.message === message && n.type === type
    );

    let targetId;
    if (existing) {
      targetId = existing.id;
      clearTimer(`user:dismiss:${targetId}`);
      clearTimer(`user:remove:${targetId}`);
      const refreshed = {
        ...existing,
        title,
        duration: effectiveDuration,
        closing: false,
        refreshKey: (existing.refreshKey || 0) + 1,
      };
      const next = userToastsRef.current.map((n) => (n.id === targetId ? refreshed : n));
      userToastsRef.current = next;
      setUserToasts(next);
    } else {
      targetId = `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
      const newToast = {
        id: targetId,
        message,
        type,
        title,
        duration: effectiveDuration,
        closing: false,
        refreshKey: 0,
      };

      let next = [...userToastsRef.current, newToast];
      if (next.length > MAX_USER_TOASTS) {
        const dropped = next.slice(0, next.length - MAX_USER_TOASTS);
        dropped.forEach((n) => {
          clearTimer(`user:dismiss:${n.id}`);
          clearTimer(`user:remove:${n.id}`);
        });
        next = next.slice(next.length - MAX_USER_TOASTS);
      }
      userToastsRef.current = next;
      setUserToasts(next);
    }

    if (effectiveDuration > 0) {
      const dismissTimer = setTimeout(() => {
        timersRef.current.delete(`user:dismiss:${targetId}`);
        removeNotification(targetId);
      }, effectiveDuration);
      timersRef.current.set(`user:dismiss:${targetId}`, dismissTimer);
    }

    return targetId;
  }, [clearTimer, removeNotification]);

  const removeAdminNotification = useCallback((id) => {
    clearTimer(`admin:dismiss:${id}`);
    if (timersRef.current.has(`admin:remove:${id}`)) return;

    setAdminNotifications((prev) => (
      prev.some((n) => n.id === id)
        ? prev.map((n) => (n.id === id ? { ...n, closing: true } : n))
        : prev
    ));

    const removeTimer = setTimeout(() => {
      timersRef.current.delete(`admin:remove:${id}`);
      setAdminNotifications((prev) => prev.filter((n) => n.id !== id));
    }, EXIT_ANIMATION_MS);
    timersRef.current.set(`admin:remove:${id}`, removeTimer);
  }, [clearTimer]);

  const addAdminNotification = useCallback((message, type = 'info', duration = 10000, title = null) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
    const newNotif = { id, message, type, title, duration, closing: false };

    setAdminNotifications((prev) => [...prev, newNotif]);

    if (duration > 0) {
      const dismissTimer = setTimeout(() => {
        timersRef.current.delete(`admin:dismiss:${id}`);
        removeAdminNotification(id);
      }, duration);
      timersRef.current.set(`admin:dismiss:${id}`, dismissTimer);
    }

    return id;
  }, [removeAdminNotification]);

  return (
    <NotificationContext.Provider
      value={{
        notifications: userToasts,
        userToasts,
        adminNotifications,
        addNotification,
        addToast: addNotification,
        removeNotification,
        removeToast: removeNotification,
        addAdminNotification,
        removeAdminNotification,
      }}
    >
      {children}
    </NotificationContext.Provider>
  );
};

// Blip OS lightweight Event Bus — decouples Web Apps, HUD Player, and OS Core.
export function createEventBus() {
  const listeners = new Map();

  function on(event, handler) {
    if (!listeners.has(event)) listeners.set(event, new Set());
    listeners.get(event).add(handler);
    return () => off(event, handler);
  }

  function off(event, handler) {
    listeners.get(event)?.delete(handler);
  }

  function emit(event, payload) {
    const handlers = listeners.get(event);
    if (!handlers) return;
    for (const fn of handlers) {
      try {
        fn(payload);
      } catch (err) {
        console.error(`[BlipOS.bus] listener error on "${event}":`, err);
      }
    }
  }

  return { on, off, emit };
}

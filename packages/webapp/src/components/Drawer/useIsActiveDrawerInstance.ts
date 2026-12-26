import { useEffect, useId, useSyncExternalStore } from 'react';

// Mounted instances of each drawer name, in mount order.
const instancesByName = new Map<string, string[]>();
const listeners = new Set<() => void>();

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

const notify = () => listeners.forEach((listener) => listener());

/**
 * A drawer can be mounted by more than one component: by its page (e.g. the
 * bills list) and by a cross-cutting feature that opens it from any page
 * (e.g. Quick find). The drawer open state is keyed by name only, so every
 * mounted instance would open at once and stack.
 *
 * Returns true for one instance per name only, the most recently mounted.
 * When it unmounts, the previous instance takes over.
 */
export function useIsActiveDrawerInstance(name: string): boolean {
  const instanceId = useId();

  useEffect(() => {
    instancesByName.set(name, [
      ...(instancesByName.get(name) ?? []),
      instanceId,
    ]);
    notify();

    return () => {
      const rest = (instancesByName.get(name) ?? []).filter(
        (id) => id !== instanceId,
      );
      if (rest.length > 0) {
        instancesByName.set(name, rest);
      } else {
        instancesByName.delete(name);
      }
      notify();
    };
  }, [name, instanceId]);

  return useSyncExternalStore(subscribe, () => {
    const instances = instancesByName.get(name);
    return instances?.[instances.length - 1] === instanceId;
  });
}

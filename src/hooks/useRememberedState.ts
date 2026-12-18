"use client";

import { useEffect, useState } from "react";

const remembered = new Map<string, unknown>();

/** useState that keeps its value while moving between pages, until the app is reloaded. */
export function useRememberedState<T>(key: string, initial: T) {
  const [value, setValue] = useState<T>(() => (remembered.has(key) ? (remembered.get(key) as T) : initial));

  useEffect(() => {
    remembered.set(key, value);
  }, [key, value]);

  return [value, setValue] as const;
}

// Small shared request cache: components that ask for the same key share one request and one result.
import { useCallback, useEffect, useRef, useState } from "react";

interface Entry {
  data?: unknown;
  error?: Error;
  promise?: Promise<unknown>;
  updatedAt?: number;
  listeners: Set<() => void>;
  generation: number;
}

const cache = new Map<string, Entry>();

function entry(key: string): Entry {
  let e = cache.get(key);
  if (!e) {
    e = { listeners: new Set(), generation: 0 };
    cache.set(key, e);
  }
  return e;
}

function notify(e: Entry) {
  for (const l of [...e.listeners]) l();
}

function load<T>(key: string, fetcher: (signal: AbortSignal) => Promise<T>, force = false): Promise<unknown> {
  const e = entry(key);
  if (e.promise && !force) return e.promise;
  const gen = ++e.generation;
  const ctl = new AbortController();
  const p = fetcher(ctl.signal)
    .then((data) => {
      if (e.generation === gen) {
        e.data = data;
        e.error = undefined;
        e.updatedAt = Date.now();
      }
      return data;
    })
    .catch((err: Error) => {
      if (e.generation === gen && err.name !== "AbortError") e.error = err;
    })
    .finally(() => {
      if (e.generation === gen) e.promise = undefined;
      notify(e);
    });
  e.promise = p;
  notify(e);
  return p;
}

/** Drop cached results whose key starts with any prefix and refetch those that are on screen. */
export function invalidate(...prefixes: string[]): void {
  for (const [key, e] of cache) {
    if (prefixes.some((p) => key.startsWith(p))) {
      e.data = undefined;
      e.error = undefined;
      e.promise = undefined;
      e.generation++;
      notify(e);
    }
  }
}

export function peek<T>(key: string): T | undefined {
  return cache.get(key)?.data as T | undefined;
}

export interface QueryState<T> {
  data: T | undefined;
  error: Error | undefined;
  loading: boolean;
  updatedAt: number | undefined;
  refetch: () => void;
}

export function useQuery<T>(key: string | null, fetcher: (signal: AbortSignal) => Promise<T>): QueryState<T> {
  const [, force] = useState(0);
  const fetcherRef = useRef(fetcher);
  fetcherRef.current = fetcher;

  useEffect(() => {
    if (!key) return undefined;
    const e = entry(key);
    const l = () => force((n) => n + 1);
    e.listeners.add(l);
    if (e.data === undefined && !e.error && !e.promise) load(key, (s) => fetcherRef.current(s));
    return () => {
      e.listeners.delete(l);
    };
  }, [key]);

  // Refetch after invalidation while mounted.
  const e = key ? cache.get(key) : undefined;
  useEffect(() => {
    if (key && e && e.data === undefined && !e.error && !e.promise) load(key, (s) => fetcherRef.current(s));
  });

  const refetch = useCallback(() => {
    if (key) load(key, (s) => fetcherRef.current(s), true);
  }, [key]);

  return {
    data: e?.data as T | undefined,
    error: e?.error,
    loading: !!key && (!!e?.promise || (e?.data === undefined && !e?.error)),
    updatedAt: e?.updatedAt,
    refetch,
  };
}

export interface MutationState<A extends unknown[], R> {
  run: (...args: A) => Promise<R | undefined>;
  pending: boolean;
  error: Error | undefined;
  result: R | undefined;
  reset: () => void;
}

export function useMutation<A extends unknown[], R>(fn: (...args: A) => Promise<R>): MutationState<A, R> {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<Error | undefined>();
  const [result, setResult] = useState<R | undefined>();
  const fnRef = useRef(fn);
  fnRef.current = fn;
  const run = useCallback(async (...args: A) => {
    setPending(true);
    setError(undefined);
    try {
      const r = await fnRef.current(...args);
      setResult(r);
      return r;
    } catch (err) {
      setError(err as Error);
      return undefined;
    } finally {
      setPending(false);
    }
  }, []);
  const reset = useCallback(() => {
    setError(undefined);
    setResult(undefined);
  }, []);
  return { run, pending, error, result, reset };
}

// Hash router. The URL is the single source of truth for page, study context, shared filters and the open drill-down.
import { useEffect, useState } from "react";

export type PageKey = "overview" | "studies" | "inventory" | "provenance" | "scenarios" | "results" | "validation" | "cars" | "methodology" | "components";

export const PAGES: PageKey[] = ["overview", "studies", "inventory", "provenance", "scenarios", "results", "validation", "cars", "methodology", "components"];

/** Query keys that travel with every navigation (study context and shared filters). */
export const STICKY_KEYS = ["study", "scenario", "stage", "prov", "status", "scope", "q"] as const;

export interface Route {
  page: PageKey;
  query: Record<string, string>;
}

export function parseHash(hash: string): Route {
  const raw = hash.replace(/^#\/?/, "");
  const [path, qs = ""] = raw.split("?");
  const page = (PAGES as string[]).includes(path) ? (path as PageKey) : "overview";
  const query: Record<string, string> = {};
  new URLSearchParams(qs).forEach((v, k) => {
    query[k] = v;
  });
  return { page, query };
}

export function buildHash(page: PageKey, query: Record<string, string | null | undefined>): string {
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(query)) if (v !== null && v !== undefined && v !== "") qs.set(k, v);
  const s = qs.toString();
  return `#/${page}${s ? `?${s}` : ""}`;
}

function current(): Route {
  return parseHash(typeof window === "undefined" ? "" : window.location.hash);
}

export function useRoute(): Route {
  const [route, setRoute] = useState<Route>(current);
  useEffect(() => {
    const onChange = () => setRoute(current());
    window.addEventListener("hashchange", onChange);
    return () => window.removeEventListener("hashchange", onChange);
  }, []);
  return route;
}

function go(hash: string, replace: boolean) {
  if (window.location.hash === hash) return;
  if (replace) {
    window.history.replaceState(null, "", hash);
    window.dispatchEvent(new HashChangeEvent("hashchange"));
  } else {
    window.location.hash = hash;
  }
}

/** Navigate to a page, keeping study context and shared filters unless overridden. */
export function navigate(page: PageKey, extra: Record<string, string | null> = {}, opts: { replace?: boolean } = {}): void {
  const { query } = current();
  const keep: Record<string, string | null> = {};
  for (const k of STICKY_KEYS) if (query[k]) keep[k] = query[k];
  go(buildHash(page, { ...keep, ...extra }), !!opts.replace);
}

/** Patch the current route's query (null removes a key). */
export function setQuery(patch: Record<string, string | null>, opts: { replace?: boolean } = { replace: true }): void {
  const { page, query } = current();
  go(buildHash(page, { ...query, ...patch }), !!opts.replace);
}

export function hrefFor(page: PageKey, extra: Record<string, string | null> = {}): string {
  const { query } = current();
  const keep: Record<string, string | null> = {};
  for (const k of STICKY_KEYS) if (query[k]) keep[k] = query[k];
  return buildHash(page, { ...keep, ...extra });
}

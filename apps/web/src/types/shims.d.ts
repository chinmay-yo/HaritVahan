/*
 * Local type declarations for React 19 (ADR-0006).
 * The offline build environment has react/react-dom but not @types/react, so the subset of the React
 * API used by the workbench is declared here. Application types (props, API payloads) remain strict.
 */
declare module "react" {
  export type ReactNode = any;
  export type ReactElement = any;
  export type Key = string | number;
  export type CSSProperties = { [key: string]: string | number | undefined };
  export type Dispatch<A> = (value: A) => void;
  export type SetStateAction<S> = S | ((prev: S) => S);
  export type RefObject<T> = { current: T };
  export type FC<P = {}> = (props: P & { children?: ReactNode }) => ReactNode;
  export interface Context<T> {
    Provider: (props: { value: T; children?: ReactNode }) => ReactNode;
    Consumer: any;
  }
  export function useState<S>(initial: S | (() => S)): [S, Dispatch<SetStateAction<S>>];
  export function useState<S = undefined>(): [S | undefined, Dispatch<SetStateAction<S | undefined>>];
  export function useEffect(effect: () => void | (() => void), deps?: readonly unknown[]): void;
  export function useLayoutEffect(effect: () => void | (() => void), deps?: readonly unknown[]): void;
  export function useMemo<T>(factory: () => T, deps: readonly unknown[]): T;
  export function useCallback<T extends (...args: any[]) => any>(cb: T, deps: readonly unknown[]): T;
  export function useRef<T>(initial: T): RefObject<T>;
  export function useContext<T>(ctx: Context<T>): T;
  export function createContext<T>(defaultValue: T): Context<T>;
  export function useId(): string;
  export function useReducer<S, A>(reducer: (s: S, a: A) => S, initial: S): [S, Dispatch<A>];
  export function useTransition(): [boolean, (cb: () => void) => void];
  export function startTransition(cb: () => void): void;
  export function memo<T>(component: T): T;
  export const Fragment: any;
  export const StrictMode: any;
  export type ChangeEvent<T = any> = { target: T; currentTarget: T };
  export type KeyboardEvent<T = any> = globalThis.KeyboardEvent & { currentTarget: T };
  export type MouseEvent<T = any> = globalThis.MouseEvent & { currentTarget: T };
  export type FormEvent<T = any> = { preventDefault(): void; currentTarget: T; target: any };
  export type FocusEvent<T = any> = globalThis.FocusEvent & { currentTarget: T };
  const React: any;
  export default React;
}

declare module "react/jsx-runtime" {
  export const jsx: any;
  export const jsxs: any;
  export const Fragment: any;
  export namespace JSX {
    type Element = any;
    interface IntrinsicElements { [name: string]: any }
    interface IntrinsicAttributes { key?: string | number | null }
    interface ElementChildrenAttribute { children: {} }
  }
}

declare module "react-dom/client" {
  export function createRoot(el: Element): { render(node: any): void; unmount(): void };
}

declare namespace JSX {
  type Element = any;
  interface IntrinsicElements { [name: string]: any }
  interface IntrinsicAttributes { key?: string | number | null }
  interface ElementChildrenAttribute { children: {} }
}

declare module "*.module.css" {
  const classes: { readonly [key: string]: string };
  export default classes;
}
declare module "*.css";
declare module "*.woff" {
  const url: string;
  export default url;
}

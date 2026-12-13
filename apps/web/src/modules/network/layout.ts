// Layout for the supply-chain network (ADR-0013). Pure functions: grouping of small inputs, columns by distance from the
// factory gate, a tidy-tree vertical order (no crossing links) and link geometry. Values come from the API unchanged.
import type { SupplyChainNode, SupplyChainResponse } from "../../services/types";

export interface LayoutOptions {
  width: number;
  compact?: boolean;
  /** Parents whose grouped small inputs are shown individually. */
  expanded?: ReadonlySet<string>;
}

export interface LaidNode {
  id: string;
  node: SupplyChainNode;
  /** Synthetic nodes: "group" (several small inputs) or "ghosts" (several excluded inputs). */
  synthetic: "group" | "ghosts" | null;
  members: string[];
  col: number;
  x: number; y: number; w: number; h: number;
  parent: string | null;
}

export interface LaidLink {
  id: string;
  source: string;
  target: string;
  value: number;
  width: number;
  ghost: boolean;
  kind: string;
  path: string;
  length: number;
  col: number;
}

export interface Layout {
  nodes: LaidNode[];
  links: LaidLink[];
  width: number;
  height: number;
  columns: number;
  compact: boolean;
  byId: Record<string, LaidNode>;
}

const GHOST = new Set(["EXCLUDED", "UNRESOLVED"]);
const isGhost = (n: SupplyChainNode) => GHOST.has(n.status);
const isLeafInput = (n: SupplyChainNode) => n.kind === "material" || n.kind === "component";

/** Child order under one parent: product-carrying chains, then energy, then inputs by size, then ghosts. */
export function childRank(n: SupplyChainNode, carriesProduct: boolean): number {
  if (isGhost(n)) return n.status === "UNRESOLVED" ? 3 : 4;
  if (carriesProduct || n.kind === "hub" || n.kind === "freight") return 0;
  if (n.kind === "energy") return 1;
  return 2;
}

function sizeFor(kind: string, compact: boolean) {
  if (kind === "gate") return { w: compact ? 132 : 140, h: compact ? 56 : 64 };
  // Full size leaves room for a second line, so long flow names and routes wrap instead of being cut.
  if (kind === "hub") return { w: compact ? 192 : 204, h: compact ? 40 : 54 };
  // Freight legs and grid power have short titles, so they ask for less width than named materials.
  if (kind === "freight" || kind === "energy") return { w: compact ? 168 : 176, h: compact ? 40 : 54 };
  return { w: compact ? 212 : 224, h: compact ? 40 : 54 };
}

/** Narrowest a node may shrink to (as a share of its preferred width) before the canvas scrolls instead. Full-size
 *  nodes wrap long names onto two lines, so they can give up more width than compact ones. */
const minShrink = (compact: boolean) => (compact ? 0.78 : 0.7);

export function buildLayout(data: SupplyChainResponse, opts: LayoutOptions): Layout {
  const compact = !!opts.compact;
  const expanded = opts.expanded ?? new Set<string>();
  const limit = compact ? 4 : 6;
  const src = new Map(data.nodes.map((n) => [n.id, n]));

  // 1. children per parent from the in-tree
  const kids = new Map<string, SupplyChainNode[]>();
  for (const n of data.nodes) if (n.target) kids.set(n.target, [...(kids.get(n.target) ?? []), n]);

  // 2. group small inputs and repeated ghosts under each parent
  const working = new Map<string, { node: SupplyChainNode; synthetic: LaidNode["synthetic"]; members: string[] }>();
  data.nodes.forEach((n) => working.set(n.id, { node: n, synthetic: null, members: [n.id] }));
  for (const [pid, list] of kids) {
    const inputs = list.filter((n) => isLeafInput(n) && !isGhost(n) && !(kids.get(n.id)?.length));
    if (inputs.length > limit && !expanded.has(pid)) {
      const sorted = [...inputs].sort((a, b) => b.throughput - a.throughput);
      const rest = sorted.slice(limit - 1);
      rest.forEach((n) => working.delete(n.id));
      const t = rest.reduce((a, n) => a + n.throughput, 0);
      const classes = new Set(rest.map((n) => n.provenance_class));
      working.set(`GROUP:${pid}`, {
        synthetic: "group", members: rest.map((n) => n.id),
        node: { ...rest[0], id: `GROUP:${pid}`, kind: rest[0].kind, label: `${rest.length} smaller inputs`, exchange_id: null, value: t,
          throughput: t, share: data.total ? t / data.total : null, provenance_class: classes.size === 1 ? rest[0].provenance_class : null,
          target: pid, n_inputs: 0, reason: rest.map((n) => n.label).join("; "), source_ids: [] },
      });
    }
    const ghosts = list.filter((n) => n.status === "EXCLUDED" && !(kids.get(n.id)?.length));
    if (ghosts.length > 1 && !expanded.has(pid)) {
      ghosts.forEach((n) => working.delete(n.id));
      working.set(`GHOSTS:${pid}`, {
        synthetic: "ghosts", members: ghosts.map((n) => n.id),
        node: { ...ghosts[0], id: `GHOSTS:${pid}`, label: `${ghosts.length} excluded flows`, exchange_id: null, value: null, throughput: 0,
          share: null, target: pid, n_inputs: 0, reason: ghosts.map((n) => `${n.label}: ${n.reason ?? "excluded"}`).join("; "), source_ids: [] },
      });
    }
  }

  // 3. children lists over the working set, ordered
  const children = new Map<string, string[]>();
  const carries = new Map<string, boolean>();
  const carriesProduct = (id: string): boolean => {
    if (carries.has(id)) return carries.get(id)!;
    const n = src.get(id);
    const v = !!n && (n.kind === "hub" || (kids.get(id) ?? []).some((c) => carriesProduct(c.id)));
    carries.set(id, v);
    return v;
  };
  for (const [id, w] of working) {
    const p = w.node.target;
    if (p && working.has(p)) children.set(p, [...(children.get(p) ?? []), id]);
  }
  for (const [, list] of children) {
    list.sort((a, b) => {
      const na = working.get(a)!.node, nb = working.get(b)!.node;
      const ra = childRank(na, carriesProduct(a)), rb = childRank(nb, carriesProduct(b));
      return ra - rb || nb.throughput - na.throughput || a.localeCompare(b);
    });
  }

  // 4. depth from the gate gives columns (inputs on the left, gate on the right)
  const root = [...working.values()].find((w) => w.node.kind === "gate")?.node.id ?? data.nodes[data.nodes.length - 1]?.id;
  const depth = new Map<string, number>();
  const walk = (id: string, d: number) => { depth.set(id, d); (children.get(id) ?? []).forEach((c) => walk(c, d + 1)); };
  if (root) walk(root, 0);
  const maxDepth = Math.max(0, ...depth.values());
  const columns = maxDepth + 1;

  // 5. tidy-tree vertical positions: leaves in DFS order, parents centred on their children
  const gap = compact ? 10 : 12;
  const pad = compact ? 10 : 18;
  const rowH = sizeFor("material", compact).h;
  let cursor = pad;
  const ypos = new Map<string, number>();
  const place = (id: string): number => {
    const cs = children.get(id) ?? [];
    if (!cs.length) {
      const y = cursor + rowH / 2;
      cursor += rowH + gap;
      ypos.set(id, y);
      return y;
    }
    const ys = cs.map(place);
    // Sit at the throughput-weighted centre of the inputs, so the dominant flow runs straight.
    const ws = cs.map((c) => Math.max(working.get(c)!.node.throughput, 0));
    const sw = ws.reduce((a, b) => a + b, 0);
    const y = sw > 0 ? ws.reduce((a, w, i) => a + w * ys[i], 0) / sw : (ys[0] + ys[ys.length - 1]) / 2;
    ypos.set(id, y);
    return y;
  };
  if (root) place(root);
  const height = Math.max(cursor - gap + pad, compact ? 200 : 260);

  // 6. columns across the available width: each column as wide as its widest node, gaps shared out evenly
  const colW = new Array<number>(columns).fill(0);
  for (const [id, w] of working) {
    if (!depth.has(id)) continue;
    const c = maxDepth - depth.get(id)!;
    colW[c] = Math.max(colW[c], sizeFor(w.node.kind, compact).w);
  }
  const minGap = compact ? 24 : 28;
  // Shrink nodes (never the gate) toward MIN_SHRINK before letting the canvas scroll; labels re-fit to the new width.
  const fixed = (columns - 1) * minGap + 2 * pad;
  const want = colW.reduce((a, b) => a + b, 0);
  const shrink = Math.min(1, Math.max(minShrink(compact), (opts.width - fixed - colW[columns - 1]) / Math.max(1, want - colW[columns - 1])));
  for (let c = 0; c < columns - 1; c += 1) colW[c] = Math.round(colW[c] * shrink);
  const sumW = colW.reduce((a, b) => a + b, 0);
  const usable = Math.max(opts.width, sumW + fixed);
  const gapW = columns > 1 ? (usable - sumW - 2 * pad) / (columns - 1) : 0;
  const colX: number[] = [];
  let acc = pad;
  for (let c = 0; c < columns; c += 1) { colX.push(acc + colW[c] / 2); acc += colW[c] + gapW; }
  const nodes: LaidNode[] = [];
  for (const [id, w] of working) {
    if (!depth.has(id)) continue;
    const col = maxDepth - depth.get(id)!;
    const pref = sizeFor(w.node.kind, compact);
    // Every node in a column takes the column's width, so freight legs that share a column with materials get room for routes.
    const sz = { w: w.node.kind === "gate" ? pref.w : colW[col], h: pref.h };
    nodes.push({ id, node: w.node, synthetic: w.synthetic, members: w.members, col, w: sz.w, h: sz.h,
      x: colX[col], y: ypos.get(id)!, parent: w.node.target && working.has(w.node.target) ? w.node.target : null });
  }
  const byId: Record<string, LaidNode> = Object.fromEntries(nodes.map((n) => [n.id, n]));

  // 7. links: width by carried CO2e, stacked where they enter their parent
  const maxV = Math.max(1e-9, ...nodes.filter((n) => n.parent).map((n) => n.node.throughput));
  const maxW = compact ? 16 : 22;
  const widthOf = (n: LaidNode) => (isGhost(n.node) || n.synthetic === "ghosts" ? 1.25 : Math.max(1.5, (n.node.throughput / maxV) * maxW));
  const links: LaidLink[] = [];
  for (const p of nodes) {
    const cs = (children.get(p.id) ?? []).map((c) => byId[c]).filter(Boolean);
    const total = cs.reduce((a, c) => a + widthOf(c), 0);
    let offset = p.y - total / 2;
    for (const c of cs) {
      const w = widthOf(c);
      const x1 = c.x + c.w / 2, y1 = c.y;
      const x2 = p.x - p.w / 2, y2 = offset + w / 2;
      offset += w;
      const dx = Math.max(24, (x2 - x1) * 0.5);
      const path = `M${x1.toFixed(1)},${y1.toFixed(1)} C${(x1 + dx).toFixed(1)},${y1.toFixed(1)} ${(x2 - dx).toFixed(1)},${y2.toFixed(1)} ${x2.toFixed(1)},${y2.toFixed(1)}`;
      links.push({ id: `${c.id}->${p.id}`, source: c.id, target: p.id, value: c.node.throughput, width: w,
        ghost: isGhost(c.node) || c.synthetic === "ghosts", kind: c.node.kind === "energy" ? "energy" : c.node.kind === "freight" ? "freight" : c.node.kind === "hub" ? "product" : "material",
        path, length: Math.hypot(x2 - x1, y2 - y1) * 1.08, col: c.col });
    }
  }
  return { nodes, links, width: usable, height, columns, compact, byId };
}

/** Everything that flows into a node (upstream) plus its path to the gate (downstream). */
export function connected(layout: Layout, id: string): Set<string> {
  const out = new Set<string>([id]);
  const down = (nid: string) => { const p = layout.byId[nid]?.parent; if (p) { out.add(p); down(p); } };
  const up = (nid: string) => layout.nodes.forEach((n) => { if (n.parent === nid) { out.add(n.id); up(n.id); } });
  down(id);
  up(id);
  return out;
}

/** Particles per link: more for bigger flows, none for ghosts. */
export function particleCount(link: LaidLink, total: number): number {
  if (link.ghost || link.value <= 0 || total <= 0) return 0;
  return Math.min(4, Math.max(1, Math.round((link.value / total) * 8)));
}

export interface Rect { x: number; y: number; w: number; h: number }

/** Where a hover card of size w×h goes: right of the node, then below, above or left, whichever covers no other node;
 *  kept inside the canvas. Falls back to the right-hand spot. */
export function placeTip(layout: Layout, id: string, w: number, h: number): { left: number; top: number } {
  const n = layout.byId[id];
  const clamp = (r: Rect): Rect => ({ x: Math.min(Math.max(4, r.x), Math.max(4, layout.width - w - 4)), y: Math.min(Math.max(4, r.y), Math.max(4, layout.height - h - 4)), w, h });
  const left = n.x - n.w / 2;
  const top = n.y - n.h / 2;
  const tries = [
    clamp({ x: n.x + n.w / 2 + 12, y: top, w, h }),
    clamp({ x: left, y: n.y + n.h / 2 + 8, w, h }),
    clamp({ x: left, y: top - 8 - h, w, h }),
    clamp({ x: left - 12 - w, y: top, w, h }),
  ];
  const hits = (r: Rect) => layout.nodes.some((o) => o.id !== id
    && r.x < o.x + o.w / 2 && r.x + r.w > o.x - o.w / 2 && r.y < o.y + o.h / 2 && r.y + r.h > o.y - o.h / 2);
  const best = tries.find((r) => !hits(r)) ?? tries[0];
  return { left: best.x, top: best.y };
}

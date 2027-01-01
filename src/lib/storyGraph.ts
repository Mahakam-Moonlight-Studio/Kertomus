import type { StoryEntry, StoryKind } from '../types';
import { toStoryArray } from './storyData';

/**
 * Story Bible map layout (pure logic, no React).
 *
 * The graph reads as a mind map: a root at (0, 0), one hub per kind around it
 * and the entries fanned outward from their kind hub. Entry links cross the
 * branches. Crowded clusters gently push apart without losing their branch.
 */
export const STORY_GRAPH_KINDS: StoryKind[] = ['world', 'location', 'character', 'item', 'lore'];

export interface GraphPoint { x: number; y: number }

export interface StoryGraphNode extends GraphPoint {
  id: string;
  title: string;
  kind: StoryKind;
  degree: number;
  seedX: number;
  seedY: number;
}

export interface StoryGraphHub extends GraphPoint {
  kind: StoryKind;
  count: number;
}

export interface StoryGraphEdge {
  id: string;
  source: string;
  target: string;
}

export interface StoryGraphBounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  width: number;
  height: number;
}

export interface StoryGraph {
  root: GraphPoint;
  hubs: StoryGraphHub[];
  nodes: StoryGraphNode[];
  edges: StoryGraphEdge[];
  bounds: StoryGraphBounds;
}

export interface GraphView {
  zoom: number;
  x: number;
  y: number;
}

const HUB_RADIUS = 132;
const ENTRY_OFFSET = 125;
const ROW_GAP = 54;
const COL_GAP = 84;
const NODE_W = 150;
const NODE_H = 34;
const NODE_GAP_X = 12;
const NODE_GAP_Y = 12;
const NODE_BOUNDS_W = 80;
const NODE_BOUNDS_H = 22;
const HUB_BOUNDS_W = 46;
const HUB_BOUNDS_H = 20;
const ROOT_BOUNDS_W = 88;
const ROOT_BOUNDS_H = 20;
const RELAX_ITERATIONS = 44;
const BOUNDS_MARGIN = 14;

function round(v: number): number {
  return Math.round(v * 10) / 10;
}

function pointOf(overrides: Record<string, GraphPoint>, id: string): GraphPoint | null {
  const p = overrides[id];
  if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.y)) return null;
  return p;
}

export function buildStoryGraph(entries: StoryEntry[], overrides: Record<string, GraphPoint> = {}): StoryGraph {
  const grouped = new Map<StoryKind, StoryEntry[]>(STORY_GRAPH_KINDS.map((k) => [k, []]));
  for (const entry of entries) {
    const bucket = grouped.get(entry.kind);
    if (bucket) bucket.push(entry);
  }

  const hubs: StoryGraphHub[] = [];
  const seeds: Array<{ entry: StoryEntry; seedX: number; seedY: number }> = [];

  STORY_GRAPH_KINDS.forEach((kind, kindIndex) => {
    const angle = -Math.PI / 2 + (kindIndex * 2 * Math.PI) / STORY_GRAPH_KINDS.length;
    const hubX = Math.cos(angle) * HUB_RADIUS;
    const hubY = Math.sin(angle) * HUB_RADIUS;
    const items = [...(grouped.get(kind) || [])].sort(
      (a, b) => a.title.localeCompare(b.title) || a.id.localeCompare(b.id)
    );
    hubs.push({ kind, x: round(hubX), y: round(hubY), count: items.length });

    // Entries fan out from their hub in pairs: two columns across the branch
    // and a new row for every pair. Labels stay upright, so rows never stack
    // on top of each other.
    const ux = Math.cos(angle);
    const uy = Math.sin(angle);
    const vx = -uy;
    const vy = ux;
    items.forEach((entry, index) => {
      const row = Math.floor(index / 2);
      const pairStart = row * 2;
      const hasPair = pairStart + 1 < items.length;
      const side = hasPair ? (index % 2 === 0 ? -1 : 1) : 0;
      const along = HUB_RADIUS + ENTRY_OFFSET + row * ROW_GAP;
      const across = side * COL_GAP;
      seeds.push({
        entry,
        seedX: ux * along + vx * across,
        seedY: uy * along + vy * across
      });
    });
  });

  const nodes: StoryGraphNode[] = seeds.map(({ entry, seedX, seedY }) => ({
    id: entry.id,
    title: entry.title,
    kind: entry.kind,
    degree: 0,
    seedX: round(seedX),
    seedY: round(seedY),
    x: round(seedX),
    y: round(seedY)
  }));

  // Separate label boxes (not just centre points) so no two entry cards sit on
  // top of each other. A soft anchor keeps every entry near its own branch
  // and makes the result deterministic.
  const needX = NODE_W + NODE_GAP_X;
  const needY = NODE_H + NODE_GAP_Y;
  for (let iter = 0; iter < RELAX_ITERATIONS; iter++) {
    for (let i = 0; i < nodes.length; i++) {
      const a = nodes[i];
      for (let j = i + 1; j < nodes.length; j++) {
        const b = nodes[j];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        if (Math.abs(dx) >= needX || Math.abs(dy) >= needY) continue;
        const overlapX = needX - Math.abs(dx);
        const overlapY = needY - Math.abs(dy);
        if (overlapX <= overlapY) {
          const dir = dx === 0 ? (i % 2 ? 1 : -1) : Math.sign(dx);
          a.x -= dir * overlapX * 0.55;
          b.x += dir * overlapX * 0.55;
        } else {
          const dir = dy === 0 ? (j % 2 ? 1 : -1) : Math.sign(dy);
          a.y -= dir * overlapY * 0.55;
          b.y += dir * overlapY * 0.55;
        }
      }
    }
    for (const n of nodes) {
      n.x += (n.seedX - n.x) * 0.02;
      n.y += (n.seedY - n.y) * 0.02;
    }
  }

  // Saved positions land after the automatic layout, so dragging one node
  // never shifts the rest of the graph.
  for (const n of nodes) {
    const fixedAt = pointOf(overrides, n.id);
    n.x = round(fixedAt ? fixedAt.x : n.x);
    n.y = round(fixedAt ? fixedAt.y : n.y);
  }

  const nodeById = new Map<string, StoryGraphNode>(nodes.map((n) => [n.id, n]));
  const seen = new Set<string>();
  const edges: StoryGraphEdge[] = [];

  for (const entry of entries) {
    if (!nodeById.has(entry.id)) continue;
    for (const target of toStoryArray(entry.links)) {
      if (!target || target === entry.id) continue;
      const other = nodeById.get(target);
      if (!other) continue;
      const a = entry.id < target ? entry.id : target;
      const b = entry.id < target ? target : entry.id;
      const key = a + '|' + b;
      if (seen.has(key)) continue;
      seen.add(key);
      edges.push({ id: key, source: a, target: b });
      nodeById.get(entry.id)!.degree += 1;
      other.degree += 1;
    }
  }

  let minX = -ROOT_BOUNDS_W;
  let maxX = ROOT_BOUNDS_W;
  let minY = -ROOT_BOUNDS_H;
  let maxY = ROOT_BOUNDS_H;
  for (const h of hubs) {
    minX = Math.min(minX, h.x - HUB_BOUNDS_W);
    maxX = Math.max(maxX, h.x + HUB_BOUNDS_W);
    minY = Math.min(minY, h.y - HUB_BOUNDS_H);
    maxY = Math.max(maxY, h.y + HUB_BOUNDS_H);
  }
  for (const n of nodes) {
    minX = Math.min(minX, n.x - NODE_BOUNDS_W);
    maxX = Math.max(maxX, n.x + NODE_BOUNDS_W);
    minY = Math.min(minY, n.y - NODE_BOUNDS_H);
    maxY = Math.max(maxY, n.y + NODE_BOUNDS_H);
  }

  const bounds: StoryGraphBounds = {
    minX: minX - BOUNDS_MARGIN,
    minY: minY - BOUNDS_MARGIN,
    maxX: maxX + BOUNDS_MARGIN,
    maxY: maxY + BOUNDS_MARGIN,
    width: maxX - minX + BOUNDS_MARGIN * 2,
    height: maxY - minY + BOUNDS_MARGIN * 2
  };

  return {
    root: { x: 0, y: 0 },
    hubs,
    nodes,
    edges,
    bounds
  };
}

/** Fit graph bounds inside a screen box, keeping a readable minimum/maximum zoom. */
export function fitGraphBounds(bounds: StoryGraphBounds, width: number, height: number, padding = 70): GraphView {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    return { zoom: 1, x: 0, y: 0 };
  }
  const safePad = Math.min(padding, Math.max(0, Math.min(width, height) / 4));
  const bw = Math.max(bounds.width, 1);
  const bh = Math.max(bounds.height, 1);
  const fitted = Math.min((width - safePad * 2) / bw, (height - safePad * 2) / bh);
  const zoom = Math.max(0.35, Math.min(1.25, fitted));
  const cx = (bounds.minX + bounds.maxX) / 2;
  const cy = (bounds.minY + bounds.maxY) / 2;
  return {
    zoom,
    x: round(width / 2 - cx * zoom),
    y: round(height / 2 - cy * zoom)
  };
}

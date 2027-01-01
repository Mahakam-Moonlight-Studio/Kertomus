import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { StoryEntry, StoryKind } from '../types';
import { useT } from '../i18nReact';
import { Icon, IconName } from './Icons';
import { toStoryArray } from '../lib/storyData';
import {
  buildStoryGraph, fitGraphBounds, STORY_GRAPH_KINDS, type GraphPoint
} from '../lib/storyGraph';

const KIND_ICON: Record<StoryKind, IconName> = {
  world: 'globe', location: 'pin', character: 'person', item: 'sword', lore: 'scroll'
};

interface MapView { zoom: number; x: number; y: number }

export interface StoryBibleMapProps {
  entries: StoryEntry[];
  projectId: string | null;
  projectName: string | null;
  selectedId: string | null;
  query: string;
  onSelect: (id: string) => void;
  onLink: (fromId: string, toId: string) => Promise<void>;
}

function storageKeyFor(projectId: string | null): string {
  return 'kertomus.bibleMap.' + (projectId || 'default');
}

function readPositions(key: string): Record<string, GraphPoint> {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const out: Record<string, GraphPoint> = {};
    for (const [id, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (!value || typeof value !== 'object') continue;
      const point = value as { x?: unknown; y?: unknown };
      if (typeof point.x === 'number' && Number.isFinite(point.x) && typeof point.y === 'number' && Number.isFinite(point.y)) {
        out[id] = { x: point.x, y: point.y };
      }
    }
    return out;
  } catch {
    return {};
  }
}

function clampZoom(zoom: number): number {
  return Math.max(0.35, Math.min(2.4, zoom));
}

/**
 * Story Bible map (v1.3.8). A mind-map canvas with a root, one hub per kind,
 * entry nodes, kind spokes and cross-entry links. Nodes drag freely; positions
 * are remembered per project, and Link mode writes new links through the view.
 */
export function StoryBibleMap({
  entries, projectId, projectName, selectedId, query, onSelect, onLink
}: StoryBibleMapProps) {
  const t = useT();
  const storageKey = storageKeyFor(projectId);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [overrides, setOverrides] = useState<Record<string, GraphPoint>>(() => readPositions(storageKey));
  const overridesRef = useRef(overrides);
  overridesRef.current = overrides;
  const [view, setView] = useState<MapView>({ zoom: 1, x: 0, y: 0 });
  const [fitNonce, setFitNonce] = useState(0);
  const fitKeyRef = useRef('');
  const [visibleKinds, setVisibleKinds] = useState<Set<StoryKind>>(() => new Set(STORY_GRAPH_KINDS));
  const [linking, setLinking] = useState(false);
  const [linkFrom, setLinkFrom] = useState<string | null>(null);
  const panRef = useRef<{ px: number; py: number; vx: number; vy: number } | null>(null);
  const dragRef = useRef<{ id: string; startX: number; startY: number; ox: number; oy: number; moved: boolean } | null>(null);
  const draggedRef = useRef(false);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const measure = () => {
      const r = el.getBoundingClientRect();
      setSize({ w: Math.round(r.width), h: Math.round(r.height) });
    };
    measure();
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', measure);
      return () => window.removeEventListener('resize', measure);
    }
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const graph = useMemo(() => buildStoryGraph(entries, overrides), [entries, overrides]);
  const entryById = useMemo(() => new Map(entries.map((e) => [e.id, e])), [entries]);
  const hubByKind = useMemo(() => new Map(graph.hubs.map((h) => [h.kind, h])), [graph.hubs]);

  const needle = query.trim().toLowerCase();
  function nodeMatches(id: string): boolean {
    if (!needle) return true;
    const e = entryById.get(id);
    if (!e) return false;
    return e.title.toLowerCase().includes(needle)
      || String(e.content).toLowerCase().includes(needle)
      || toStoryArray(e.tags).some((tag) => tag.toLowerCase().includes(needle));
  }

  const visibleHubs = graph.hubs.filter((h) => visibleKinds.has(h.kind) && h.count > 0);
  const visibleNodes = graph.nodes.filter((n) => visibleKinds.has(n.kind) && nodeMatches(n.id));
  const visibleNodeIds = new Set(visibleNodes.map((n) => n.id));
  const visibleLinks = graph.edges.filter((e) => visibleNodeIds.has(e.source) && visibleNodeIds.has(e.target));

  function fitView() {
    const el = containerRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    if (r.width < 20 || r.height < 20) return;
    setView(fitGraphBounds(graph.bounds, r.width, r.height, 34));
  }

  useEffect(() => {
    if (size.w < 20 || size.h < 20) return;
    const key = storageKey + '|' + entries.length + '|' + fitNonce;
    if (fitKeyRef.current === key) return;
    fitKeyRef.current = key;
    fitView();
    // fitView reads the latest graph on purpose; this effect only fires on a
    // new project, a new entry or a layout reset.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [size.w, size.h, storageKey, entries.length, fitNonce]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const rect = el.getBoundingClientRect();
      const mx = e.clientX - rect.left;
      const my = e.clientY - rect.top;
      const factor = e.deltaY < 0 ? 1.12 : 0.89;
      setView((v) => {
        const zoom = clampZoom(v.zoom * factor);
        const scale = zoom / v.zoom;
        return { zoom, x: mx - (mx - v.x) * scale, y: my - (my - v.y) * scale };
      });
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  useEffect(() => {
    if (!linking) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setLinking(false);
        setLinkFrom(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [linking]);

  function zoomBy(factor: number) {
    const el = containerRef.current;
    const rect = el?.getBoundingClientRect();
    const cx = rect ? rect.width / 2 : 0;
    const cy = rect ? rect.height / 2 : 0;
    setView((v) => {
      const zoom = clampZoom(v.zoom * factor);
      const scale = zoom / v.zoom;
      return { zoom, x: cx - (cx - v.x) * scale, y: cy - (cy - v.y) * scale };
    });
  }

  function resetLayout() {
    overridesRef.current = {};
    setOverrides({});
    try { localStorage.removeItem(storageKey); } catch { /* storage is optional */ }
    setLinkFrom(null);
    setFitNonce((n) => n + 1);
  }

  function toggleKind(kind: StoryKind) {
    setVisibleKinds((prev) => {
      const next = new Set(prev);
      if (next.has(kind)) next.delete(kind); else next.add(kind);
      return next;
    });
  }

  function toggleLinking() {
    setLinking((on) => {
      if (on) setLinkFrom(null);
      return !on;
    });
  }

  function onCanvasPointerDown(e: ReactPointerEvent<HTMLDivElement>) {
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    panRef.current = { px: e.clientX, py: e.clientY, vx: view.x, vy: view.y };
  }
  function onCanvasPointerMove(e: ReactPointerEvent<HTMLDivElement>) {
    const p = panRef.current;
    if (!p) return;
    setView((v) => ({ ...v, x: p.vx + (e.clientX - p.px), y: p.vy + (e.clientY - p.py) }));
  }
  function onCanvasPointerUp() {
    panRef.current = null;
  }

  function onNodePointerDown(e: ReactPointerEvent<HTMLButtonElement>, nodeId: string, x: number, y: number) {
    if (e.button !== 0) return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    draggedRef.current = false;
    dragRef.current = { id: nodeId, startX: e.clientX, startY: e.clientY, ox: x, oy: y, moved: false };
  }
  function onNodePointerMove(e: ReactPointerEvent<HTMLButtonElement>, nodeId: string) {
    const d = dragRef.current;
    if (!d || d.id !== nodeId) return;
    if (!d.moved && Math.abs(e.clientX - d.startX) + Math.abs(e.clientY - d.startY) > 3) {
      d.moved = true;
      draggedRef.current = true;
    }
    if (!d.moved) return;
    const nx = Math.round((d.ox + (e.clientX - d.startX) / view.zoom) * 10) / 10;
    const ny = Math.round((d.oy + (e.clientY - d.startY) / view.zoom) * 10) / 10;
    setOverrides((prev) => {
      const next = { ...prev, [d.id]: { x: nx, y: ny } };
      overridesRef.current = next;
      return next;
    });
  }
  function onNodePointerUp(e: ReactPointerEvent<HTMLButtonElement>, nodeId: string) {
    const d = dragRef.current;
    if (!d || d.id !== nodeId) return;
    e.stopPropagation();
    dragRef.current = null;
    if (!d.moved) return;
    try { localStorage.setItem(storageKey, JSON.stringify(overridesRef.current)); } catch { /* storage is optional */ }
  }

  async function onNodeClick(nodeId: string) {
    if (draggedRef.current) {
      draggedRef.current = false;
      return;
    }
    if (!linking) {
      onSelect(nodeId);
      return;
    }
    if (!linkFrom) {
      setLinkFrom(nodeId);
      onSelect(nodeId);
      return;
    }
    if (linkFrom === nodeId) {
      setLinkFrom(null);
      return;
    }
    const from = linkFrom;
    setLinkFrom(null);
    setLinking(false);
    await onLink(from, nodeId);
    onSelect(nodeId);
  }

  const linkSource = linkFrom ? entryById.get(linkFrom) : null;
  const rootLabel = projectName || t('story.title');

  return (
    <div className="bible-map-wrap">
      <div className="bible-map-bar">
        <div className="bible-map-legend" role="group" aria-label={t('story.mapKinds')}>
          {STORY_GRAPH_KINDS.map((kind) => {
            const on = visibleKinds.has(kind);
            const count = hubByKind.get(kind)?.count || 0;
            return (
              <button
                key={kind}
                type="button"
                className={`bible-legend-chip kind-${kind} ${on ? '' : 'is-off'}`.trim()}
                aria-pressed={on}
                onClick={() => toggleKind(kind)}
                title={`${t('story.' + kind)} · ${count}`}
              >
                <span className="bl-dot" aria-hidden="true" />
                <Icon name={KIND_ICON[kind]} size={12} />
                <span>{t('story.' + kind)}</span>
                <b>{count}</b>
              </button>
            );
          })}
        </div>
        <div className="bible-map-controls">
          <button
            type="button"
            className={`bible-map-link ${linking ? 'is-active' : ''}`.trim()}
            aria-pressed={linking}
            onClick={toggleLinking}
          >
            <Icon name="link" size={13} /> {t('story.mapConnect')}
          </button>
          <span className="bible-map-sep" aria-hidden="true" />
          <button type="button" className="bible-icon-btn" onClick={() => zoomBy(0.85)} aria-label={t('story.mapZoomOut')} title={t('story.mapZoomOut')}>
            <Icon name="minus" size={14} />
          </button>
          <span className="bible-zoom-pct" aria-hidden="true">{Math.round(view.zoom * 100)}%</span>
          <button type="button" className="bible-icon-btn" onClick={() => zoomBy(1.15)} aria-label={t('story.mapZoomIn')} title={t('story.mapZoomIn')}>
            <Icon name="plus" size={14} />
          </button>
          <button type="button" className="bible-icon-btn" onClick={fitView} aria-label={t('story.mapFit')} title={t('story.mapFit')}>
            <Icon name="expand" size={14} />
          </button>
          <button type="button" className="bible-map-reset" onClick={resetLayout} title={t('story.mapReset')} aria-label={t('story.mapReset')}>
            <Icon name="refresh" size={13} /> <span>{t('story.mapReset')}</span>
          </button>
        </div>
      </div>

      {linking && (
        <div className="bible-map-banner" role="status">
          <Icon name="link" size={13} />
          <span>
            {linkSource
              ? t('story.mapPickSource').replace('{title}', linkSource.title)
              : t('story.mapConnecting')}
          </span>
        </div>
      )}

      <div
        className={`bible-graph ${panRef.current ? 'is-panning' : ''}`.trim()}
        ref={containerRef}
        role="group"
        aria-label={t('story.mapCanvas')}
        onPointerDown={onCanvasPointerDown}
        onPointerMove={onCanvasPointerMove}
        onPointerUp={onCanvasPointerUp}
        onPointerCancel={onCanvasPointerUp}
      >
        <svg className="bible-edges" aria-hidden="true">
          <g transform={`translate(${view.x} ${view.y}) scale(${view.zoom})`}>
            {visibleHubs.map((h) => (
              <line key={'root-' + h.kind} className="be-root" x1={0} y1={0} x2={h.x} y2={h.y} vectorEffect="non-scaling-stroke" />
            ))}
            {visibleNodes.map((n) => {
              const hub = hubByKind.get(n.kind);
              if (!hub || !visibleHubs.some((h) => h.kind === n.kind)) return null;
              return (
                <line key={'spoke-' + n.id} className="be-spoke" x1={hub.x} y1={hub.y} x2={n.x} y2={n.y} vectorEffect="non-scaling-stroke" />
              );
            })}
            {visibleLinks.map((edge) => {
              const a = graph.nodes.find((n) => n.id === edge.source);
              const b = graph.nodes.find((n) => n.id === edge.target);
              if (!a || !b || !visibleNodeIds.has(a.id) || !visibleNodeIds.has(b.id)) return null;
              return (
                <line key={'link-' + edge.id} className="be-link" x1={a.x} y1={a.y} x2={b.x} y2={b.y} vectorEffect="non-scaling-stroke" />
              );
            })}
          </g>
        </svg>

        <div
          className="bible-graph-layer"
          style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.zoom})` }}
        >
          <div className="bible-root-node" style={{ left: 0, top: 0 }} title={rootLabel}>
            <span className="br-mark" aria-hidden="true"><Icon name="book" size={15} /></span>
            <span className="br-label">{rootLabel}</span>
          </div>

          {visibleHubs.map((h) => (
            <div key={'hub-' + h.kind} className={`bible-hub kind-${h.kind}`} style={{ left: h.x, top: h.y }}>
              <span className="bh-mark" aria-hidden="true"><Icon name={KIND_ICON[h.kind]} size={13} /></span>
              <span className="bh-label">{t('story.' + h.kind)}</span>
            </div>
          ))}

          {visibleNodes.map((n) => {
            const selected = n.id === selectedId;
            const source = n.id === linkFrom;
            const sizeClass = n.degree >= 3 ? 'deg-3' : n.degree >= 1 ? 'deg-1' : '';
            return (
              <button
                key={n.id}
                type="button"
                className={`bible-node kind-${n.kind} ${sizeClass} ${selected ? 'is-selected' : ''} ${source ? 'is-link-source' : ''}`.trim()}
                style={{ left: n.x, top: n.y }}
                title={n.title}
                aria-label={`${n.title} — ${t('story.' + n.kind)}`}
                aria-pressed={selected}
                onClick={() => { void onNodeClick(n.id); }}
                onPointerDown={(e) => onNodePointerDown(e, n.id, n.x, n.y)}
                onPointerMove={(e) => onNodePointerMove(e, n.id)}
                onPointerUp={(e) => onNodePointerUp(e, n.id)}
                onPointerCancel={(e) => onNodePointerUp(e, n.id)}
              >
                <span className="bn-dot" aria-hidden="true"><Icon name={KIND_ICON[n.kind]} size={14} /></span>
                <span className="bn-label">{n.title}</span>
              </button>
            );
          })}
        </div>

        {!visibleNodes.length && (
          <div className="bible-map-blank">
            <Icon name="graph" size={20} />
            <span>{visibleHubs.length ? t('story.mapNoMatches') : t('story.mapNoKinds')}</span>
          </div>
        )}
        {!!visibleNodes.length && !selectedId && (
          <div className="bible-map-select-hint">
            <Icon name="person" size={12} /> {t('story.mapSelectHint')}
          </div>
        )}
      </div>

      <div className="bible-map-foot">
        <span>{t('story.mapHint')}</span>
      </div>
    </div>
  );
}

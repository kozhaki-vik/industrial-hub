import React, { useState, useRef, useEffect, useMemo, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ZoomIn,
  ZoomOut,
  RotateCcw,
  Zap,
  Cpu,
  Box,
  ArrowDownLeft,
  ArrowUpRight,
  MousePointerClick,
  BatteryCharging,
  Cable,
} from 'lucide-react';
import { getComponentById } from '../../data/rustElectricComponents';
import { getLocalizedText } from '../../utils/schemeCalculator';
import { getRustItemIconUrls } from '../../services/schemesService';

const WORLD_W = 1000;
const WORLD_H = 600;
const MIN_ZOOM = 0.5;
const MAX_ZOOM = 2.4;
const NODE_HALF_W = 62;
const NODE_HALF_H = 34;

const WIRE_DEFAULT_COLORS = {
  power: '#eab308',
  pipe: '#10b981',
  signal: '#a855f7',
};

const CATEGORY_ACCENT = {
  generation: 'bg-amber-500',
  battery: 'bg-sky-500',
  distribution: 'bg-orange-500',
  logic: 'bg-purple-500',
  defense: 'bg-red-500',
  sensor: 'bg-fuchsia-500',
  industrial: 'bg-emerald-500',
  storage: 'bg-teal-500',
};

function clampZoom(z) {
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, z));
}

function getEdgeColor(edge) {
  if (typeof edge?.color === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(edge.color.trim())) {
    return edge.color.trim();
  }
  return WIRE_DEFAULT_COLORS[edge?.wireType] || WIRE_DEFAULT_COLORS.power;
}

function getMarkerId(color) {
  return `scheme-arrow-${color.replace(/[^a-zA-Z0-9]/g, '')}`;
}

/**
 * Reusable Rust item/component icon with `hub-asset://` -> GitHub CDN -> Lucide fallback.
 */
export function RustItemIcon({ shortname, alt = '', className = 'w-7 h-7', fallbackType = 'cpu' }) {
  const urls = useMemo(() => getRustItemIconUrls(shortname), [shortname]);
  const [imgState, setImgState] = useState({ key: shortname || '', stage: 0 });
  const stage = imgState.key === (shortname || '') ? imgState.stage : 0;

  const src = stage === 0 ? urls.primary : stage === 1 ? urls.fallback : '';

  if (!src || stage >= 2) {
    const FallbackIcon = fallbackType === 'zap' ? Zap : fallbackType === 'box' ? Box : Cpu;
    return (
      <span
        className={`inline-flex items-center justify-center rounded-md bg-slate-100 dark:bg-slate-800 text-orange-500 shrink-0 ${className}`}
        aria-hidden="true"
      >
        <FallbackIcon className="w-3/5 h-3/5" />
      </span>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      draggable={false}
      loading="lazy"
      onError={() => {
        if (stage === 0 && urls.primary !== urls.fallback && urls.fallback) {
          setImgState({ key: shortname || '', stage: 1 });
        } else {
          setImgState({ key: shortname || '', stage: 2 });
        }
      }}
      className={`object-contain select-none shrink-0 ${className}`}
    />
  );
}

/**
 * Computes smooth cubic Bezier curve geometry and midpoint between two schematic nodes.
 */
function buildEdgeGeometry(fromNode, toNode, parallelOffset = 0) {
  const x1 = Number(fromNode.x) || 0;
  const y1 = Number(fromNode.y) || 0;
  const x2 = Number(toNode.x) || 0;
  const y2 = Number(toNode.y) || 0;

  const dx = x2 - x1;
  const dy = y2 - y1;
  const isHorizontal = Math.abs(dx) >= Math.abs(dy) * 0.65;

  let sx;
  let sy;
  let tx;
  let ty;
  let c1x;
  let c1y;
  let c2x;
  let c2y;

  if (isHorizontal) {
    const dir = dx >= 0 ? 1 : -1;
    sx = x1 + dir * (NODE_HALF_W + 2);
    sy = y1 + parallelOffset;
    tx = x2 - dir * (NODE_HALF_W + 8);
    ty = y2 + parallelOffset;
    const ctrl = Math.max(46, Math.abs(tx - sx) * 0.45);
    c1x = sx + dir * ctrl;
    c1y = sy;
    c2x = tx - dir * ctrl;
    c2y = ty;
  } else {
    const dir = dy >= 0 ? 1 : -1;
    sx = x1 + parallelOffset;
    sy = y1 + dir * (NODE_HALF_H + 2);
    tx = x2 + parallelOffset;
    ty = y2 - dir * (NODE_HALF_H + 8);
    const ctrl = Math.max(40, Math.abs(ty - sy) * 0.45);
    c1x = sx;
    c1y = sy + dir * ctrl;
    c2x = tx;
    c2y = ty - dir * ctrl;
  }

  // Exact cubic Bezier midpoint at t = 0.5
  const midX = 0.125 * sx + 0.375 * c1x + 0.375 * c2x + 0.125 * tx;
  const midY = 0.125 * sy + 0.375 * c1y + 0.375 * c2y + 0.125 * ty;

  return {
    path: `M ${sx.toFixed(1)} ${sy.toFixed(1)} C ${c1x.toFixed(1)} ${c1y.toFixed(1)}, ${c2x.toFixed(1)} ${c2y.toFixed(1)}, ${tx.toFixed(1)} ${ty.toFixed(1)}`,
    midX,
    midY,
  };
}

export default function SchemeCanvas({
  scheme,
  nodeCounts = {},
  lang = 'ru',
  compact = false,
  selectedNodeId: controlledSelectedId,
  onSelectNode,
}) {
  const { t } = useTranslation();
  const viewportRef = useRef(null);

  const [internalSelected, setInternalSelected] = useState({ schemeId: null, nodeId: null });
  const [hoveredEdgeId, setHoveredEdgeId] = useState(null);
  const [view, setView] = useState({ x: 0, y: 0, scale: 0.85 });
  const [isPanning, setIsPanning] = useState(false);

  const panStartRef = useRef({ pointerId: null, clientX: 0, clientY: 0, startX: 0, startY: 0, moved: false });
  const lastBoxRef = useRef({ w: 0, h: 0 });
  const schemeId = scheme?.id || '';

  const selectedNodeId =
    controlledSelectedId !== undefined
      ? controlledSelectedId
      : internalSelected.schemeId === schemeId
        ? internalSelected.nodeId
        : null;

  const setSelectedNode = useCallback(
    (nodeId) => {
      if (typeof onSelectNode === 'function') {
        onSelectNode(nodeId);
      } else {
        setInternalSelected({ schemeId, nodeId });
      }
    },
    [onSelectNode, schemeId]
  );

  const nodes = useMemo(() => (Array.isArray(scheme?.nodes) ? scheme.nodes : []), [scheme]);
  const edges = useMemo(() => (Array.isArray(scheme?.edges) ? scheme.edges : []), [scheme]);

  const nodeMap = useMemo(() => {
    const map = {};
    for (let i = 0; i < nodes.length; i += 1) {
      const n = nodes[i];
      if (n && typeof n.id === 'string') {
        map[n.id] = n;
      }
    }
    return map;
  }, [nodes]);

  const computeFitView = useCallback(() => {
    const el = viewportRef.current;
    if (!el) return { x: 0, y: 0, scale: compact ? 0.65 : 0.82 };
    const rect = el.getBoundingClientRect();
    if (!rect.width || !rect.height) return { x: 0, y: 0, scale: compact ? 0.65 : 0.82 };

    const fitScale = clampZoom(Math.min((rect.width - 24) / WORLD_W, (rect.height - 24) / WORLD_H));
    const x = (rect.width - WORLD_W * fitScale) / 2;
    const y = (rect.height - WORLD_H * fitScale) / 2;
    return { x, y, scale: Number(fitScale.toFixed(3)) };
  }, [compact]);

  const handleResetView = useCallback(() => {
    setView(computeFitView());
  }, [computeFitView]);

  // Fit viewport when scheme changes or container first mounts / resizes
  useEffect(() => {
    const fit = () => setView(computeFitView());
    fit();

    const el = viewportRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return undefined;

    let rafId = null;
    const observer = new ResizeObserver((entries) => {
      const entry = entries[0];
      const w = Math.round(entry?.contentRect?.width || 0);
      const h = Math.round(entry?.contentRect?.height || 0);
      if (w === lastBoxRef.current.w && h === lastBoxRef.current.h) return;
      lastBoxRef.current = { w, h };
      if (rafId) cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => {
        setView(computeFitView());
      });
    });
    observer.observe(el);

    return () => {
      observer.disconnect();
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [schemeId, computeFitView]);

  // Non-passive wheel zoom centered on cursor
  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return undefined;

    const handleWheel = (e) => {
      e.preventDefault();
      const rect = el.getBoundingClientRect();
      const pointerX = e.clientX - rect.left;
      const pointerY = e.clientY - rect.top;
      const factor = e.deltaY < 0 ? 1.12 : 0.89;

      setView((prev) => {
        const nextScale = clampZoom(Number((prev.scale * factor).toFixed(3)));
        if (nextScale === prev.scale) return prev;
        const worldX = (pointerX - prev.x) / prev.scale;
        const worldY = (pointerY - prev.y) / prev.scale;
        return {
          scale: nextScale,
          x: pointerX - worldX * nextScale,
          y: pointerY - worldY * nextScale,
        };
      });
    };

    el.addEventListener('wheel', handleWheel, { passive: false });
    return () => el.removeEventListener('wheel', handleWheel);
  }, []);

  const zoomByStep = useCallback((delta) => {
    const el = viewportRef.current;
    const rect = el ? el.getBoundingClientRect() : { width: 800, height: 480 };
    const cx = rect.width / 2;
    const cy = rect.height / 2;

    setView((prev) => {
      const nextScale = clampZoom(Number((prev.scale + delta).toFixed(2)));
      if (nextScale === prev.scale) return prev;
      const worldX = (cx - prev.x) / prev.scale;
      const worldY = (cy - prev.y) / prev.scale;
      return {
        scale: nextScale,
        x: cx - worldX * nextScale,
        y: cy - worldY * nextScale,
      };
    });
  }, []);

  const handlePointerDown = (e) => {
    if (e.button !== 0) return;
    if (e.target.closest('[data-scheme-node="true"]')) return;

    panStartRef.current = {
      pointerId: e.pointerId,
      clientX: e.clientX,
      clientY: e.clientY,
      startX: view.x,
      startY: view.y,
      moved: false,
    };
    setIsPanning(true);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic pointer events
    }
  };

  const handlePointerMove = (e) => {
    if (!isPanning || panStartRef.current.pointerId !== e.pointerId) return;
    const dx = e.clientX - panStartRef.current.clientX;
    const dy = e.clientY - panStartRef.current.clientY;
    if (Math.hypot(dx, dy) > 4) {
      panStartRef.current.moved = true;
    }
    setView((prev) => ({
      ...prev,
      x: panStartRef.current.startX + dx,
      y: panStartRef.current.startY + dy,
    }));
  };

  const handlePointerUp = (e) => {
    if (!isPanning) return;
    const didMove = panStartRef.current.moved;
    setIsPanning(false);
    panStartRef.current.pointerId = null;

    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore release errors
    }

    if (!didMove && !e.target.closest('[data-scheme-node="true"]')) {
      setSelectedNode(null);
    }
  };

  // Precompute rendered edges, unique arrow colors, and connected neighbors for selection highlighting
  const { renderedEdges, uniqueColors, connectedNodeIds } = useMemo(() => {
    const pairCounts = {};
    const pairSeen = {};
    const validEdges = [];

    for (let i = 0; i < edges.length; i += 1) {
      const edge = edges[i];
      if (!edge || !nodeMap[edge.from] || !nodeMap[edge.to]) continue;
      const pairKey = [edge.from, edge.to].sort().join('::');
      pairCounts[pairKey] = (pairCounts[pairKey] || 0) + 1;
      validEdges.push({ edge, pairKey });
    }

    const colors = new Set();
    const neighbors = new Set();
    if (selectedNodeId) neighbors.add(selectedNodeId);

    const list = validEdges.map(({ edge, pairKey }) => {
      const totalForPair = pairCounts[pairKey] || 1;
      const idx = pairSeen[pairKey] || 0;
      pairSeen[pairKey] = idx + 1;
      const parallelOffset = totalForPair > 1 ? (idx - (totalForPair - 1) / 2) * 16 : 0;

      const color = getEdgeColor(edge);
      colors.add(color);

      const isConnected =
        Boolean(selectedNodeId) && (edge.from === selectedNodeId || edge.to === selectedNodeId);
      if (isConnected) {
        neighbors.add(edge.from);
        neighbors.add(edge.to);
      }

      const geom = buildEdgeGeometry(nodeMap[edge.from], nodeMap[edge.to], parallelOffset);

      return {
        edge,
        color,
        markerId: getMarkerId(color),
        isConnected,
        ...geom,
      };
    });

    return {
      renderedEdges: list,
      uniqueColors: Array.from(colors),
      connectedNodeIds: neighbors,
    };
  }, [edges, nodeMap, selectedNodeId]);

  const selectedNode = selectedNodeId ? nodeMap[selectedNodeId] || null : null;
  const selectedComp = selectedNode ? getComponentById(selectedNode.componentId) : null;
  const selectedCount = selectedNode ? nodeCounts[selectedNode.id] || selectedNode.count || 1 : 1;

  const { incomingEdges, outgoingEdges } = useMemo(() => {
    if (!selectedNodeId) return { incomingEdges: [], outgoingEdges: [] };
    const inc = [];
    const out = [];
    for (let i = 0; i < edges.length; i += 1) {
      const e = edges[i];
      if (!e) continue;
      if (e.to === selectedNodeId && nodeMap[e.from]) inc.push(e);
      if (e.from === selectedNodeId && nodeMap[e.to]) out.push(e);
    }
    return { incomingEdges: inc, outgoingEdges: out };
  }, [edges, nodeMap, selectedNodeId]);

  const getWireTypeLabel = useCallback(
    (wireType) => {
      if (wireType === 'pipe') return t('elec_schemes_wire_pipe', 'Трубы');
      if (wireType === 'signal') return t('elec_schemes_wire_signal', 'Сигналы');
      return t('elec_schemes_wire_power', 'Питание');
    },
    [t]
  );

  const zoomPercent = Math.round(view.scale * 100);

  return (
    <div className="space-y-3">
      {/* Canvas Container */}
      <div className="bg-slate-50 dark:bg-slate-950/70 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden">
        {/* Canvas Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-white/80 dark:bg-slate-900/70">
          <div className="flex flex-wrap items-center gap-2.5 min-w-0">
            <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800 dark:text-slate-100">
              <Cable className="w-4 h-4 text-orange-500 shrink-0" />
              <span>{t('elec_schemes_canvas_title', 'Интерактивная схема')}</span>
            </div>

            {/* Wire Type Legend */}
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-500/10 text-amber-700 dark:text-amber-300 border border-amber-500/20">
                <span className="w-2 h-2 rounded-full bg-amber-400" />
                {t('elec_schemes_wire_power', 'Питание')}
              </span>
              <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/20">
                <span className="w-2 h-2 rounded-full bg-emerald-500" />
                {t('elec_schemes_wire_pipe', 'Трубы')}
              </span>
              <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-purple-500/10 text-purple-700 dark:text-purple-300 border border-purple-500/20">
                <span className="w-2 h-2 rounded-full bg-purple-500" />
                {t('elec_schemes_wire_signal', 'Сигналы')}
              </span>
            </div>
          </div>

          {/* Zoom Controls */}
          <div className="flex items-center gap-1.5">
            <span className="px-2 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-[11px] font-mono font-bold text-slate-600 dark:text-slate-300">
              {zoomPercent}%
            </span>
            <button
              type="button"
              onClick={() => zoomByStep(-0.2)}
              className="p-1.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-orange-400 dark:hover:border-orange-500 hover:text-orange-500 transition-colors cursor-pointer"
              title={t('elec_schemes_zoom_out', 'Уменьшить')}
              aria-label={t('elec_schemes_zoom_out', 'Уменьшить')}
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => zoomByStep(0.2)}
              className="p-1.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-orange-400 dark:hover:border-orange-500 hover:text-orange-500 transition-colors cursor-pointer"
              title={t('elec_schemes_zoom_in', 'Увеличить')}
              aria-label={t('elec_schemes_zoom_in', 'Увеличить')}
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={handleResetView}
              className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-orange-400 dark:hover:border-orange-500 hover:text-orange-500 text-[11px] font-semibold transition-colors cursor-pointer"
              title={t('elec_schemes_zoom_reset', 'Сбросить вид')}
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{t('elec_schemes_zoom_reset', 'Сбросить')}</span>
            </button>
          </div>
        </div>

        {/* Interactive Blueprint Viewport */}
        <div
          ref={viewportRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          className={`relative w-full overflow-hidden select-none touch-none ${
            compact ? 'h-[280px]' : 'h-[430px] sm:h-[500px]'
          } ${isPanning ? 'cursor-grabbing' : 'cursor-grab'}`}
          style={{
            backgroundImage:
              'radial-gradient(circle, rgba(148, 163, 184, 0.28) 1px, transparent 1px)',
            backgroundSize: '24px 24px',
          }}
        >
          {/* Hint Pill */}
          {!compact && (
            <div className="absolute bottom-2.5 left-3 z-20 pointer-events-none px-2.5 py-1 rounded-lg bg-white/95 dark:bg-slate-900/95 border border-slate-200/80 dark:border-slate-800 text-[11px] text-slate-500 dark:text-slate-400">
              {t('elec_schemes_canvas_hint', 'Колёсико — масштаб, перетаскивание — обзор, клик — инспектор узла')}
            </div>
          )}

          {/* Synchronized World Container (SVG Wires + HTML Node Cards) */}
          <div
            className={`absolute top-0 left-0 origin-top-left ${isPanning ? 'will-change-transform' : ''}`}
            style={{
              width: WORLD_W,
              height: WORLD_H,
              transform: `translate(${view.x}px, ${view.y}px) scale(${view.scale})`,
            }}
          >
            {/* Subtle Blueprint Frame */}
            <div className="absolute inset-0 rounded-2xl border border-dashed border-slate-300/60 dark:border-slate-700/50 pointer-events-none" />

            {/* SVG Wire Layer */}
            <svg
              width={WORLD_W}
              height={WORLD_H}
              viewBox={`0 0 ${WORLD_W} ${WORLD_H}`}
              className="absolute inset-0 overflow-visible"
            >
              <defs>
                {uniqueColors.map((color) => (
                  <marker
                    key={color}
                    id={getMarkerId(color)}
                    viewBox="0 0 10 8"
                    refX="8"
                    refY="4"
                    markerWidth="7"
                    markerHeight="6"
                    orient="auto"
                  >
                    <path d="M 0 0.8 L 9 4 L 0 7.2 z" fill={color} />
                  </marker>
                ))}
              </defs>

              {renderedEdges.map(({ edge, color, markerId, isConnected, path, midX, midY }) => {
                const isHovered = hoveredEdgeId === edge.id;
                const dimmed = Boolean(selectedNodeId) && !isConnected && !isHovered;
                const emphasized = isConnected || isHovered;
                const showPortPill = emphasized && (edge.fromPort || edge.toPort);

                return (
                  <g key={edge.id}>
                    {/* Invisible wider hit area for hover port inspection */}
                    <path
                      d={path}
                      fill="none"
                      stroke="transparent"
                      strokeWidth="14"
                      className="cursor-pointer"
                      onMouseEnter={() => setHoveredEdgeId(edge.id)}
                      onMouseLeave={() => setHoveredEdgeId((prev) => (prev === edge.id ? null : prev))}
                    />

                    {/* Main Wire Path */}
                    <path
                      d={path}
                      fill="none"
                      stroke={color}
                      strokeWidth={emphasized ? 3.2 : 2.2}
                      strokeLinecap="round"
                      strokeOpacity={dimmed ? 0.2 : 0.92}
                      markerEnd={`url(#${markerId})`}
                      className="pointer-events-none transition-opacity duration-200"
                    />

                    {/* Animated Energy Flow Overlay when highlighted */}
                    {emphasized && (
                      <path
                        d={path}
                        fill="none"
                        stroke="#ffffff"
                        strokeWidth="1.8"
                        strokeOpacity="0.7"
                        strokeDasharray="6 10"
                        strokeLinecap="round"
                        className="pointer-events-none"
                      >
                        <animate
                          attributeName="stroke-dashoffset"
                          from="32"
                          to="0"
                          dur="1.1s"
                          repeatCount="indefinite"
                        />
                      </path>
                    )}

                    {/* Edge Port Tooltip Label */}
                    {showPortPill && (
                      <g
                        transform={`translate(${midX.toFixed(1)}, ${midY.toFixed(1)})`}
                        className="pointer-events-none"
                      >
                        <rect
                          x="-58"
                          y="-10"
                          width="116"
                          height="20"
                          rx="6"
                          fill="#0f172a"
                          fillOpacity="0.9"
                          stroke={color}
                          strokeWidth="1"
                        />
                        <text
                          x="0"
                          y="3.5"
                          textAnchor="middle"
                          fill="#f8fafc"
                          fontSize="8.5"
                          fontWeight="700"
                        >
                          {`${edge.fromPort || ''} → ${edge.toPort || ''}`.slice(0, 22)}
                        </text>
                      </g>
                    )}
                  </g>
                );
              })}
            </svg>

            {/* HTML Interactive Node Cards Layer */}
            {nodes.map((node) => {
              const comp = getComponentById(node.componentId);
              const effectiveCount = nodeCounts[node.id] || node.count || 1;
              const isSelected = selectedNodeId === node.id;
              const isNeighbor = connectedNodeIds.has(node.id);
              const isDimmed = Boolean(selectedNodeId) && !isNeighbor;
              const label =
                getLocalizedText(node.label, lang) ||
                getLocalizedText(comp?.name, lang) ||
                node.componentId;
              const accentBar = CATEGORY_ACCENT[comp?.category] || 'bg-orange-500';
              const totalDraw = (comp?.powerDraw || 0) * effectiveCount;
              const totalOut =
                comp?.category === 'generation' ? (comp?.powerOutput || 0) * effectiveCount : 0;

              return (
                <button
                  key={node.id}
                  type="button"
                  data-scheme-node="true"
                  onClick={(e) => {
                    e.stopPropagation();
                    setSelectedNode(isSelected ? null : node.id);
                  }}
                  style={{
                    left: `${node.x}px`,
                    top: `${node.y}px`,
                    transform: 'translate(-50%, -50%)',
                  }}
                  className={`absolute w-[124px] min-h-[68px] rounded-xl border text-left p-2 flex flex-col items-center justify-center gap-1 transition-[border-color,box-shadow,transform,opacity] duration-150 cursor-pointer overflow-visible ${
                    isSelected
                      ? 'z-30 bg-white dark:bg-slate-900 border-orange-500 ring-2 ring-orange-500/45 shadow-lg scale-[1.04]'
                      : isNeighbor && selectedNodeId
                        ? 'z-20 bg-white dark:bg-slate-900 border-orange-400/70 dark:border-orange-500/60 shadow-md'
                        : 'z-10 bg-white/95 dark:bg-slate-900/95 border-slate-200 dark:border-slate-700 hover:border-orange-400 dark:hover:border-orange-500 shadow-xs hover:shadow-md'
                  } ${isDimmed ? 'opacity-45 hover:opacity-85' : 'opacity-100'}`}
                >
                  {/* Top Category Color Strip */}
                  <span
                    className={`absolute top-0 left-3 right-3 h-[3px] rounded-b-full ${accentBar}`}
                  />

                  {/* Quantity Multiplier Badge */}
                  {effectiveCount > 1 && (
                    <span className="absolute -top-2 -right-2 px-1.5 py-0.5 rounded-full bg-orange-500 text-white text-[10px] font-black font-mono leading-none shadow-sm border border-white dark:border-slate-900">
                      ×{effectiveCount}
                    </span>
                  )}

                  {/* Component Icon */}
                  <RustItemIcon
                    shortname={comp?.shortname}
                    alt={label}
                    className="w-8 h-8"
                    fallbackType={comp?.category === 'storage' ? 'box' : comp?.category === 'generation' ? 'zap' : 'cpu'}
                  />

                  {/* Node Label */}
                  <span className="w-full text-[10px] font-bold leading-tight text-center text-slate-800 dark:text-slate-100 line-clamp-2">
                    {label}
                  </span>

                  {/* Subtle Power Badge */}
                  {(totalOut > 0 || totalDraw > 0) && (
                    <span
                      className={`text-[9px] font-mono font-bold leading-none px-1.5 py-0.5 rounded-md ${
                        totalOut > 0
                          ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-400'
                          : 'bg-amber-500/12 text-amber-700 dark:text-amber-300'
                      }`}
                    >
                      {totalOut > 0 ? `+${totalOut} rW` : `-${totalDraw} rW`}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Node Inspector Card ("Что это и для чего нужно") */}
      {!compact && (
        <div className="bg-slate-50 dark:bg-slate-950/60 rounded-2xl border border-slate-200 dark:border-slate-800 p-4">
          <div className="flex items-center justify-between gap-2 mb-3">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
              <MousePointerClick className="w-3.5 h-3.5 text-orange-500" />
              {t('elec_schemes_node_details_title', 'Что это и для чего нужно')}
            </h4>
            {selectedNode && (
              <span className="text-[11px] font-mono text-slate-400 dark:text-slate-500">
                #{selectedNode.id}
              </span>
            )}
          </div>

          {!selectedNode ? (
            <div className="flex items-center gap-3 py-2 text-xs text-slate-500 dark:text-slate-400">
              <div className="w-9 h-9 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-center justify-center text-orange-500 shrink-0">
                <MousePointerClick className="w-4 h-4" />
              </div>
              <p>
                {t(
                  'elec_schemes_node_click_prompt',
                  'Нажмите на любой компонент на схеме, чтобы увидеть его назначение, энергопотребление и подключения.'
                )}
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Top Node Summary */}
              <div className="flex flex-col sm:flex-row sm:items-start gap-3.5">
                <div className="w-14 h-14 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-center justify-center shrink-0 p-2">
                  <RustItemIcon
                    shortname={selectedComp?.shortname}
                    alt={getLocalizedText(selectedNode.label, lang)}
                    className="w-10 h-10"
                  />
                </div>
                <div className="min-w-0 flex-1 space-y-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h5 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                        {getLocalizedText(selectedNode.label, lang) ||
                          getLocalizedText(selectedComp?.name, lang)}
                      </h5>
                      {selectedComp && (
                        <span className="text-xs text-slate-500 dark:text-slate-400">
                          ({getLocalizedText(selectedComp.name, lang)})
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-300 mt-1 leading-relaxed">
                      {getLocalizedText(selectedNode.roleDescription, lang) ||
                        getLocalizedText(selectedComp?.defaultRole, lang)}
                    </p>
                  </div>

                  {/* Quick Stat Pills */}
                  <div className="flex flex-wrap gap-2">
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200">
                      <span className="text-slate-400">{t('elec_schemes_node_qty', 'Кол-во')}:</span>
                      <span className="font-mono font-bold text-orange-600 dark:text-orange-400">
                        ×{selectedCount}
                      </span>
                    </span>

                    {(selectedComp?.powerDraw || 0) > 0 && (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-500/10 border border-amber-500/25 text-xs font-semibold text-amber-800 dark:text-amber-300">
                        <Zap className="w-3.5 h-3.5" />
                        <span>{t('elec_schemes_node_draw', 'Потребление')}:</span>
                        <span className="font-mono font-bold">
                          {selectedComp.powerDraw * selectedCount} rW
                        </span>
                      </span>
                    )}

                    {(selectedComp?.powerOutput || 0) > 0 && (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-500/10 border border-emerald-500/25 text-xs font-semibold text-emerald-800 dark:text-emerald-300">
                        <Zap className="w-3.5 h-3.5" />
                        <span>{t('elec_schemes_node_output', 'Выход')}:</span>
                        <span className="font-mono font-bold">
                          {selectedComp.powerOutput * selectedCount} rW
                        </span>
                      </span>
                    )}

                    {(selectedComp?.batteryCapacity || 0) > 0 && (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-sky-500/10 border border-sky-500/25 text-xs font-semibold text-sky-800 dark:text-sky-300">
                        <BatteryCharging className="w-3.5 h-3.5" />
                        <span>{t('elec_schemes_node_capacity', 'Ёмкость')}:</span>
                        <span className="font-mono font-bold">
                          {(selectedComp.batteryCapacity * selectedCount).toLocaleString()} rWm
                        </span>
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {/* Incoming & Outgoing Connections */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-3 border-t border-slate-200/80 dark:border-slate-800">
                {/* Incoming */}
                <div className="space-y-1.5">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1">
                    <ArrowDownLeft className="w-3.5 h-3.5 text-emerald-500" />
                    {t('elec_schemes_node_incoming', 'Входящие подключения')} ({incomingEdges.length})
                  </div>
                  {incomingEdges.length === 0 ? (
                    <p className="text-xs text-slate-400 dark:text-slate-500 italic">
                      {t('elec_schemes_node_no_wires', 'Нет подключений')}
                    </p>
                  ) : (
                    <div className="space-y-1.5">
                      {incomingEdges.map((edge) => {
                        const peer = nodeMap[edge.from];
                        const peerComp = getComponentById(peer?.componentId);
                        const wireColor = getEdgeColor(edge);
                        return (
                          <button
                            key={edge.id}
                            type="button"
                            onClick={() => setSelectedNode(peer.id)}
                            className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-orange-400 dark:hover:border-orange-500 text-left transition-colors cursor-pointer"
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <span
                                className="w-2.5 h-2.5 rounded-full shrink-0"
                                style={{ backgroundColor: wireColor }}
                              />
                              <RustItemIcon
                                shortname={peerComp?.shortname}
                                className="w-5 h-5"
                              />
                              <span className="text-xs font-semibold text-slate-800 dark:text-slate-100 truncate">
                                {getLocalizedText(peer?.label, lang) ||
                                  getLocalizedText(peerComp?.name, lang)}
                              </span>
                            </div>
                            <span className="text-[10px] font-mono text-slate-500 dark:text-slate-400 shrink-0">
                              {getWireTypeLabel(edge.wireType)}
                              {edge.toPort ? ` • ${edge.toPort}` : ''}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Outgoing */}
                <div className="space-y-1.5">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1">
                    <ArrowUpRight className="w-3.5 h-3.5 text-orange-500" />
                    {t('elec_schemes_node_outgoing', 'Исходящие подключения')} ({outgoingEdges.length})
                  </div>
                  {outgoingEdges.length === 0 ? (
                    <p className="text-xs text-slate-400 dark:text-slate-500 italic">
                      {t('elec_schemes_node_no_wires', 'Нет подключений')}
                    </p>
                  ) : (
                    <div className="space-y-1.5">
                      {outgoingEdges.map((edge) => {
                        const peer = nodeMap[edge.to];
                        const peerComp = getComponentById(peer?.componentId);
                        const wireColor = getEdgeColor(edge);
                        return (
                          <button
                            key={edge.id}
                            type="button"
                            onClick={() => setSelectedNode(peer.id)}
                            className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-orange-400 dark:hover:border-orange-500 text-left transition-colors cursor-pointer"
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <span
                                className="w-2.5 h-2.5 rounded-full shrink-0"
                                style={{ backgroundColor: wireColor }}
                              />
                              <RustItemIcon
                                shortname={peerComp?.shortname}
                                className="w-5 h-5"
                              />
                              <span className="text-xs font-semibold text-slate-800 dark:text-slate-100 truncate">
                                {getLocalizedText(peer?.label, lang) ||
                                  getLocalizedText(peerComp?.name, lang)}
                              </span>
                            </div>
                            <span className="text-[10px] font-mono text-slate-500 dark:text-slate-400 shrink-0">
                              {getWireTypeLabel(edge.wireType)}
                              {edge.fromPort ? ` • ${edge.fromPort}` : ''}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

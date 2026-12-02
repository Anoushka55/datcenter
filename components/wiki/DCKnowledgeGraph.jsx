'use client';
import { useRef, useState, useCallback, useEffect, useMemo } from 'react';
import { ZoomIn, ZoomOut, Maximize2 } from 'lucide-react';
import { NODES, EDGES, CATEGORIES } from '@/data/dcKnowledgeGraph';

const ForceGraph2D =
  typeof window !== 'undefined'
    ? require('react-force-graph-2d').default
    : null;

function catColor(categoryId, categories = CATEGORIES) {
  return categories.find(c => c.id === categoryId)?.color ?? '#64748b';
}

function catLabel(categoryId, categories = CATEGORIES) {
  return categories.find(c => c.id === categoryId)?.label ?? categoryId;
}

// Fixed-layout mode (the market graph enriched with the estate graph, about 21,000 nodes):
// positions come precomputed, links are drawn by force-graph in batches, instance-to-instance
// links appear only when zoomed in, and anything off screen is skipped.
// Drawn on a KPMG navy canvas: thin crisp lines from force-graph, and a glow pass under them
// (onRenderFramePre) for the concept and bridge links, or for the selected node's links.
const LINK_COLORS = { market: 'rgba(172,234,255,0.30)', bridge: 'rgba(0,184,245,0.65)', type: 'rgba(118,210,255,0.13)', instance: 'rgba(118,210,255,0.16)' };
const LINK_WIDTHS = { market: 0.7, bridge: 1, type: 0.6, instance: 0.45 };
const CANVAS_BG = 'radial-gradient(ellipse at 50% 48%, #0D3474 0%, #082457 38%, #051A40 70%, #03112B 100%)';
const LABEL_INK = 'rgba(232,241,255,0.92)';
const LABEL_HALO = 'rgba(3,17,43,0.85)';
const INSTANCE_LINKS_FROM = 1.1;
const idOf = (end) => end?.id ?? end;

function fixedRadius(node, k) {
  if (node.tier === 'instance') return Math.max(1.5, 0.95 / k);
  if (node.tier === 'hub') return Math.max(5.5, 3.6 / k);
  const s = (node.size ?? 8) - 6;
  return Math.max(3.4 + s * 0.22, (2.4 + s * 0.12) / k);
}

function fixedLabelShown(node, k) {
  if (node.tier === 'instance') return k >= 2.6;
  if (node.tier === 'hub') return k >= (node.count > 40 ? 0.18 : 0.6);
  return k >= ((node.size ?? 8) >= 14 ? 0.18 : (node.size ?? 8) >= 12 ? 0.4 : 0.75);
}

function buildNeighborSet(nodeId, edges) {
  const s = new Set();
  edges.forEach(e => {
    const src = e.source?.id ?? e.source;
    const tgt = e.target?.id ?? e.target;
    if (src === nodeId) s.add(tgt);
    if (tgt === nodeId) s.add(src);
  });
  return s;
}

// nodes / edges / categories default to the market knowledge graph; the wiki's
// pattern-memory mode passes the Nexus pattern graph instead.
// fixedLayout: nodes carry fx/fy (see lib/wiki/estate-graph.js); no simulation, no dragging.
// focus: { id, n } centres on and selects a node; bump n to repeat.
export default function DCKnowledgeGraph({ activeCategory = 'all', nodes: srcNodes = NODES, edges: srcEdges = EDGES, categories = CATEGORIES, onSelect, fixedLayout = false, focus = null }) {
  const fgRef = useRef(null);
  const containerRef = useRef(null);
  const zoomedRef = useRef(false);
  const [dimensions, setDimensions] = useState({ w: 900, h: 600, measured: false });
  const [mounted, setMounted] = useState(false);
  const [hoveredNode, setHoveredNode] = useState(null);
  const [hoverPos, setHoverPos] = useState({ x: 0, y: 0 });
  const [selectedNode, setSelectedNode] = useState(null);
  const kRef = useRef(1);
  const boundsRef = useRef(null);
  const pointerRef = useRef({ x: 0, y: 0 });
  const focusDone = useRef(null);

  useEffect(() => { setMounted(true); }, []);

  useEffect(() => {
    if (!containerRef.current) return;
    const ro = new ResizeObserver(entries => {
      const { width, height } = entries[0].contentRect;
      setDimensions({ w: Math.floor(width), h: Math.floor(height), measured: true });
    });
    ro.observe(containerRef.current);
    return () => ro.disconnect();
  }, []);

  // Reset zoom flag when category changes so new layout auto-fits
  useEffect(() => { zoomedRef.current = false; }, [activeCategory, srcNodes]);

  // Reset selected node when category changes
  // The page's detail panel follows; a focus request in the same render selects again after this.
  useEffect(() => { setSelectedNode(null); onSelect?.(null); }, [activeCategory, srcNodes]); // eslint-disable-line react-hooks/exhaustive-deps

  const graphData = useMemo(() => {
    let nodes, links;
    if (activeCategory === 'all') {
      nodes = srcNodes.map(n => ({ ...n }));
      links = srcEdges.filter(e => e.source && e.target).map(e => ({ ...e }));
    } else {
      const ids = new Set(srcNodes.filter(n => n.category === activeCategory).map(n => n.id));
      const validEdges = srcEdges.filter(e => e.source && e.target);
      validEdges.forEach(e => {
        const s = e.source?.id ?? e.source;
        const t = e.target?.id ?? e.target;
        if (ids.has(s)) ids.add(t);
        if (ids.has(t)) ids.add(s);
      });
      nodes = srcNodes.filter(n => ids.has(n.id)).map(n => ({ ...n }));
      links = validEdges.filter(e => {
        const s = e.source?.id ?? e.source;
        const t = e.target?.id ?? e.target;
        return ids.has(s) && ids.has(t);
      }).map(e => ({ ...e }));
    }
    return { nodes, links };
  }, [activeCategory, srcNodes, srcEdges]);

  // Weak pull toward the centre so nodes without links stay with the graph
  // instead of drifting to the edge of the canvas.
  useEffect(() => {
    const fg = fgRef.current;
    if (!fg || fixedLayout) return;
    let simNodes = [];
    const gravity = (alpha) => {
      for (const n of simNodes) {
        n.vx -= (n.x ?? 0) * 0.03 * alpha;
        n.vy -= (n.y ?? 0) * 0.03 * alpha;
      }
    };
    gravity.initialize = (ns) => { simNodes = ns; };
    fg.d3Force('gravity', gravity);
  }, [mounted, graphData, fixedLayout]);

  // Centre on and select a node asked for from outside (search, detail panel).
  useEffect(() => {
    if (!focus || focusDone.current === focus.n || !fgRef.current) return;
    if (focus.id == null) { focusDone.current = focus.n; setSelectedNode(null); onSelect?.(null); return; }
    const node = graphData.nodes.find((n) => n.id === focus.id);
    if (!node) return;
    focusDone.current = focus.n;
    zoomedRef.current = true;
    fgRef.current.centerAt(node.x, node.y, 700);
    fgRef.current.zoom(Math.max(kRef.current, node.tier === 'instance' ? 3.4 : node.tier === 'hub' ? 1.6 : 1.2), 700);
    setSelectedNode(node);
    onSelect?.(node);
  }, [focus, graphData, onSelect]);

  const neighborSet = useMemo(() => {
    if (!selectedNode) return new Set();
    const s = buildNeighborSet(selectedNode.id, graphData.links);
    // A type hub's neighbours include every record of that type.
    if (selectedNode.hub) for (const n of graphData.nodes) if (n.type === selectedNode.type) s.add(n.id);
    return s;
  }, [selectedNode, graphData]);

  const paintFixed = useCallback((node, ctx, k) => {
    const x = node.x ?? 0;
    const y = node.y ?? 0;
    const r = fixedRadius(node, k);
    const b = boundsRef.current;
    if (b && (x + r + 80 / k < b.x0 || x - r - 80 / k > b.x1 || y + r + 30 / k < b.y0 || y - r - 30 / k > b.y1)) return;
    const color = catColor(node.category, categories);
    const isSelected = selectedNode?.id === node.id;
    const isHovered = hoveredNode?.id === node.id;
    const isNeighbor = !!selectedNode && neighborSet.has(node.id);
    const isDimmed = !!selectedNode && !isSelected && !isNeighbor;
    ctx.globalAlpha = isDimmed ? (node.tier === 'instance' ? 0.06 : 0.14) : 1;
    const lit = isSelected || isHovered;
    if (node.tier === 'instance') {
      ctx.beginPath();
      ctx.arc(x, y, lit ? r * 1.8 : r, 0, 2 * Math.PI);
      ctx.fillStyle = lit ? '#ffffff' : color + 'b8';
      ctx.fill();
    } else {
      // Soft halo instead of shadowBlur: a few hundred blurred arcs a frame would be too slow.
      ctx.beginPath();
      ctx.arc(x, y, r * (lit ? 3 : 2.3), 0, 2 * Math.PI);
      ctx.fillStyle = color + (lit ? '55' : '26');
      ctx.fill();
      ctx.beginPath();
      ctx.arc(x, y, r, 0, 2 * Math.PI);
      ctx.fillStyle = color;
      ctx.fill();
      ctx.strokeStyle = lit ? '#ffffff' : 'rgba(255,255,255,0.75)';
      ctx.lineWidth = (lit ? 1.8 : 1) / k;
      ctx.stroke();
      if (node.tier === 'hub') {
        ctx.beginPath();
        ctx.arc(x, y, r * 0.38, 0, 2 * Math.PI);
        ctx.fillStyle = '#ffffff';
        ctx.fill();
      }
    }
    const showLabel = isSelected || isHovered || (isNeighbor && k >= 1.5) || (!isDimmed && fixedLabelShown(node, k));
    if (showLabel) {
      const px = node.tier === 'instance' ? 9 : node.tier === 'hub' ? 10.5 : (node.size ?? 8) >= 12 ? 11 : 9.5;
      ctx.font = `${node.tier === 'hub' || (node.size ?? 8) >= 12 ? '600 ' : ''}${px / k}px Inter, system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.lineJoin = 'round';
      ctx.strokeStyle = LABEL_HALO;
      ctx.lineWidth = 3 / k;
      // A type's name goes under its whole disc of records, not on top of them.
      const ly = y + (node.tier === 'hub' && !isSelected && !isHovered ? Math.max(r, (node.disc ?? 0) + 2) : r) + 2 / k;
      ctx.strokeText(node.label, x, ly);
      ctx.fillStyle = lit ? '#ffffff' : LABEL_INK;
      ctx.fillText(node.label, x, ly);
    }
    ctx.globalAlpha = 1;
  }, [selectedNode, hoveredNode, neighborSet, categories]);

  const pointerAreaFixed = useCallback((node, color, ctx, k) => {
    const r = fixedRadius(node, k) + 1.5 / k;
    const b = boundsRef.current;
    if (b && (node.x + r < b.x0 || node.x - r > b.x1 || node.y + r < b.y0 || node.y - r > b.y1)) return;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(node.x, node.y, r, 0, 2 * Math.PI);
    ctx.fill();
  }, []);

  const touchesSelected = useCallback((l) => !!selectedNode && (idOf(l.source) === selectedNode.id || idOf(l.target) === selectedNode.id), [selectedNode]);
  const linkVisibleFixed = useCallback((l) => l.tier !== 'instance' || kRef.current >= INSTANCE_LINKS_FROM || touchesSelected(l), [touchesSelected]);
  const linkColorFixed = useCallback((l) => (selectedNode ? (touchesSelected(l) ? 'rgba(220,244,255,0.95)' : 'rgba(118,210,255,0.035)') : LINK_COLORS[l.tier] ?? LINK_COLORS.market), [selectedNode, touchesSelected]);
  const linkWidthFixed = useCallback((l) => (touchesSelected(l) ? 1.2 : LINK_WIDTHS[l.tier] ?? 0.7), [touchesSelected]);
  // Links that glow: concept and bridge links normally, the selected node's links when one is selected.
  const glowLinks = useMemo(() => {
    if (!fixedLayout) return [];
    if (selectedNode) return graphData.links.filter((l) => idOf(l.source) === selectedNode.id || idOf(l.target) === selectedNode.id);
    return graphData.links.filter((l) => l.tier === 'market' || l.tier === 'bridge');
  }, [fixedLayout, graphData, selectedNode]);
  const posById = useMemo(() => new Map(graphData.nodes.map((n) => [n.id, n])), [graphData]);
  const framePre = useCallback((ctx, k) => {
    const t = ctx.getTransform();
    const c = ctx.canvas;
    boundsRef.current = { x0: -t.e / t.a, y0: -t.f / t.d, x1: (c.width - t.e) / t.a, y1: (c.height - t.f) / t.d };
    if (!glowLinks.length) return;
    ctx.save();
    ctx.beginPath();
    for (const l of glowLinks) {
      const a = typeof l.source === 'object' ? l.source : posById.get(l.source);
      const b = typeof l.target === 'object' ? l.target : posById.get(l.target);
      if (a?.x == null || b?.x == null) continue;
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
    }
    ctx.lineCap = 'round';
    ctx.shadowColor = selectedNode ? '#ACEAFF' : '#00B8F5';
    ctx.shadowBlur = selectedNode ? 18 : 12;
    ctx.strokeStyle = selectedNode ? 'rgba(172,234,255,0.5)' : 'rgba(0,184,245,0.22)';
    ctx.lineWidth = (selectedNode ? 4.5 : 3.2) / k;
    ctx.stroke();
    ctx.restore();
  }, [glowLinks, posById, selectedNode]);
  const onZoom = useCallback(({ k }) => { kRef.current = k; }, []);
  const noPaint = useCallback(() => {}, []);

  const nodeCanvasObject = useCallback((node, ctx, globalScale) => {
    const x = node.x ?? 0;
    const y = node.y ?? 0;
    const baseR = (node.size ?? 8) * 0.55;
    const r = Math.max(3, baseR / Math.max(0.6, Math.sqrt(globalScale) * 0.75));
    const color = catColor(node.category, categories);

    const isSelected = selectedNode?.id === node.id;
    const isHovered = hoveredNode?.id === node.id;
    const hasSelection = !!selectedNode;
    const isNeighbor = hasSelection ? neighborSet.has(node.id) : false;
    const isDimmed = hasSelection && !isSelected && !isNeighbor;

    ctx.globalAlpha = isDimmed ? 0.12 : 1;

    // Glow for selected/hovered
    if (isSelected || isHovered) {
      ctx.shadowColor = color;
      ctx.shadowBlur = 12 / globalScale;
    } else {
      ctx.shadowBlur = 0;
    }

    ctx.beginPath();
    ctx.arc(x, y, r, 0, 2 * Math.PI);
    ctx.fillStyle = isSelected ? color : isHovered ? color + 'ee' : color + 'bb';
    ctx.fill();

    if (isSelected || isHovered) {
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.5 / globalScale;
      ctx.stroke();
    } else {
      ctx.strokeStyle = 'rgba(26,31,54,0.15)';
      ctx.lineWidth = 1 / globalScale;
      ctx.stroke();
    }

    ctx.shadowBlur = 0;

    // Always-visible label
    const minScaleForLabel = 0.15;
    if (globalScale >= minScaleForLabel) {
      const fontSize = Math.max(5, Math.min(11, (node.size >= 12 ? 10 : 8.5) / Math.max(0.8, Math.sqrt(globalScale))));
      ctx.font = `${node.size >= 12 ? '600 ' : ''}${fontSize}px Inter, system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.fillStyle = isDimmed ? 'rgba(26,31,54,0.15)' : isSelected || isHovered ? '#1A1F36' : 'rgba(26,31,54,0.65)';
      ctx.fillText(node.label, x, y + r + 2 / globalScale);
    }

    ctx.globalAlpha = 1;
  }, [selectedNode, hoveredNode, neighborSet, categories]);

  const linkCanvasObject = useCallback((link, ctx, globalScale) => {
    const src = link.source;
    const tgt = link.target;
    if (src?.x == null || tgt?.x == null) return;

    const hasSelection = !!selectedNode;
    const srcId = src.id ?? src;
    const tgtId = tgt.id ?? tgt;
    const isRelevant = !hasSelection || (neighborSet.has(srcId) && neighborSet.has(tgtId));

    ctx.globalAlpha = isRelevant ? (hasSelection ? 0.5 : 0.3) : 0.04;
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 0.7 / Math.max(1, globalScale);
    ctx.beginPath();
    ctx.moveTo(src.x, src.y);
    ctx.lineTo(tgt.x, tgt.y);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }, [selectedNode, neighborSet]);

  // force-graph's hover callback carries no pointer event, so the position comes from mousemove.
  const handleNodeHover = useCallback((node) => {
    setHoveredNode(node ?? null);
    if (node) setHoverPos({ ...pointerRef.current });
  }, []);
  const trackPointer = useCallback((e) => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (rect) pointerRef.current = { x: e.clientX - rect.left, y: e.clientY - rect.top };
  }, []);

  const handleNodeClick = useCallback((node) => {
    setSelectedNode(prev => {
      const next = prev?.id === node.id ? null : node;
      onSelect?.(next);
      return next;
    });
  }, [onSelect]);

  // Fixed layout: no engine run to wait for, but the fit must wait until the canvas has its real size.
  useEffect(() => {
    if (!fixedLayout || !dimensions.measured || zoomedRef.current) return undefined;
    const t = setTimeout(() => {
      if (!zoomedRef.current && fgRef.current) { fgRef.current.zoomToFit(500, 30); zoomedRef.current = true; }
    }, 120);
    return () => clearTimeout(t);
  }, [fixedLayout, dimensions, graphData, mounted]);

  const handleEngineStop = useCallback(() => {
    if (fixedLayout) return;
    if (!zoomedRef.current && fgRef.current) {
      fgRef.current.zoomToFit(600, 50);
      zoomedRef.current = true;
    }
  }, [fixedLayout]);

  // With a detail panel beside the graph (fixed layout), the card follows the pointer only.
  const activeNode = fixedLayout ? hoveredNode : selectedNode ?? hoveredNode;

  return (
    <div className="relative w-full h-full bg-white p-3">
    <div ref={containerRef} className={`relative w-full h-full ${fixedLayout ? 'rounded-xl overflow-hidden' : ''}`} style={fixedLayout ? { background: CANVAS_BG } : undefined} onMouseMove={trackPointer}>
      {mounted && ForceGraph2D && (
        <ForceGraph2D
          ref={fgRef}
          graphData={graphData}
          width={dimensions.w}
          height={dimensions.h}
          backgroundColor={fixedLayout ? 'rgba(0,0,0,0)' : '#ffffff'}
          nodeCanvasObject={fixedLayout ? paintFixed : nodeCanvasObject}
          nodeCanvasObjectMode={() => 'replace'}
          {...(fixedLayout
            ? { linkColor: linkColorFixed, linkWidth: linkWidthFixed, linkVisibility: linkVisibleFixed, linkPointerAreaPaint: noPaint, nodePointerAreaPaint: pointerAreaFixed, onRenderFramePre: framePre, onZoom }
            : { linkCanvasObject, linkCanvasObjectMode: () => 'replace' })}
          onNodeHover={handleNodeHover}
          onNodeClick={handleNodeClick}
          onBackgroundClick={() => { setSelectedNode(null); onSelect?.(null); }}
          nodeLabel=""
          enableNodeDrag={!fixedLayout}
          enableZoomInteraction
          enablePanInteraction
          minZoom={0.05}
          d3AlphaDecay={0.025}
          d3VelocityDecay={0.35}
          warmupTicks={fixedLayout ? 0 : 80}
          cooldownTicks={fixedLayout ? 0 : 200}
          onEngineStop={handleEngineStop}
        />
      )}

      {/* Hover / selected tooltip */}
      {activeNode && (
        <div
          className="absolute z-30 w-64 pointer-events-none"
          style={{
            left: Math.min(hoverPos.x + 16, dimensions.w - 272),
            top: Math.max(8, Math.min(hoverPos.y - 10, dimensions.h - 160)),
          }}
        >
          <div className="bg-white/97 backdrop-blur-sm rounded-xl border border-grey-border shadow-2xl p-3.5">
            <div className="flex items-center gap-2 mb-2">
              <div
                className="w-3 h-3 rounded-full flex-shrink-0"
                style={{ background: catColor(activeNode.category, categories) }}
              />
              <span className="font-bold text-text-primary text-sm leading-tight">{activeNode.label}</span>
            </div>
            <span
              className="inline-block text-[9px] px-2 py-0.5 rounded-full font-semibold mb-2"
              style={{
                background: catColor(activeNode.category, categories) + '18',
                color: catColor(activeNode.category, categories),
              }}
            >
              {catLabel(activeNode.category, categories)}
            </span>
            <p className="text-[10px] text-text-secondary leading-relaxed">{activeNode.description}</p>
            {!fixedLayout && selectedNode?.id === activeNode.id && (
              <p className="text-[9px] text-text-muted mt-2">Click again to deselect</p>
            )}
          </div>
        </div>
      )}

      {/* Zoom controls */}
      <div className="absolute bottom-5 right-5 flex flex-col gap-1.5">
        {[
          { icon: <ZoomIn size={13} />, action: () => fgRef.current?.zoom(1.4, 300) },
          { icon: <ZoomOut size={13} />, action: () => fgRef.current?.zoom(0.714, 300) },
          { icon: <Maximize2 size={13} />, action: () => fgRef.current?.zoomToFit(400, 50) },
        ].map((btn, i) => (
          <button
            key={i}
            onClick={btn.action}
            className="w-8 h-8 bg-white border border-grey-border rounded-lg shadow-md text-text-secondary flex items-center justify-center hover:bg-grey-bg hover:text-text-primary transition-colors"
          >
            {btn.icon}
          </button>
        ))}
      </div>

      {/* Click-outside hint */}
      {!selectedNode && !hoveredNode && (
        <div className={`absolute bottom-5 left-1/2 -translate-x-1/2 text-[10px] pointer-events-none select-none ${fixedLayout ? 'text-white/45' : 'text-text-muted'}`}>
          {fixedLayout ? 'Scroll to zoom · Zoom in to see record-to-record links · Click a node for its detail' : 'Drag to explore · Scroll to zoom · Click a node to highlight connections'}
        </div>
      )}
    </div>
    </div>
  );
}

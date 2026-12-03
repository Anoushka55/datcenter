'use client';
// A building's digital twin in 3D: floors, rooms and equipment from its handover (laid out by
// lib/eaiq/twin-layout.js). Used for DC-01 in the Command Centre, coloured by live state (rack
// inlets, the baggage reconciliation racks, a stopped CRAH and the racks it cools), and for
// Terminal 2 Pier B in Enterprise Asset Intelligence, where units with a handover data problem
// are outlined. Click a hall to select it (DC-01).
import { useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { CameraControls, Edges, Html } from '@react-three/drei';
import { Box, Layers } from 'lucide-react';

export const COL = {
  baggage: '#F97316', fids: '#22D3EE', vertical: '#A78BFA', bridge: '#CBD5E1', flag: '#FBBF24',
  bg: '#0D1A33', slab: '#172744', room: '#1F3358', hall: '#24416F', hallSel: '#2E5A9A', edge: '#5F7FB0', edgeSel: '#7DD3FC',
  rackBody: '#2A3446', rackBrs: '#1D4ED8', capNone: '#64748B', ok: '#22D3A7', warn: '#F5A623', alarm: '#FF4D4D',
  crah: '#38BDF8', cdu: '#818CF8', power: '#E0A100', cooling: '#3B82F6', misc: '#8792A6', busway: '#B98B2E', free: '#94A3B8',
};
const FLOOR_GAP = 9;   // metres between floors in the whole-building view
/** "L01-Data-hall-01" → "Data-hall 1" */
const roomLabel = (name) => { const m = name.replace(/^L0\d-/, '').match(/^(.*?)-0?(\d+)$/); return m ? `${m[1]} ${m[2]}` : name; };

function Pulse({ color, children, on }) {
  const m = useRef();
  useFrame(({ clock }) => { if (m.current) m.current.emissiveIntensity = on ? 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(clock.elapsedTime * 5)) : 0; });
  return <meshStandardMaterial ref={m} color={color} emissive={color} emissiveIntensity={0} roughness={0.6}>{children}</meshStandardMaterial>;
}

function Item({ it, y0, state, onHover, hovered }) {
  const y = y0 + (it.y ?? 0);
  if (it.kind === 'rack') {
    const s = state.racks?.[it.id] ?? {};
    const cap = s.level === 'alarm' ? COL.alarm : s.level === 'warn' ? COL.warn : s.level === 'ok' ? COL.ok : COL.capNone;
    const hot = s.level === 'alarm' || (state.crahDown && s.impacted);
    return (
      <group position={[it.x, y, it.z]} onPointerOver={(e) => { e.stopPropagation(); onHover(it); }} onPointerOut={() => onHover(null)}>
        <mesh position={[0, it.h / 2, 0]} castShadow>
          <boxGeometry args={[it.w * 0.94, it.h, it.d * 0.96]} />
          <meshStandardMaterial color={s.brs ? COL.rackBrs : COL.rackBody} roughness={0.55} metalness={0.3} />
          {hovered ? <Edges color="#FFFFFF" /> : state.flags?.has(it.id) && <Edges color={COL.flag} />}
        </mesh>
        <mesh position={[0, it.h + 0.04, 0]}>
          <boxGeometry args={[it.w * 0.94, 0.08, it.d * 0.96]} />
          <Pulse color={cap} on={hot} />
        </mesh>
      </group>);
  }
  const stopped = it.kind === 'crah' && state.crahDown?.has(it.id);
  const color = stopped ? COL.alarm : COL[it.kind] ?? COL.misc;
  return (
    <mesh position={[it.x, y + it.h / 2, it.z]} onPointerOver={(e) => { e.stopPropagation(); onHover(it); }} onPointerOut={() => onHover(null)} castShadow>
      <boxGeometry args={[it.w, it.h, it.d]} />
      {stopped ? <Pulse color={COL.alarm} on /> : <meshStandardMaterial color={color} roughness={0.6} metalness={0.2} />}
      {hovered ? <Edges color="#FFFFFF" /> : state.flags?.has(it.id) && <Edges color={COL.flag} />}
    </mesh>
  );
}

function Floor({ f, y0, L, state, hall, onHall, onHover, hover, labels, see }) {
  const rooms = L.rooms.filter((r) => r.floor === f.name);
  return (
    <group>
      <mesh position={[L.footprint.w / 2, y0 - 0.15, L.footprint.d / 2]} receiveShadow>
        <boxGeometry args={[L.footprint.w, 0.3, L.footprint.d]} />
        <meshStandardMaterial color={COL.slab} transparent opacity={see ? 0.16 : 0.95} depthWrite={!see} />
        <Edges color="#33507F" />
      </mesh>
      {rooms.map((r) => {
        const sel = r.name === hall;
        return (
          <group key={r.name}>
            <mesh position={[r.x + r.w / 2, y0 + 0.02, r.z + r.d / 2]} onClick={(e) => { if (r.hall) { e.stopPropagation(); onHall(r.name); } }}
              onPointerOver={(e) => { if (r.hall) { e.stopPropagation(); document.body.style.cursor = 'pointer'; } }} onPointerOut={() => { document.body.style.cursor = ''; }}>
              <boxGeometry args={[r.w, 0.04, r.d]} />
              <meshStandardMaterial color={sel ? COL.hallSel : r.hall ? COL.hall : COL.room} transparent opacity={see ? 0.35 : 1} depthWrite={!see} />
            </mesh>
            <mesh position={[r.x + r.w / 2, y0 + 1.5, r.z + r.d / 2]}>
              <boxGeometry args={[r.w, 3, r.d]} />
              <meshBasicMaterial transparent opacity={sel ? 0.06 : 0.025} color={sel ? COL.edgeSel : '#FFFFFF'} depthWrite={false} />
              <Edges color={sel ? COL.edgeSel : COL.edge} />
            </mesh>
            {labels && (
              <Html position={[r.x + r.w / 2, y0 + (r.hall ? 3.4 : 3.1), r.z + (r.hall ? 1.2 : r.d / 2)]} center zIndexRange={[20, 0]} style={{ pointerEvents: 'none' }}>
                <div style={{ whiteSpace: 'nowrap', fontSize: r.hall ? 11 : 9, fontWeight: r.hall ? 700 : 500, color: sel ? '#E0F2FE' : '#CBD5E1', textShadow: '0 1px 2px #000' }}>
                  {roomLabel(r.name)}{r.hall ? ` · ${Math.round(r.area)} m²` : ''}
                </div>
              </Html>)}
          </group>);
      })}
      {L.aisles.filter((a) => a.floor === f.name).map((a, i) => (
        <mesh key={`a${i}`} position={[a.x, y0 + a.h / 2, a.z]}>
          <boxGeometry args={[a.w + 0.1, a.h, a.d]} />
          <meshBasicMaterial color="#7DD3FC" transparent opacity={0.07} depthWrite={false} />
          <Edges color="#3B6EA8" />
        </mesh>))}
      {L.free.filter((p) => p.floor === f.name).map((p, i) => (
        <mesh key={`f${i}`} position={[p.x, y0 + 0.3, p.z]}>
          <boxGeometry args={[p.w * 0.9, 0.6, p.d * 0.9]} />
          <meshBasicMaterial color={COL.free} wireframe transparent opacity={0.45} />
        </mesh>))}
      {L.items.filter((it) => it.floor === f.name).map((it) => <Item key={it.id} it={it} y0={y0} state={state} onHover={onHover} hovered={hover?.id === it.id} />)}
    </group>
  );
}

function Rig({ target, low }) {
  const ref = useRef();
  useEffect(() => {
    if (!ref.current || !target) return;
    const [cx, cy, cz, span] = target;
    const dir = low ? [0.6, 0.42, 0.68] : [0.42, 0.72, 0.56]; const dist = span * 1.15;
    ref.current.setLookAt(cx + dir[0] * dist, cy + dir[1] * dist, cz + dir[2] * dist, cx, cy, cz, true);
  }, [target?.join(',')]); // eslint-disable-line react-hooks/exhaustive-deps
  return <CameraControls ref={ref} makeDefault minDistance={6} maxDistance={220} maxPolarAngle={Math.PI / 2.05} />;
}

const DC_LEGEND = [
  { title: 'Rack inlet', items: [[COL.ok, 'normal'], [COL.warn, 'warning'], [COL.alarm, 'alarm'], [COL.capNone, 'no sensor']] },
  { title: 'Units', items: [[COL.rackBrs, 'Baggage reconciliation rack'], [COL.crah, 'CRAH'], [COL.cdu, 'CDU'], [COL.power, 'power'], [COL.cooling, 'cooling plant'], [COL.free, 'free position']] },
];

export default function Twin3D({ layout: L, state = {}, hall, onHall, unplaced = [], title = 'Digital twin · DC-01', legend = DC_LEGEND, startFloor, unitWord = 'racks' }) {
  const hallFloor = L.rooms.find((r) => r.name === hall)?.floor ?? startFloor ?? L.floors[1]?.name;
  const [view, setView] = useState(hallFloor);                // a floor name, or 'all'
  const [frame, setFrame] = useState('hall');                 // 'hall' | 'floor'
  const [hover, setHover] = useState(null);
  useEffect(() => { if (hallFloor) { setView(hallFloor); setFrame('hall'); } }, [hall]); // eslint-disable-line react-hooks/exhaustive-deps

  const all = view === 'all';
  const yOf = (f) => (all ? f.index * FLOOR_GAP : 0);
  const shown = all ? L.floors : L.floors.filter((f) => f.name === view);
  const target = useMemo(() => {
    const { w, d } = L.footprint;
    const big = Math.max(w, d);
    if (all) return [w / 2, (L.floors.length - 1) * FLOOR_GAP / 2, d / 2, Math.max(95, big * 1.2)];
    const r = L.rooms.find((x) => x.name === hall && x.floor === view);
    if (frame === 'hall' && r) {
      // frame the rack pods (placed and free positions), with room for the nearest walls
      const pos = [...L.items.filter((i) => i.room === hall && i.kind === 'rack'), ...L.free.filter((i) => i.room === hall)];
      if (!pos.length) return [r.x + r.w / 2, 0, r.z + r.d / 2, Math.max(r.w, r.d) * 1.05];
      const xs = pos.map((p) => p.x); const zs = pos.map((p) => p.z);
      const [x0, x1, z0, z1] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
      return [(x0 + x1) / 2, 1, (z0 + z1) / 2, Math.max(11, Math.max(x1 - x0, z1 - z0) * 2.4)];
    }
    return [w / 2, 0, d / 2, Math.max(70, big * 0.75)];
  }, [all, view, frame, hall, L]);

  const hs = hover && (hover.kind === 'rack' ? state.racks?.[hover.id] : null);
  const fLabel = (f) => f.name.replace(/^[A-Z0-9]+-(?=L\d)/, '').replace('-', ' · ');
  const nRacks = L.items.filter((i) => i.kind === 'rack').length;
  return (
    <div className="overflow-hidden rounded-2xl border border-[#E3E8EF] bg-white" data-twin3d>
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E3E8EF] px-4 py-2.5">
        <h3 className="flex items-center gap-2 text-[13px] font-bold text-[#1A1F36]"><Box size={15} className="text-[#00338D]" aria-hidden />{title}
          <span className="text-[11px] font-normal text-[#6B7280]">built from the handover: {L.floors.length} floors, {L.rooms.length} rooms, {unitWord === 'racks' ? `${nRacks} racks, ${L.items.length - nRacks} other units` : `${L.items.length} units`}</span></h3>
        <div className="flex flex-wrap items-center gap-1 text-[11.5px]">
          <Layers size={13} className="text-[#6B7280]" aria-hidden />
          {[...L.floors.map((f) => [f.name, fLabel(f)]), ['all', 'Whole building']].map(([k, t]) => (
            <button key={k} type="button" onClick={() => { setView(k); setFrame(k === hallFloor ? 'hall' : 'floor'); }} aria-pressed={view === k}
              className={`rounded-md px-2 py-1 font-semibold ${view === k ? 'bg-[#00338D] text-white' : 'text-[#374151] hover:bg-[#F0F2F5]'}`}>{t}</button>))}
          {!all && hall && view === hallFloor && (
            <button type="button" onClick={() => setFrame((x) => (x === 'hall' ? 'floor' : 'hall'))} className="ml-1 rounded-md border border-[#D8DCE3] px-2 py-1 font-semibold text-[#00338D] hover:bg-[#F0F4FA]">
              {frame === 'hall' ? 'Show whole floor' : 'Zoom to hall'}</button>)}
        </div>
      </div>
      <div className="relative h-[520px]" style={{ background: COL.bg }}>
        <Canvas shadows camera={{ fov: 40, position: [80, 70, 90], near: 0.5, far: 1500 }} onPointerMissed={() => setHover(null)}>
          <color attach="background" args={[COL.bg]} />
          <ambientLight intensity={0.7} />
          <directionalLight position={[60, 90, 40]} intensity={1.3} castShadow />
          <hemisphereLight args={['#BFD7FF', '#0D1A33', 0.5]} />
          {shown.map((f) => (
            <Floor key={f.name} f={f} y0={yOf(f)} L={L} state={state} hall={hall} onHall={onHall} onHover={setHover} hover={hover}
              labels={!all || f.name === hallFloor} see={all} />))}
          <Rig target={target} low={all} />
        </Canvas>

        <div className="pointer-events-none absolute left-3 top-3 rounded-lg bg-[#0B1530]/85 px-3 py-2 text-[11px] text-[#CBD5E1]">
          {legend.map((grp, gi) => (
            <div key={grp.title} className={gi ? 'mt-1.5' : ''}>
              <p className="mb-1 font-bold uppercase tracking-wide text-[#94A3B8]">{grp.title}</p>
              {grp.items.map(([c, t, outline]) => <p key={t} className="flex items-center gap-1.5"><span className="h-2 w-3 rounded-sm" style={outline ? { border: `1.5px solid ${c}` } : { background: c }} />{t}</p>)}
            </div>))}
        </div>

        {state.crahDown?.size > 0 && (
          <div className="pointer-events-none absolute right-3 top-3 max-w-[300px] rounded-lg border border-[#FF4D4D]/60 bg-[#3B0D12]/90 px-3 py-2 text-[12px] text-[#FECACA]">
            <b className="text-[#FF8A8A]">{[...state.crahDown].join(', ')} stopped.</b> {state.impactedCount} racks it cools are pulsing; {state.brsAtRisk} carry Baggage reconciliation.
          </div>)}

        {hover && (
          <div className="pointer-events-none absolute bottom-3 left-3 rounded-lg bg-white/95 px-3 py-2 text-[12px] text-[#1A1F36] shadow-lg">
            <p className="font-bold">{hover.id}</p>
            <p className="text-[#4B5563]">{hover.category} · {hover.room}</p>
            {hover.kind === 'rack' && <p>{hs?.temp !== undefined ? `Inlet ${hs.temp.toFixed(1)} °C` : 'No inlet sensor bound'}{hs?.brs ? ' · carries Baggage reconciliation servers' : ''}{hs?.impacted ? ' · cooled by DC01-CRAH-001' : ''}</p>}
            {hover.kind === 'crah' && state.crahDown?.has(hover.id) && <p className="font-semibold text-[#B3261E]">Stopped</p>}
            {(hover.installed || hover.serial) && <p className="text-[#4B5563]">{hover.installed ? `Installed ${hover.installed}` : ''}{hover.serial ? ` · serial ${hover.serial}` : ' · no serial number'}</p>}
            {state.flags?.has(hover.id) && <p className="font-semibold text-[#B26B00]">{state.flags.get(hover.id)}</p>}
          </div>)}

        <p className="pointer-events-none absolute bottom-3 right-3 max-w-[420px] text-right text-[10.5px] leading-snug text-[#94A3B8]">
          Drag to orbit, scroll to zoom{onHall ? ', click a hall to select it' : ''}. Rooms are laid out from their floor and area; equipment from the room it is recorded in.
          {unplaced.length ? ` Not drawn: ${unplaced.join(', ')} (floor never issued).` : ''}
        </p>
      </div>
    </div>
  );
}

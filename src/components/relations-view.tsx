"use client";

import { forceCollide, forceLink, forceManyBody, forceSimulation, forceX, forceY, type SimulationNodeDatum } from "d3-force";
import { Link2, Maximize, Minus, Plus, Waypoints, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState, type PointerEvent } from "react";
import { noteLink, p } from "@/lib/blocks";
import { plural, titleOf } from "@/lib/format";
import { findRelations } from "@/lib/knowledge";
import { useStore } from "@/lib/store";
import type { Folder, Note, Relation } from "@/lib/types";
import { useUi } from "@/lib/ui-store";
import { EchoFigure } from "./echo";
import { NoteIcon } from "./note-row";
import { Page } from "./page";

type Filter = "all" | "linked" | "inferred";
const FILTERS: [Filter, string][] = [["all", "All"], ["linked", "Linked by you"], ["inferred", "Found for you"]];
const COLOURS = 7;

interface Point extends SimulationNodeDatum {
  id: string;
  x: number;
  y: number;
}

function rootOf(folders: Record<string, Folder>, id: string | null) {
  let folder = id ? folders[id] : undefined;
  for (let depth = 0; folder?.parentId && folders[folder.parentId] && depth < 20; depth++) folder = folders[folder.parentId];
  return folder;
}

function linkNotes(a: Note, b: Note) {
  // Appended to the end of the first note, where the person can move or reword it.
  useStore.getState().updateNote(a.id, { content: [...a.content, p("Related: ", noteLink(b.id, titleOf(b)))] });
  useUi.getState().notify(`Linked from “${titleOf(a)}”`);
}

const crumbs = [{ label: "Relations", icon: <Waypoints size={16} className="text-soft" /> }];

export function RelationsView() {
  const { notes, folders } = useStore();
  const [filter, setFilter] = useState<Filter>("all");
  const [selected, setSelected] = useState<string | null>(null);

  const live = useMemo(() => Object.values(notes).filter((note) => !note.trashedAt), [notes]);
  const relations = useMemo(
    () => findRelations(notes).filter(({ kind }) => filter === "all" || kind === filter),
    [notes, filter],
  );
  const legend = useMemo(
    () =>
      Object.values(folders)
        .filter((folder) => !folder.parentId)
        .sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id))
        .map((folder, index) => ({ folder, colour: index < COLOURS ? `var(--folder-${index + 1})` : "var(--folder-other)" })),
    [folders],
  );
  const colourOf = (note: Note) => {
    const root = rootOf(folders, note.folderId);
    return legend.find(({ folder }) => folder.id === root?.id)?.colour ?? "var(--folder-other)";
  };
  const current = selected && notes[selected] && !notes[selected].trashedAt ? notes[selected] : null;

  if (live.length === 0) {
    return (
      <Page crumbs={crumbs}>
        <div className="mx-auto max-w-md px-6 py-20">
          <EchoFigure size={112} />
          <h1 className="mt-4 text-[26px] font-bold leading-[1.23] tracking-[-0.625px]">Nothing to connect yet</h1>
          <p className="mt-2 text-soft">Write two notes that share an idea and a line will appear between them here.</p>
        </div>
      </Page>
    );
  }

  return (
    <Page
      crumbs={crumbs}
      actions={
        <div role="group" aria-label="Show" className="flex shrink-0 gap-0.5">
          {FILTERS.map(([value, text]) => (
            <button
              key={value}
              aria-pressed={filter === value}
              onClick={() => setFilter(value)}
              className={`btn btn-ghost h-7! max-sm:px-1.5! ${filter === value ? "bg-hover" : "font-normal! text-soft"}`}
            >
              {text}
            </button>
          ))}
        </div>
      }
    >
    <div className="flex min-h-full flex-col lg:h-full lg:flex-row">
      <section className="flex min-w-0 flex-1 flex-col">
        <Web
          key={live.map((note) => note.id).join() + filter}
          notes={live}
          relations={relations}
          colourOf={colourOf}
          selected={current?.id ?? null}
          onSelect={setSelected}
        />
        <ul className="flex flex-wrap gap-x-4 gap-y-1 px-5 py-3 text-xs text-soft">
          {legend.map(({ folder, colour }) => (
            <li key={folder.id} className="flex items-center gap-1.5">
              <span className="size-2.5 rounded-full" style={{ background: colour }} /> {folder.name}
            </li>
          ))}
          <li className="flex items-center gap-1.5">
            <svg width="22" height="6" aria-hidden><path d="M0 3h22" stroke="var(--primary)" strokeWidth="2" /></svg> Linked by you
          </li>
          <li className="flex items-center gap-1.5">
            <svg width="22" height="6" aria-hidden><path d="M0 3h22" stroke="var(--faint)" strokeWidth="1.5" strokeDasharray="4 3" /></svg> Found from shared words
          </li>
        </ul>
      </section>
      <aside className="border-t border-line p-5 lg:w-80 lg:shrink-0 lg:overflow-y-auto lg:border-l lg:border-t-0">
        {current ? (
          <Selected note={current} notes={notes} relations={relations} onSelect={setSelected} />
        ) : (
          <Overview notes={notes} live={live} relations={relations} onSelect={setSelected} />
        )}
      </aside>
    </div>
    </Page>
  );
}

function Selected(props: { note: Note; notes: Record<string, Note>; relations: Relation[]; onSelect: (id: string | null) => void }) {
  const { note, notes, onSelect } = props;
  const ties = props.relations.filter(({ a, b }) => a === note.id || b === note.id);
  return (
    <>
      <div className="flex items-start gap-2">
        <h2 className="flex-1 text-[20px] font-semibold leading-[1.4] tracking-[-0.125px]">{note.icon} {titleOf(note)}</h2>
        <button aria-label="Clear selection" className="btn-icon" onClick={() => onSelect(null)}>
          <X size={16} />
        </button>
      </div>
      <p className="mt-2 line-clamp-4 text-soft">{note.text}</p>
      <Link href={`/note/${note.id}`} className="btn btn-primary mt-3">Open note</Link>
      <h3 className="mt-6 font-semibold">{ties.length ? plural(ties.length, "connection") : "No connections in this view"}</h3>
      <ul className="mt-1 divide-y divide-line">
        {ties.map((tie) => {
          const other = notes[tie.a === note.id ? tie.b : tie.a];
          return (
            <li key={other.id} className="py-3">
              <button className="flex max-w-full items-center gap-2 text-left font-medium hover:underline" onClick={() => onSelect(other.id)}>
                <NoteIcon note={other} size={14} /> <span className="truncate">{titleOf(other)}</span>
              </button>
              <p className="mt-0.5 text-xs text-soft">
                {tie.kind === "linked" ? "Linked by you" : `Both mention ${tie.shared.slice(0, 3).join(", ")}`}
              </p>
              {tie.kind === "inferred" && <LinkButton a={note} b={other} />}
            </li>
          );
        })}
      </ul>
    </>
  );
}

function LinkButton({ a, b }: { a: Note; b: Note }) {
  return (
    <button className="btn btn-ghost -ml-2 mt-1 h-7! text-primary" onClick={() => linkNotes(a, b)}>
      <Link2 size={14} /> Link these notes
    </button>
  );
}

function Overview(props: { notes: Record<string, Note>; live: Note[]; relations: Relation[]; onSelect: (id: string) => void }) {
  const { notes, live, relations, onSelect } = props;
  const connected = new Set(relations.flatMap(({ a, b }) => [a, b]));
  const alone = live.filter((note) => !connected.has(note.id));
  return (
    <>
      <h2 className="text-[20px] font-semibold leading-[1.4] tracking-[-0.125px]">Strongest connections</h2>
      <p className="mt-1 text-soft">Select a note in the web to see what it touches and why.</p>
      <ul className="mt-2 divide-y divide-line">
        {relations.slice(0, 8).map(({ a, b, kind, shared }) => (
          <li key={a + b} className="py-3">
            {[a, b].map((id) => (
              <button key={id} className="flex max-w-full items-center gap-2 py-0.5 text-left font-medium hover:underline" onClick={() => onSelect(id)}>
                <NoteIcon note={notes[id]} size={14} /> <span className="truncate">{titleOf(notes[id])}</span>
              </button>
            ))}
            <p className="mt-0.5 text-xs text-soft">{kind === "linked" ? "Linked by you" : `Both mention ${shared.slice(0, 3).join(", ")}`}</p>
            {kind === "inferred" && <LinkButton a={notes[a]} b={notes[b]} />}
          </li>
        ))}
      </ul>
      {alone.length > 0 && (
        <>
          <h3 className="mt-6 font-semibold">Standing alone</h3>
          <ul className="mt-1">
            {alone.slice(0, 12).map((note) => (
              <li key={note.id}>
                <button className="flex max-w-full items-center gap-2 py-1 text-left text-soft hover:underline" onClick={() => onSelect(note.id)}>
                  <NoteIcon note={note} size={14} /> <span className="truncate">{titleOf(note)}</span>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  );
}

/** Groups of notes joined by any chain of relations, largest first. A note with no relations is its own group. */
function clustersOf<T extends { id: string }>(items: T[], relations: Relation[]): T[][] {
  const group = new Map(items.map((item) => [item.id, [item]]));
  for (const { a, b } of relations) {
    const [one, two] = [group.get(a), group.get(b)];
    if (!one || !two || one === two) continue;
    one.push(...two);
    for (const { id } of two) group.set(id, one);
  }
  return [...new Set(group.values())].sort((a, b) => b.length - a.length);
}

/** Lays out one cluster around a centre. Clusters never act on each other. */
function simulate(points: Point[], relations: Relation[], centre = { x: 0, y: 0 }) {
  const ids = new Set(points.map(({ id }) => id));
  return forceSimulation(points)
    .force("link", forceLink<Point, { source: string; target: string; strength: number }>(
      relations.filter(({ a, b }) => ids.has(a) && ids.has(b)).map(({ a, b, strength }) => ({ source: a, target: b, strength })),
    ).id(({ id }) => id).distance(({ strength }) => 170 - strength * 80).strength(({ strength }) => 0.15 + strength * 0.5))
    .force("charge", forceManyBody().strength(-520).distanceMax(600))
    .force("collide", forceCollide(52))
    .force("x", forceX(centre.x).strength(0.11))
    .force("y", forceY(centre.y).strength(0.06))
    .stop();
}

/** Room one label needs, in graph units. */
const LABEL = { width: 175, height: 40 };
/** Empty space around a cluster, well beyond the distance between notes inside one. */
const GAP = 130;

/** Labels are wide and short, so notes that sit side by side need moving apart vertically. */
function clearLabels(points: Point[]) {
  for (let pass = 0; pass < 60; pass++) {
    let clear = true;
    for (const [index, a] of points.entries()) {
      for (const b of points.slice(index + 1)) {
        const overlap = LABEL.height - Math.abs(a.y - b.y);
        if (Math.abs(a.x - b.x) > LABEL.width || overlap <= 0) continue;
        const shift = (a.y < b.y ? -1 : 1) * (overlap / 2 + 0.5);
        a.y += shift;
        b.y -= shift;
        clear = false;
      }
    }
    if (clear) break;
  }
}

function boundsOf(points: Point[]) {
  const xs = points.map(({ x }) => x);
  const ys = points.map(({ y }) => y);
  return { left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys) };
}

function settle(notes: Note[], relations: Relation[]): Point[] {
  const placed: { x: number; y: number; width: number; height: number }[] = [];
  let ring = 1;
  return clustersOf(notes, relations).flatMap((cluster) => {
    const points = cluster.map((note, index) => ({
      id: note.id,
      x: Math.cos(index * 2.4) * 30 * Math.sqrt(index + 1),
      y: Math.sin(index * 2.4) * 30 * Math.sqrt(index + 1),
    }));
    simulate(points, relations).tick(300);
    clearLabels(points);

    const box = boundsOf(points);
    const width = box.right - box.left + LABEL.width;
    const height = box.bottom - box.top + LABEL.height;
    const free = (x: number, y: number) =>
      placed.every((other) => Math.abs(x - other.x) >= (width + other.width) / 2 + GAP / 2 || Math.abs(y - other.y) >= (height + other.height) / 2 + GAP);
    // Search outwards for the free spot that keeps the whole web compact, so it fills the canvas instead of a strip.
    let spot = { x: 0, y: 0 };
    if (!free(0, 0)) {
      if (cluster.length > 1) ring = 1; // Lone notes are all one size, so each can start where the last one fitted.
      let best = Infinity;
      for (let last = Infinity; ring <= last; ring++) {
        for (let step = 0; step < 24; step++) {
          const x = Math.cos((step * Math.PI) / 12) * ring * 30;
          const y = Math.sin((step * Math.PI) / 12) * ring * 30;
          if (!free(x, y)) continue;
          if (last === Infinity) last = ring + (cluster.length > 1 ? 15 : 0);
          const all = [...placed, { x, y, width, height }];
          const across = Math.max(...all.map((one) => one.x + one.width / 2)) - Math.min(...all.map((one) => one.x - one.width / 2));
          const down = Math.max(...all.map((one) => one.y + one.height / 2)) - Math.min(...all.map((one) => one.y - one.height / 2));
          const cost = Math.max(across, down) + Math.hypot(x, y) * 0.1;
          if (cost < best) [best, spot] = [cost, { x, y }];
        }
      }
      ring--;
    }
    placed.push({ ...spot, width, height });
    const [dx, dy] = [spot.x - (box.left + box.right) / 2, spot.y - (box.top + box.bottom) / 2];
    return points.map((point) => ({ id: point.id, x: point.x + dx, y: point.y + dy }));
  });
}

interface View {
  x: number;
  y: number;
  k: number;
}

const shorten = (text: string) => (text.length > 26 ? `${text.slice(0, 25).trimEnd()}…` : text);
const clampZoom = (k: number) => Math.min(3, Math.max(0.2, k));

/** Zoom while keeping the graph point under (px, py) where it is. */
const zoomAt = (view: View, px: number, py: number, factor: number): View => {
  const k = clampZoom(view.k * factor);
  return { k, x: px - ((px - view.x) / view.k) * k, y: py - ((py - view.y) / view.k) * k };
};

function Web(props: {
  notes: Note[];
  relations: Relation[];
  colourOf: (note: Note) => string;
  selected: string | null;
  onSelect: (id: string | null) => void;
}) {
  const { notes, relations, colourOf, selected, onSelect } = props;
  const svg = useRef<SVGSVGElement>(null);
  const [points, setPoints] = useState(() => settle(notes, relations));
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [moved, setMoved] = useState<View | null>(null);
  const [hovered, setHovered] = useState<string | null>(null);
  const drag = useRef<{ id: string | null; x: number; y: number; far: boolean; view: View } | null>(null);

  const fitted = useMemo<View>(() => {
    const { left, right, top, bottom } = boundsOf(points);
    // Labels keep their size at any zoom, so their margin is in screen pixels.
    const room = (space: number, margin: number, span: number) => Math.max(space - margin, 80) / Math.max(span, 1);
    const k = clampZoom(Math.min(room(size.width, 190, right - left), room(size.height, 110, bottom - top), 1.3));
    return { k, x: size.width / 2 - ((left + right) / 2) * k, y: size.height / 2 - ((top + bottom) / 2) * k };
  }, [points, size]);
  const view = moved ?? fitted;

  useEffect(() => {
    const element = svg.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      setSize({ width, height });
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const element = svg.current;
    if (!element) return;
    // React's wheel listener is passive, which can't stop the page from scrolling.
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const box = element.getBoundingClientRect();
      const factor = Math.exp(-event.deltaY * 0.0015);
      setMoved((previous) => zoomAt(previous ?? fitted, event.clientX - box.left, event.clientY - box.top, factor));
    };
    element.addEventListener("wheel", onWheel, { passive: false });
    return () => element.removeEventListener("wheel", onWheel);
  }, [fitted]);

  const byId = new Map(points.map((point) => [point.id, point]));
  const ties = new Map<string, Set<string>>();
  for (const { a, b } of relations) {
    ties.set(a, (ties.get(a) ?? new Set()).add(b));
    ties.set(b, (ties.get(b) ?? new Set()).add(a));
  }
  const focus = hovered ?? selected;
  const near = (id: string) => !focus || id === focus || Boolean(ties.get(focus)?.has(id));

  const onPointerDown = (event: PointerEvent, id: string | null) => {
    if (event.button !== 0) return;
    event.stopPropagation();
    svg.current?.setPointerCapture(event.pointerId);
    drag.current = { id, x: event.clientX, y: event.clientY, far: false, view };
  };
  const onPointerMove = (event: PointerEvent) => {
    const start = drag.current;
    if (!start) return;
    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;
    if (!start.far && Math.hypot(dx, dy) < 4) return;
    start.far = true;
    // Hold the view still while a note moves, or the web would refit under the pointer.
    if (start.id === null) return setMoved({ ...start.view, x: start.view.x + dx, y: start.view.y + dy });
    const frame = svg.current!.getBoundingClientRect();
    const x = (event.clientX - frame.left - start.view.x) / start.view.k;
    const y = (event.clientY - frame.top - start.view.y) / start.view.k;
    setMoved(start.view);
    setPoints((previous) => {
      // Neighbours give a little, so the web feels tied together.
      const next = previous.map((point) => ({ ...point, vx: 0, vy: 0, ...(point.id === start.id ? { x, y, fx: x, fy: y } : { fx: null, fy: null }) }));
      // Only the note's own cluster moves, about where it already is, so the others keep their distance.
      const own = clustersOf(next, relations).find((cluster) => cluster.some(({ id }) => id === start.id))!;
      const box = boundsOf(own);
      simulate(own, relations, { x: (box.left + box.right) / 2, y: (box.top + box.bottom) / 2 }).alpha(0.12).tick(1);
      return next;
    });
  };
  const onPointerUp = () => {
    const start = drag.current;
    drag.current = null;
    if (start && !start.far) onSelect(start.id);
  };
  const zoomBy = (factor: number) => setMoved(zoomAt(view, size.width / 2, size.height / 2, factor));

  return (
    <div className="relative min-h-[60dvh] flex-1 lg:min-h-0">
      <svg
        ref={svg}
        role="group"
        aria-label={`Web of ${plural(notes.length, "note")} and ${plural(relations.length, "connection")}`}
        className="absolute inset-0 size-full cursor-grab touch-none select-none active:cursor-grabbing"
        onPointerDown={(event) => onPointerDown(event, null)}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={() => (drag.current = null)}
      >
        {size.width > 0 && (
          <g transform={`translate(${view.x} ${view.y}) scale(${view.k})`}>
            {relations.map(({ a, b, kind, strength }) => {
              const from = byId.get(a);
              const to = byId.get(b);
              if (!from || !to) return null;
              const lit = !focus || a === focus || b === focus;
              return (
                <line
                  key={a + b}
                  x1={from.x}
                  y1={from.y}
                  x2={to.x}
                  y2={to.y}
                  stroke={kind === "linked" ? "var(--primary)" : "var(--faint)"}
                  strokeWidth={kind === "linked" ? 2 : 1 + strength * 1.5}
                  strokeDasharray={kind === "linked" ? undefined : "5 4"}
                  className="transition-opacity duration-200"
                  opacity={lit ? (kind === "linked" || focus ? 0.9 : 0.5) : 0.1}
                  vectorEffect="non-scaling-stroke"
                />
              );
            })}
            {notes.map((note) => {
              const point = byId.get(note.id);
              if (!point) return null;
              const degree = ties.get(note.id)?.size ?? 0;
              const radius = 7 + Math.min(degree, 8) * 1.4;
              // Zoomed out, only well-connected or focused notes keep a label.
              const labelled = view.k > 0.6 || degree >= 4 || (focus !== null && near(note.id));
              return (
                <g
                  key={note.id}
                  role="button"
                  tabIndex={0}
                  aria-label={`${titleOf(note)}, ${plural(degree, "connection")}`}
                  aria-pressed={selected === note.id}
                  transform={`translate(${point.x} ${point.y})`}
                  opacity={near(note.id) ? 1 : 0.2}
                  className="group cursor-pointer outline-none transition-opacity duration-200"
                  onPointerDown={(event) => onPointerDown(event, note.id)}
                  onPointerEnter={() => setHovered(note.id)}
                  onPointerLeave={() => setHovered(null)}
                  onKeyDown={(event) => {
                    if (event.key !== "Enter" && event.key !== " ") return;
                    event.preventDefault();
                    onSelect(note.id);
                  }}
                >
                  <circle r={Math.max(22, 14 / view.k)} fill="transparent" />
                  <circle
                    r={radius + 5}
                    fill="none"
                    stroke="var(--ink)"
                    strokeWidth={2}
                    className={selected === note.id ? "" : "opacity-0 group-focus-visible:opacity-100"}
                  />
                  <circle r={radius} fill={colourOf(note)} stroke="var(--page)" strokeWidth={2} />
                  {labelled && (
                    <text
                      y={radius + 15 / view.k}
                      textAnchor="middle"
                      fontSize={12.5 / view.k}
                      fontWeight={focus === note.id ? 600 : 450}
                      fill="var(--ink)"
                      stroke="var(--page)"
                      strokeWidth={4 / view.k}
                      strokeLinejoin="round"
                      paintOrder="stroke"
                    >
                      {focus === note.id ? titleOf(note) : shorten(titleOf(note))}
                    </text>
                  )}
                </g>
              );
            })}
          </g>
        )}
      </svg>
      <div className="absolute bottom-3 right-3 flex rounded-md bg-raised p-0.5 shadow-pop">
        {([["Zoom out", Minus, () => zoomBy(0.8)], ["Zoom in", Plus, () => zoomBy(1.25)], ["Fit to screen", Maximize, () => setMoved(null)]] as const).map(([name, Icon, action]) => (
          <button key={name} aria-label={name} title={name} className="btn-icon" onClick={action}>
            <Icon size={16} />
          </button>
        ))}
      </div>
    </div>
  );
}

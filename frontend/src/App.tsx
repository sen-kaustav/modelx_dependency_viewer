import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, LoaderCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  ResizableHandle,
  ResizablePanel,
  ResizablePanelGroup,
} from '@/components/ui/resizable';
import { Slider } from '@/components/ui/slider';
import { Chart, type Anchor } from '@/Chart';
import { Combobox, type Option } from '@/Combobox';
import { Details } from '@/Details';
import { ModelPoint } from '@/ModelPoint';
import {
  ROOT,
  computeLayout,
  neighbours,
  openKey,
  shownIds,
  type Box,
  type Side,
} from '@/lib/layout';
import type { Response, WidgetModel } from '@/lib/types';

const initiallyOpen = () => new Set([openKey(ROOT, -1), openKey(ROOT, 1)]); // the focus, on both sides

export function App({ model }: { model: WidgetModel }) {
  const graph = useMemo(() => model.get('graph'), [model]);
  const nodes = graph.nodes;
  const start = useMemo(() => model.get('request'), [model]);

  const [chart, setChart] = useState(() => ({
    root: start.selected,
    expanded: initiallyOpen(),
    fitKey: 0,
  }));
  const [selected, setSelected] = useState(start.selected);
  const [history, setHistory] = useState<{ past: string[]; future: string[] }>({
    past: [],
    future: [],
  });
  const [point, setPoint] = useState(start.point);
  const [t, setT] = useState(start.t);
  const [draft, setDraft] = useState<number | null>(null); // time while the slider is dragged
  const [response, setResponse] = useState<Response>(() =>
    model.get('response'),
  );
  const [busy, setBusy] = useState(false);
  const seq = useRef(start.seq);
  const anchor = useRef<Anchor | null>(null);
  const { root, expanded, fitKey } = chart;

  const visible = useMemo(
    () => shownIds(computeLayout(nodes, root, expanded)),
    [nodes, root, expanded],
  );

  useEffect(() => {
    const receive = () => {
      const next = model.get('response');
      if (next.seq < seq.current) return; // an answer to an older question
      setResponse(next);
      setBusy(false);
      if (!next.error) setT(next.t);
    };
    model.on('change:response', receive);
    receive();
    return () => model.off('change:response', receive);
  }, [model]);

  // Ask Python for the values of whatever is on screen
  const visibleKey = visible.join('|');
  useEffect(() => {
    seq.current = Math.max(seq.current, model.get('request').seq) + 1;
    setBusy(true);
    model.set('request', { seq: seq.current, selected, point, t, visible });
    model.save_changes();
  }, [model, selected, point, t, visibleKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const show = (id: string) => {
    setChart((c) => ({
      root: id,
      expanded: initiallyOpen(),
      fitKey: c.fitKey + 1,
    }));
    setSelected(id);
  };

  /** Make `id` the central variable; this starts a new branch of the history. */
  const focusOn = (id: string) => {
    if (id !== root)
      setHistory((h) => ({ past: [...h.past, root], future: [] }));
    show(id);
  };

  const back = () => {
    const { past, future } = history;
    setHistory({ past: past.slice(0, -1), future: [root, ...future] });
    show(past[past.length - 1]);
  };

  const forward = () => {
    const { past, future } = history;
    setHistory({ past: [...past, root], future: future.slice(1) });
    show(future[0]);
  };

  /** A name clicked in the formula becomes the focus. A formula's own name keeps the chart as it is. */
  const follow = (id: string) =>
    id === root ? setSelected(id) : focusOn(id);

  /** A click on a box selects it and opens the next column on its side. */
  const selectBox = (box: Box) => {
    setSelected(box.id);
    if (box.key === ROOT || expanded.has(box.key)) return;
    anchor.current = { side: box.side, box };
    setChart({ ...chart, expanded: new Set(expanded).add(box.key) });
  };

  const toggle = (key: string, side: Side) => {
    const next = new Set(expanded);
    const k = openKey(key, side);
    if (!next.delete(k)) next.add(k);
    if (!shownIds(computeLayout(nodes, root, next)).includes(selected))
      setSelected(root);
    setChart({ ...chart, expanded: next });
  };

  const expandAll = () => {
    const next = initiallyOpen();
    for (const side of [-1, 1] as const) {
      const seen = new Set([root]);
      const queue = [root];
      while (queue.length) {
        for (const id of neighbours(nodes, queue.shift()!, side)) {
          if (seen.has(id)) continue;
          seen.add(id);
          next.add(`${side}:${id}`);
          queue.push(id);
        }
      }
    }
    setChart({ root, expanded: next, fitKey: fitKey + 1 });
  };

  const collapse = () => {
    setSelected(root);
    setChart({ root, expanded: initiallyOpen(), fitKey: fitKey + 1 });
  };

  const maxT = response.maxT ?? 0;
  const clamp = (value: number) =>
    Math.max(0, Math.min(Math.round(value) || 0, maxT));

  const formulas: Option[] = useMemo(
    () =>
      Object.values(nodes)
        .sort(
          (a, b) =>
            a.kind.localeCompare(b.kind) ||
            a.space.localeCompare(b.space) ||
            a.name.localeCompare(b.name),
        )
        .map((n) => ({
          value: n.id,
          label: n.name + (n.kind === 'cell' ? `(${n.params.join(', ')})` : ''),
          group: `${n.space} · ${n.kind === 'cell' ? 'formulas' : 'data'}`,
          hint: n.summary,
          dot: n.kind === 'data' ? 'bg-data' : n.time ? 'bg-time' : 'bg-single',
        })),
    [nodes],
  );
  const points: Option[] = useMemo(
    () => graph.points.map((p, i) => ({ value: String(i), label: String(p) })),
    [graph],
  );

  return (
    <div className="flex flex-col gap-3 rounded-xl border bg-background p-3">
      <header className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <strong className="text-sm" title={graph.mode}>
          {graph.model}
        </strong>
        <div className="flex gap-1">
          <Button
            variant="outline"
            size="icon-sm"
            disabled={!history.past.length}
            onClick={back}
            aria-label="Back"
            title="Back"
          >
            <ArrowLeft />
          </Button>
          <Button
            variant="outline"
            size="icon-sm"
            disabled={!history.future.length}
            onClick={forward}
            aria-label="Forward"
            title="Forward"
          >
            <ArrowRight />
          </Button>
        </div>
        <Combobox
          label="Formula"
          placeholder="Search variables…"
          options={formulas}
          value={root}
          onChange={focusOn}
          className="w-64 font-mono text-xs"
          width="w-[26rem]"
        />
        {points.length > 0 && (
          <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
            {graph.pointName}
            <Combobox
              label="Model point"
              placeholder="Search model points…"
              options={points}
              value={String(point)}
              onChange={(v) => setPoint(Number(v))}
              className="min-w-20 text-foreground"
              width="w-56"
            />
          </div>
        )}
        <div className="flex min-w-64 flex-1 items-center gap-2 text-xs text-muted-foreground">
          t
          <Slider
            aria-label="Time t"
            min={0}
            max={Math.max(maxT, 1)}
            step={1}
            value={[draft ?? t]}
            onValueChange={([v]) => setDraft(v)}
            onValueCommit={([v]) => {
              setDraft(null);
              setT(clamp(v));
            }}
            className="max-w-72"
          />
          <Input
            aria-label="Time t value"
            type="number"
            min={0}
            max={maxT}
            value={draft ?? t}
            onChange={(e) => setT(clamp(Number(e.target.value)))}
            className="h-8 w-20 text-foreground"
          />
          <span
            role="status"
            aria-label={busy ? 'Calculating' : 'Ready'}
            className="w-4"
          >
            {busy && <LoaderCircle className="size-4 animate-spin" />}
          </span>
        </div>
      </header>

      {!response.error && (
        <ModelPoint
          title={`${graph.pointName} ${graph.points[response.point] ?? ''}`}
          spec={response.spec}
        />
      )}

      <div className="h-[540px] overflow-hidden rounded-lg border">
        <ResizablePanelGroup orientation="horizontal">
          <ResizablePanel id="chart" defaultSize="64%" minSize="30%">
            <Chart
              graph={graph}
              root={root}
              selected={selected}
              expanded={expanded}
              fitKey={fitKey}
              anchor={anchor}
              response={response}
              onSelect={selectBox}
              onToggle={toggle}
              onFocus={focusOn}
              onExpandAll={expandAll}
              onCollapse={collapse}
            />
          </ResizablePanel>
          <ResizableHandle withHandle />
          {/* The code panel can never be narrower than a fifth of the width */}
          <ResizablePanel id="code" defaultSize="36%" minSize="20%">
            <Details graph={graph} id={selected} onFollow={follow} />
          </ResizablePanel>
        </ResizablePanelGroup>
      </div>
    </div>
  );
}

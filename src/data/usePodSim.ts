import { useCallback, useEffect, useRef, useState } from 'react';
import type { PodEntry, PodStats } from '../analysis/podGame';
import { makeWorker } from './useAnalyses';

export const POD_GAMES = 400;
export interface PodRun { key: string; done: number; stats: PodStats | null; failed?: boolean }

/** Spielt Partien am Tisch im Hintergrund. Ein eigener Worker, damit Abbrechen sofort wirkt und die Deckbewertung nicht wartet. */
export function usePodSim() {
  const [run, setRun] = useState<PodRun | null>(null);
  const worker = useRef<Worker | null>(null);
  const stop = useCallback(() => { worker.current?.terminate(); worker.current = null; }, []);
  useEffect(() => stop, [stop]);

  const start = useCallback(async (key: string, seats: () => Promise<PodEntry[]>) => {
    stop();
    const mine = (worker.current = makeWorker());
    setRun({ key, done: 0, stats: null });
    const fail = () => { if (worker.current === mine) { stop(); setRun({ key, done: 0, stats: null, failed: true }); } };
    mine.onerror = fail;
    mine.onmessage = (e: MessageEvent<{ done: number; stats?: PodStats }>) => {
      if (worker.current !== mine) return;
      setRun({ key, done: e.data.done, stats: e.data.stats ?? null });
      if (e.data.stats) stop();
    };
    try { const entries = await seats(); mine.postMessage({ seats: entries, games: POD_GAMES }); } catch { fail(); }
  }, [stop]);
  const cancel = useCallback(() => { stop(); setRun(null); }, [stop]);
  return { run, start, cancel };
}

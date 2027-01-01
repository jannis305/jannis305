export const makeWorker = () => new Worker(new URL('./sim.worker.ts', import.meta.url), { type: 'module' });

interface Job { make: (known: Set<number>) => object; done: (x: never) => void; fail: (e: Error) => void }
interface Seat { worker: Worker; job?: Job; known: Set<number> }
const seats: Seat[] = [], queue: Job[] = [];
/** Ein Kern bleibt für die Oberfläche frei. */
const size = () => Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 2) - 1));
/** So lange bleiben Worker ohne Arbeit liegen, in Millisekunden. */
const REST = 30_000;
let resting: ReturnType<typeof setTimeout> | undefined;

function seat(): Seat {
  const s: Seat = { worker: makeWorker(), known: new Set() };
  const end = (how: (j: Job) => void) => { const j = s.job; s.job = undefined; if (j) how(j); pump(); };
  s.worker.onmessage = (e: MessageEvent<{ result: unknown }>) => end((j) => j.done(e.data.result as never));
  s.worker.onerror = () => { s.worker.terminate(); seats.splice(seats.indexOf(s), 1); end((j) => j.fail(new Error('worker'))); };
  seats.push(s);
  return s;
}
function pump() {
  clearTimeout(resting);
  while (queue.length) {
    const free = seats.find((s) => !s.job) ?? (seats.length < size() ? seat() : undefined);
    if (!free) return;
    free.job = queue.shift()!;
    free.worker.postMessage(free.job.make(free.known));
  }
  if (seats.every((s) => !s.job)) resting = setTimeout(() => { for (const s of seats.splice(0)) s.worker.terminate(); }, REST);
}
/**
 * Gibt eine Rechnung an den nächsten freien Worker. Mehrere Decks rechnen so gleichzeitig, jedes für sich und mit demselben Ergebnis.
 * `urgent`: Worauf jemand wartet, kommt vor der Arbeit im Hintergrund. `known`: Welche Bots dieser Worker schon hat.
 */
export const compute = <T>(make: (known: Set<number>) => object, urgent = false) => new Promise<T>((done, fail) => {
  queue[urgent ? 'unshift' : 'push']({ make, done, fail });
  pump();
});

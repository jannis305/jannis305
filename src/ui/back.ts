import { useEffect, useLayoutEffect, useRef } from 'react';

/** Offene Ebenen von unten nach oben: Reiter, Deck, Editor, laufende Partie. „Zurück“ am Handy schließt die oberste. */
const layers: { close: () => void }[] = [];
let going = false, planned = false;
const depth = () => (history.state as { depth?: number } | null)?.depth ?? 0;

/** Gleicht den Verlauf des Browsers an: je offener Ebene ein Eintrag. */
function sync() {
  planned = false;
  if (going) return;
  const have = depth();
  for (let i = have; i < layers.length; i++) history.pushState({ depth: i + 1 }, '');
  if (layers.length < have) { going = true; history.go(layers.length - have); setTimeout(() => { going = false; }, 500); }
}
const plan = () => { if (!planned) { planned = true; queueMicrotask(sync); } };

function onPop() {
  // Selbst ausgelöst, weil eine Ebene in der App geschlossen wurde: nur nachziehen, was inzwischen dazukam.
  if (going) going = false;
  else for (const { close } of layers.slice(depth()).reverse()) close();
  // Bleibt eine Ebene offen, z. B. der Editor mit Änderungen, bekommt sie ihren Eintrag zurück.
  setTimeout(plan, 60);
}

/** Meldet eine Ebene an, solange `open` gilt. `close` schließt sie. */
export function useLayer(open: boolean, close: () => void) {
  const now = useRef(close);
  now.current = close;
  useEffect(() => {
    if (!open) return;
    const layer = { close: () => now.current() };
    layers.push(layer);
    plan();
    return () => { layers.splice(layers.indexOf(layer), 1); plan(); };
  }, [open]);
}

/** Beginnt jede neue Seite oben und kehrt beim Schließen an die alte Stelle zurück. `level`: So viele Ebenen sind offen. */
export function useScroll(page: string, level: number) {
  const at = useRef({ page, level }), spots = useRef(new Map<string, number>());
  useEffect(() => {
    history.scrollRestoration = 'manual';
    plan();
    const note = () => { spots.current.set(at.current.page, window.scrollY); };
    window.addEventListener('scroll', note, { passive: true });
    window.addEventListener('popstate', onPop);
    return () => { window.removeEventListener('scroll', note); window.removeEventListener('popstate', onPop); };
  }, []);
  useLayoutEffect(() => {
    if (at.current.page === page) return;
    const back = level < at.current.level;
    at.current = { page, level };
    window.scrollTo(0, back ? spots.current.get(page) ?? 0 : 0);
  }, [page, level]);
}

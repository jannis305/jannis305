import { useEffect, useRef, useState } from 'react';
import type { CardIndex } from '../import/resolve';
import { shareDecks, type Outgoing } from '../settings/share';

/** So viele Zeichen liest eine Handykamera noch sicher vom Bildschirm ab. */
const FITS = 1150;
interface Code { path: string; size: number; names: string[] }

/** Zeichnet die Decks als Codes. Passen nicht alle in einen, werden es mehrere. */
async function codesFor(decks: Outgoing[], index: CardIndex): Promise<Code[]> {
  const { encode } = await import('uqr');
  const link = async (part: Outgoing[]) => location.origin + location.pathname + await shareDecks(part, index);
  const parts: { decks: Outgoing[]; url: string }[] = [];
  for (const d of decks) {
    const last = parts.at(-1), joined = last && await link([...last.decks, d]);
    if (last && joined!.length <= FITS) { last.decks.push(d); last.url = joined!; } else parts.push({ decks: [d], url: await link([d]) });
  }
  return parts.map(({ decks: part, url }) => {
    const { data, size } = encode(url, { ecc: 'L', border: 4 });
    // Nebeneinanderliegende dunkle Felder werden ein Balken, sonst blitzen Fugen durch.
    const path = data.flatMap((row, y) => row.flatMap((dark, x) => {
      if (!dark || row[x - 1]) return [];
      let end = x; while (row[end]) end++;
      return [`M${x} ${y}h${end - x}v1h${x - end}z`];
    })).join('');
    return { path, size, names: part.map((d) => d.name) };
  });
}

function QrView({ decks, index, onClose }: { decks: Outgoing[]; index: CardIndex; onClose: () => void }) {
  const box = useRef<HTMLDialogElement>(null);
  const [codes, setCodes] = useState<Code[] | 'failed'>();
  const [at, setAt] = useState(0);
  const first = useRef(decks);
  useEffect(() => { box.current?.showModal(); }, []);
  useEffect(() => { codesFor(first.current, index).then(setCodes, () => setCodes('failed')); }, [index]);
  const code = Array.isArray(codes) ? codes[at] : undefined, many = Array.isArray(codes) && codes.length > 1;
  return (
    <dialog ref={box} className="ask qr" aria-label="QR code" onClose={onClose}>
      <h2>{code ? code.names.join(', ') : 'QR code'}</h2>
      {code ? (
        <svg viewBox={`0 0 ${code.size} ${code.size}`} role="img" aria-label={`QR code for ${code.names.join(', ')}`} shapeRendering="crispEdges">
          <rect width={code.size} height={code.size} fill="#fff" /><path d={code.path} fill="#000" />
        </svg>
      ) : <p>{codes === 'failed' ? "Couldn't create the code. Share the link instead." : 'Drawing…'}</p>}
      <p className="quiet" role="status">{many ? `Code ${at + 1} of ${codes.length}. Scan them one after another.` : 'Scan it with the camera of the other phone.'}</p>
      <div className="row">
        {many && <button onClick={() => setAt((at + 1) % codes.length)}>{at + 1 < codes.length ? 'Next code' : 'First code'}</button>}
        <button autoFocus onClick={() => box.current?.close()}>Close</button>
      </div>
    </dialog>
  );
}

export function QrButton({ decks, index }: { decks: () => Outgoing[]; index: CardIndex }) {
  const [open, setOpen] = useState<Outgoing[] | null>(null);
  return (
    <>
      <button type="button" onClick={() => setOpen(decks())}>QR code</button>
      {open && <QrView decks={open} index={index} onClose={() => setOpen(null)} />}
    </>
  );
}

import type { Arrival } from '../data/store';
import type { Shared } from '../settings/share';
import { CopyButton } from './parts';

/** Safari auf dem iPhone. Die App auf dem Home-Bildschirm hat dort einen eigenen Speicher, und Links öffnen immer Safari. */
const inSafari = (navigator as { standalone?: boolean }).standalone === false;

const names = (list: Arrival[]) => list.map((a) => a.deck.name).join(', ');

/** Fragt nach, bevor etwas aus einem geteilten Link in der App landet. */
export function Incoming({ shared, link, arrivals, onAccept, onDiscard }: { shared: Shared; link: string; arrivals: Arrival[]; onAccept: () => void; onDiscard: () => void }) {
  const of = (kind: Arrival['kind']) => arrivals.filter((a) => a.kind === kind);
  const fresh = of('new'), changed = of('changed'), same = of('same'), owners = [...new Set(arrivals.map((a) => a.deck.player))];
  const by = owners.length === 1 && owners[0] ? ` by ${owners[0]}` : '';
  const one = arrivals.length === 1 ? arrivals[0].deck.name : '';
  const useful = shared.kind === 'profile' || fresh.length + changed.length > 0;
  const hint = inSafari && shared.kind === 'decks';
  return (
    <div className="banner" role="alert">
      {shared.kind === 'profile' ? <p>Use shared preset “{shared.profile.name}”? It replaces your current weights.</p>
        : !useful ? <p>{one ? `You already have “${one}”${by} with the same cards.` : `You already have all ${arrivals.length} decks${by} with the same cards.`}</p>
          : one ? <p>{fresh.length ? `Add shared deck “${one}”${by} to your decks?` : `Update “${one}”${by} with the shared list? You can restore your current list on the deck page.`}</p>
            : (
              <>
                <p>{same.length ? `Add ${fresh.length + changed.length} of ${arrivals.length}` : `Add ${arrivals.length}`} shared decks{by} to your decks?</p>
                <ul>
                  {fresh.length > 0 && <li><b>New:</b> {names(fresh)}</li>}
                  {changed.length > 0 && <li><b>Updated list:</b> {names(changed)}</li>}
                  {same.length > 0 && <li><b>Already here:</b> {names(same)}</li>}
                </ul>
              </>
            )}
      {hint && <p>Is the app on your Home Screen? It keeps its own decks. Copy this link, then paste it there under “Add deck”.</p>}
      <div className="row">
        {useful && <button className="primary" onClick={onAccept}>{shared.kind === 'profile' ? 'Use' : fresh.length ? 'Add' : 'Update'}</button>}
        {hint && <CopyButton label="Copy link" text={link} />}
        <button onClick={onDiscard}>{useful ? 'Discard' : 'Close'}</button>
      </div>
    </div>
  );
}

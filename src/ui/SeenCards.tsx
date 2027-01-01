import { record, type Game } from '../analysis/gameLog';
import type { DeckView } from '../data/useAnalyses';

/** Nach einer eingetragenen Partie: Was hat man von einem geschätzten Deck gesehen? */
export function SeenCards({ views, games, onRefine, onSkip }: { views: DeckView[]; games: Game[]; onRefine: (id: string) => void; /** Nichts Neues gesehen. */ onSkip: (id: string, games: number) => void }) {
  const list = views.flatMap((v) => { const n = record(games, v.saved.id).games; return v.saved.guess && n > (v.saved.guess.games ?? 0) ? [{ v, n }] : []; });
  return list.map(({ v, n }) => (
    <div key={v.saved.id} className="banner seencards">
      <p><strong>{v.saved.name}</strong> is estimated. Did you see new cards in it?</p>
      <div className="row"><button onClick={() => onRefine(v.saved.id)}>Add cards</button><button onClick={() => onSkip(v.saved.id, n)}>Nothing new</button></div>
    </div>
  ));
}

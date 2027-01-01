import { useEffect, useState } from 'react';
import { top16Url } from '../analysis/cedh';
import { compareField, EMPTY, leaderOf, type TournamentFile } from '../data/tournaments';
import type { DeckView } from '../data/useAnalyses';
import type { Resolved } from '../import/resolve';
import { CardNames } from './parts';

let loading: Promise<TournamentFile> | undefined;
const load = () => (loading ??= fetch('./tournaments.json').then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.json() as Promise<TournamentFile>; })
  .catch(() => { loading = undefined; return EMPTY; }));

/** Turnierzahlen, erst geladen, wenn jemand den Bereich öffnet. */
function useTournaments(on: boolean): TournamentFile | null {
  const [file, setFile] = useState<TournamentFile | null>(null);
  useEffect(() => { if (!on) return; let live = true; void load().then((x) => { if (live) setFile(x); }); return () => { live = false; }; }, [on]);
  return file;
}

const percent = (x: number, digits = 0) => `${(x * 100).toFixed(digits)}%`;
const day = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
const Link = ({ href, children }: { href: string; children: string }) => <a href={href} target="_blank" rel="noreferrer">{children}</a>;

const Credit = ({ file, commanders = [] }: { file: TournamentFile | null; commanders?: { name: string }[] }) => (
  <>
    <p><Link href={top16Url(commanders)}>{commanders.length ? 'Results and lists on EDH Top 16' : 'More on EDH Top 16'}</Link></p>
    <p className="quiet">{file?.date && <>{file.events} tournaments with {file.min} or more players in the {file.days} days before {day(file.date)}. Data provided by <Link href="https://topdeck.gg">TopDeck.gg</Link>. </>}EDH Top 16{file?.date ? ' and TopDeck.gg are' : ' is'} not connected to this app.</p>
  </>
);

/** Was sagen Turniere zu diesem Commander, und worin weicht die Liste ab? */
export function TournamentNotes({ resolved, open }: { resolved: Resolved; open: boolean }) {
  const file = useTournaments(open);
  const x = file?.date ? compareField(file, resolved.commanders, resolved.cards) : null;
  return (
    <>
      <h3>In tournaments</h3>
      {file?.date && !x && <p>Too few tournament decks with this commander to say anything.</p>}
      {x && (
        <>
          <dl className="counts">
            {[['Decks played', x.n.toLocaleString('en-US')], ['Share of the field', percent(x.share, 1)], ['Made the top cut', percent(x.cutRate)], ['Games won', percent(x.winRate)]].map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
          </dl>
          <p className="quiet">{percent(x.average)} of all decks make the top cut. Win rates are low in four-player games, where draws are common.</p>
          {x.missing.length > 0 && <><p><strong>Most of these lists play, but you don't:</strong></p><p><CardNames names={x.missing.map(([name]) => name)} /></p></>}
          {x.unusual.length > 0 && <details><summary>{x.unusual.length === 1 ? '1 of your cards is' : `${x.unusual.length} of your cards are`} rare there</summary><p><CardNames names={x.unusual} /></p></details>}
        </>
      )}
      <Credit file={file} commanders={resolved.commanders} />
    </>
  );
}

/** Die meistgespielten Commander auf cEDH-Turnieren. Ohne Daten bleibt der Bereich weg. */
export function CedhMeta({ views }: { views: DeckView[] }) {
  const file = useTournaments(true);
  if (!file?.date) return null;
  const own = new Set(views.map((v) => leaderOf(v.resolved.commanders)));
  return (
    <section className="cedh">
      <details>
        <summary><h2>cEDH tournaments</h2></summary>
        <div className="scroll"><table>
          <thead><tr><th scope="col">Commander</th><th scope="col">Share</th><th scope="col">Top cut</th></tr></thead>
          <tbody>{Object.entries(file.commanders).slice(0, 25).map(([name, f]) => (
            <tr key={name}><th scope="row">{name}{own.has(name) && <small>In your decks</small>}</th><td>{percent(f.n / file.decks, 1)}</td><td>{percent(f.cut / f.n)}</td></tr>
          ))}</tbody>
        </table></div>
        <Credit file={file} />
      </details>
    </section>
  );
}

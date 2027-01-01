export interface ParsedLine { name: string; qty: number; commander: boolean; group: number;
  /** Zeile im Text, ab 0. */
  line: number }

const IGNORED = /^(sideboard|maybeboard|considering|tokens?|acquireboard|wishlist|stickers|attractions|planes|schemes|companion)$/;
const COMMANDER = /^(commanders?|command zone|kommandeure?)$/;
const NEUTRAL = /^(deck|main|mainboard|main deck|decklist|creatures?|instants?|sorcer(y|ies)|artifacts?|enchantments?|planeswalkers?|lands?|battles?|spells?|about|name .*)$/;

type Section = 'main' | 'commander' | 'ignore';

function headerOf(line: string): Section | null {
  const h = line
    .replace(/^(\/\/|#+)\s*/, '')
    .replace(/\s*[([]\d+[)\]]\s*$/, '')
    .replace(/:\s*(\d+)?\s*$/, '')
    .trim()
    .toLowerCase();
  if (IGNORED.test(h)) return 'ignore';
  if (COMMANDER.test(h)) return 'commander';
  if (NEUTRAL.test(h)) return 'main';
  return null;
}

/** Die Deckseite, deren Link in einem geteilten Text steckt. Laden kann die App sie nicht, aber öffnen. */
export function deckLink(text: string): { url: string; site: string } | null {
  const m = /https:\/\/(?:www\.)?(moxfield\.com|archidekt\.com|edhrec\.com|manabox\.app|tappedout\.net|deckstats\.net|mtggoldfish\.com|aetherhub\.com)\/[^\s"<>]*/i.exec(text);
  return m && { url: m[0], site: m[1].toLowerCase() };
}

/**
 * Liest Moxfield-, Arena-, MTGO- und Archidekt-Exporte sowie reine Namenslisten.
 * Sideboard, Maybeboard und Tokens werden übersprungen.
 */
export function parseDecklist(text: string): ParsedLine[] {
  const out: ParsedLine[] = [];
  let section: Section = 'main';
  let group = 0;
  let blank = false;

  for (const [at, raw] of text.replace(/\r/g, '').split('\n').entries()) {
    let line = raw.replace(/\u00a0/g, ' ').trim();
    if (!line) { blank = true; continue; }

    const header = headerOf(line);
    if (header) { section = header; group++; blank = false; continue; }
    if (/^(\/\/|#|https?:\/\/)/i.test(line)) continue;
    if (blank) {
      group++;
      blank = false;
      // Eine Leerzeile beendet den Commander-Block, aber kein Sideboard.
      if (section === 'commander' && out.some((l) => l.commander)) section = 'main';
    }
    if (/^sb:/i.test(line)) continue;

    let commander = section === 'commander';
    let ignore = section === 'ignore';
    if (/\*CMDR\*/i.test(line)) commander = true;

    // Archidekt: [Ramp], [Commander{top}], [Maybeboard{noDeck}], ^Label,#farbe^
    line = line.replace(/\^[^^]*\^/g, '');
    line = line.replace(/\[([^\]]*)\]/g, (_, tag: string) => {
      if (/^commander/i.test(tag)) commander = true;
      if (/maybeboard|sideboard|nodeck/i.test(tag)) ignore = true;
      return ' ';
    });
    if (ignore) continue;

    line = line
      .replace(/\s\*[A-Z]+\*/gi, '')
      .replace(/\s#!?.*$/, '')
      .replace(/\s\([A-Za-z0-9_]{2,7}\)(\s+\S+)?\s*$/, '')
      .trim();

    let qty = 1;
    // Höchstens drei Ziffern, damit Kartennamen mit Jahreszahl heil bleiben.
    const m = /^(\d{1,3})\s*x?\s+(.+)$/i.exec(line) ?? /^(\d{1,3})x(\S.+)$/i.exec(line);
    if (m) { qty = Number(m[1]); line = m[2].trim(); }
    if (!line || qty === 0) continue;

    out.push({ name: line, qty, commander, group, line: at });
  }
  return out;
}

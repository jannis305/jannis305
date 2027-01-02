import { useEffect, useState } from 'react';

const OLD = '/jannis305/', NEW = '/mtg-app/';

/** Nach dem Umbenennen des Repos liegt die App unter einer neuen Adresse. Wer die alte noch offen hat, bekommt dort keine Updates mehr und erfährt es hier. */
export function Moved() {
  const [moved, setMoved] = useState(false);
  useEffect(() => {
    if (location.pathname.startsWith(OLD)) fetch(NEW, { method: 'HEAD', cache: 'no-store' }).then((r) => setMoved(r.ok), () => {});
  }, []);
  return moved && (
    <div className="banner" role="status">
      <p><strong>Pod Check has a new address.</strong> This old one gets no more updates. Open the new one and add it to your home screen from there.</p>
      <p>Your decks come along in the same browser. On an iPhone, save a backup in Settings first.</p>
      <p><a href={NEW + location.hash}>Open the new address</a></p>
    </div>
  );
}

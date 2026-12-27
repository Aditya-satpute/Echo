import { hashText } from "./hash";
import { isQuoted } from "./quoted";
import type { Group, Note, Relation, Study, Tie } from "./types";

type Notes = Record<string, Note>;

/** What Echo reads of a note. Lines the app adds when notes are linked or combined say nothing about their meaning. */
export const readable = ({ text }: Pick<Note, "text">) =>
  text.split("\n").filter((line) => !/^(Related|Made from): /.test(line)).join("\n").trim();

/** A note Echo wrote from others repeats them, so it proves nothing new. Its links show where it came from. */
export const isCombined = ({ text }: Pick<Note, "text">) => /^Made from: /m.test(text);

export const versionOf = (note: Pick<Note, "title" | "text">) => hashText(`${note.title}\n${readable(note)}`);

const isLive = (note: Note | undefined): note is Note => Boolean(note && !note.trashedAt);

/** A connection holds while both notes exist and still say what it was based on. */
const holds = (notes: Notes, { a, b, quotes }: Tie) =>
  isLive(notes[a]) && isLive(notes[b]) && isQuoted(quotes[0], notes[a].text) && isQuoted(quotes[1], notes[b].text);

interface Web {
  relations: Relation[];
  groups: Group[];
}

let cached: { notes: Notes; study: Study; web: Web } | null = null;

/** The connections and groups that hold right now: the person's own links, and what Echo found. Strongest first. */
export function webOf(notes: Notes, study: Study): Web {
  if (cached?.notes === notes && cached.study === study) return cached.web;
  const groups = study.groups
    .map((group) => ({ ...group, ties: group.ties.filter((tie) => holds(notes, tie)) }))
    .filter(({ ties }) => ties.length)
    .sort((x, y) => membersOf(y).length - membersOf(x).length);

  const relations = new Map<string, Relation>();
  const keyOf = (a: string, b: string) => [a, b].sort().join(" ");
  for (const { ties } of groups) for (const tie of ties) relations.set(keyOf(tie.a, tie.b), { ...tie, kind: "found" });
  for (const note of Object.values(notes)) {
    if (note.trashedAt) continue;
    for (const other of note.links) {
      if (other === note.id || !isLive(notes[other])) continue;
      const key = keyOf(note.id, other);
      const found = relations.get(key);
      relations.set(key, found ? { ...found, kind: "linked" } : { a: note.id, b: other, strength: 0.6, kind: "linked", combined: isCombined(note) });
    }
  }
  const web = { groups, relations: [...relations.values()].sort((x, y) => y.strength - x.strength) };
  cached = { notes, study, web };
  return web;
}

/**
 * Adds newly found groups to those already known. What is known stays: a note keeps its group, and a new connection
 * never joins two groups. A new group that touches a known one becomes part of it.
 */
export function addGroups(known: Group[], found: Group[]): Group[] {
  const groups = known.map((group) => ({ ...group, ties: [...group.ties] }));
  const taken = (title: string) => groups.some((group) => group.title.toLowerCase() === title.toLowerCase());
  for (const group of found) {
    const homes = new Map(groups.flatMap((home) => membersOf(home).map((id) => [id, home] as const)));
    const hosts = [...new Set(membersOf(group).flatMap((id) => homes.get(id) ?? []))];
    if (!hosts.length) {
      // The same title without a shared note would claim more than was shown.
      if (!taken(group.title)) groups.push(group);
      continue;
    }
    const [host] = hosts;
    const inside = new Set(membersOf(host));
    // Outwards from the host, so nothing is added that isn't joined to it.
    for (let grew = true; grew; ) {
      grew = false;
      for (const tie of group.ties) {
        const ends = [tie.a, tie.b];
        const elsewhere = ends.some((id) => homes.has(id) && homes.get(id) !== host);
        const known = host.ties.some(({ a, b }) => ends.includes(a) && ends.includes(b));
        if (elsewhere || known || !ends.some((id) => inside.has(id))) continue;
        host.ties.push(tie);
        ends.forEach((id) => inside.add(id));
        grew = true;
      }
    }
  }
  return groups;
}

export const membersOf = ({ ties }: Pick<Group, "ties">) => [...new Set(ties.flatMap(({ a, b }) => [a, b]))];

/** Why two notes are connected, in one line. */
export const reasonOf = ({ why, combined }: Relation) => why ?? (combined ? "Combined into one note" : "Linked by you");

export function relatedTo(notes: Notes, study: Study, noteId: string) {
  return webOf(notes, study)
    .relations.filter(({ a, b }) => a === noteId || b === noteId)
    .map((relation) => ({ relation, note: notes[relation.a === noteId ? relation.b : relation.a] }));
}

export interface Cluster {
  ids: string[];
  group?: Group;
}

/**
 * Notes that belong together on the canvas, largest first. A group stays whole and apart from other groups, even if the
 * person linked across them. Notes in no group join whatever they are linked to, or stand alone.
 */
export function clustersOf(ids: string[], relations: Relation[], groups: Group[]): Cluster[] {
  const present = new Set(ids);
  const at = new Map<string, Cluster>();
  for (const group of groups) {
    const cluster: Cluster = { ids: membersOf(group).filter((id) => present.has(id) && !at.has(id)), group };
    cluster.ids.forEach((id) => at.set(id, cluster));
  }
  for (const id of ids) if (!at.has(id)) at.set(id, { ids: [id] });
  for (const { a, b } of relations) {
    const [one, two] = [at.get(a), at.get(b)];
    if (!one || !two || one === two || (one.group && two.group)) continue;
    const [into, from] = two.group ? [two, one] : [one, two];
    into.ids.push(...from.ids);
    from.ids.forEach((id) => at.set(id, into));
  }
  return [...new Set(at.values())].filter((cluster) => cluster.ids.length).sort((x, y) => y.ids.length - x.ids.length);
}

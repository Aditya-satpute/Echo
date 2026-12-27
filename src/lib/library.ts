import type { Folder, Note } from "./types";

type Entry = Pick<Note, "title" | "folderId" | "tags" | "favorite"> & { updatedAt: number | Date };

const PER_FOLDER = 6;
/** When a question names a folder or tag, it is probably about what is inside. */
const WHEN_NAMED = 60;

/**
 * What the app holds, in words: folders, tags and titles, with exact counts. Search finds what notes say, but
 * "which folders do I have?" is about the app itself. Runs on the server and in the browser.
 */
export function describeLibrary(notes: Entry[], folders: Pick<Folder, "id" | "name" | "parentId">[], question = "") {
  const asked = question.toLowerCase();
  const named = (name: string) => name.trim().length > 1 && asked.includes(name.trim().toLowerCase());
  const recent = [...notes].sort((a, b) => Number(b.updatedAt) - Number(a.updatedAt));
  const byId = new Map(folders.map((folder) => [folder.id, folder]));
  const pathOf = (id: string) => {
    const path: string[] = [];
    for (let folder = byId.get(id); folder && path.length < 20; folder = byId.get(folder.parentId ?? "")) path.unshift(folder.name);
    return path.join(" / ");
  };
  const count = (total: number) => (total === 1 ? "1 note" : `${total} notes`);
  const list = (inside: Entry[], most: number) => {
    const titles = inside.slice(0, most).map(({ title }) => `“${title || "Untitled"}”`).join(", ");
    return titles && `: ${titles}${inside.length > most ? ` and ${inside.length - most} more` : ""}`;
  };
  const group = (name: string, inside: Entry[], said = name) => `- ${name}, ${count(inside.length)}${list(inside, named(said) ? WHEN_NAMED : PER_FOLDER)}`;

  const tags = new Map<string, Entry[]>();
  for (const note of recent) for (const tag of note.tags) tags.set(tag, [...(tags.get(tag) ?? []), note]);
  const loose = recent.filter(({ folderId }) => !folderId || !byId.has(folderId));
  const favorites = recent.filter(({ favorite }) => favorite);
  return [
    `Total: ${count(notes.length)}, ${folders.length} ${folders.length === 1 ? "folder" : "folders"}, ${tags.size} ${tags.size === 1 ? "tag" : "tags"}.`,
    folders.length ? "Folders:" : "Folders: none yet.",
    ...folders
      .map((folder) => ({ folder, path: pathOf(folder.id) }))
      .sort((a, b) => a.path.localeCompare(b.path))
      .map(({ folder, path }) => group(path, recent.filter(({ folderId }) => folderId === folder.id), folder.name)),
    loose.length ? group("Not in a folder", loose) : "",
    tags.size ? `Tags: ${[...tags].sort((a, b) => b[1].length - a[1].length).slice(0, 60).map(([tag, inside]) => `${tag} (${inside.length})`).join(", ")}` : "Tags: none yet.",
    ...[...tags].filter(([tag]) => named(tag)).map(([tag, inside]) => group(`Tagged ${tag}`, inside, tag)),
    favorites.length ? group("Favourites", favorites) : "",
    recent.length ? `Last edited${list(recent, 8)}` : "",
  ].filter(Boolean).join("\n");
}

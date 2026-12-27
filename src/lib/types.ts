/** A BlockNote block as stored. The editor owns the exact shape. */
export interface StoredBlock {
  id?: string;
  type?: string;
  props?: Record<string, unknown>;
  content?: unknown;
  children?: StoredBlock[];
}

export interface Folder {
  id: string;
  name: string;
  parentId: string | null;
  createdAt: number;
  sample?: boolean;
}

export interface Note {
  id: string;
  title: string;
  icon: string;
  folderId: string | null;
  category: string | null;
  tags: string[];
  content: StoredBlock[];
  /** Plain text of the content, kept in sync on save. Search and relations read this. */
  text: string;
  /** Ids of notes mentioned with @ inside the content. */
  links: string[];
  favorite: boolean;
  createdAt: number;
  updatedAt: number;
  trashedAt: number | null;
  sample?: boolean;
}

export interface Quote {
  /** Empty when the words come from another discussion. */
  noteId: string;
  excerpt: string;
  /** The title when it was quoted. */
  title?: string;
  /** The discussion it was said in. */
  threadId?: string;
}

export interface Message {
  id: string;
  from: "echo" | "you";
  /** In Echo's answers, [1] refers to the first quote, [2] to the second. */
  text: string;
  quotes?: Quote[];
  /** A closing question from Echo, set apart from the answer. */
  question?: string;
  /** Some of the answer is general knowledge rather than the person's own. */
  outside?: boolean;
  at: number;
}

export interface Thread {
  id: string;
  title: string;
  messages: Message[];
  createdAt: number;
  updatedAt: number;
}

export interface Relation {
  a: string;
  b: string;
  /** 0 to 1. */
  strength: number;
  kind: "linked" | "found";
  /** One of the two was written from the other by Echo. */
  combined?: boolean;
  /** What the two notes show together. Missing when only the person linked them. */
  why?: string;
  /** What each note says, first `a`, then `b`. */
  quotes?: [string, string];
}

/** A connection Echo found, with its proof. */
export type Tie = Required<Omit<Relation, "kind" | "combined">>;

/** Connected notes that share one subject. A note is in one group at most. */
export interface Group {
  id: string;
  title: string;
  /** What they have in common, in a few words. */
  similarity: string;
  ties: Tie[];
}

/** What Echo made of the notes the last time it read them. Can be rebuilt at any time, so it is not synced. */
export interface Study {
  groups: Group[];
  /** Note id to a hash of what was read. */
  read: Record<string, string>;
}

/** What POST /api/combine returns. */
export interface Combined {
  title: string;
  blocks: { kind: "heading" | "paragraph" | "bullet" | "todo" | "quote"; text: string }[];
}

export interface SearchHit {
  note: Note;
  score: number;
  excerpt: string;
}

/** What POST /api/search returns. */
export interface SearchResponse {
  query: string;
  results: {
    noteId: string;
    title: string;
    snippet: string;
    score: number;
    /** Which searches found it. Only "semantic" means it is close in meaning but shares no words. */
    sources: ("keyword" | "semantic")[];
  }[];
  /** Searches that failed this time. The results come from the other one. */
  unavailable: ("keyword" | "semantic")[];
  /** Notes still waiting to be searchable by meaning. */
  pending: number;
}

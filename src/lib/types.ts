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
  kind: "linked" | "inferred";
  /** Words both notes lean on, strongest first. */
  shared: string[];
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

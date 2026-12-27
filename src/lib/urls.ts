/** Accepts only web addresses, so a stored link can never run script. */
export function parseUrl(value: string): URL | null {
  const text = value.trim();
  if (!text) return null;
  try {
    const url = new URL(/^[a-z][a-z\d+.-]*:/i.test(text) ? text : `https://${text}`);
    const web = url.protocol === "https:" || url.protocol === "http:";
    return web && url.hostname.includes(".") ? url : null;
  } catch {
    return null;
  }
}

export const hostOf = (url: URL) => url.hostname.replace(/^www\./, "");

interface Frame {
  src: string;
  provider: string;
  height?: number;
}

export function toEmbedUrl(value: string): Frame | null {
  const url = parseUrl(value);
  if (!url) return null;
  const host = hostOf(url).replace(/^m\./, "");
  const parts = url.pathname.split("/").filter(Boolean);
  const id = (text: string | null | undefined) => (text && /^[\w-]+$/.test(text) ? text : null);

  if (host === "youtube.com" || host === "youtu.be") {
    const video =
      host === "youtu.be"
        ? id(parts[0])
        : id(url.searchParams.get("v")) ?? (["shorts", "embed", "live"].includes(parts[0]) ? id(parts[1]) : null);
    return video ? { src: `https://www.youtube-nocookie.com/embed/${video}`, provider: "YouTube" } : null;
  }
  if (host === "vimeo.com") {
    const video = id(parts[0]);
    return video && /^\d+$/.test(video) ? { src: `https://player.vimeo.com/video/${video}`, provider: "Vimeo" } : null;
  }
  if (host === "loom.com" && parts[0] === "share" && id(parts[1])) {
    return { src: `https://www.loom.com/embed/${parts[1]}`, provider: "Loom" };
  }
  if (host === "open.spotify.com" && id(parts[0]) && id(parts[1])) {
    return { src: `https://open.spotify.com/embed/${parts[0]}/${parts[1]}`, provider: "Spotify", height: 232 };
  }
  if (host === "codepen.io" && parts[1] === "pen" && id(parts[0]) && id(parts[2])) {
    return { src: `https://codepen.io/${parts[0]}/embed/${parts[2]}?default-tab=result`, provider: "CodePen" };
  }
  if (host === "figma.com") {
    return { src: `https://www.figma.com/embed?embed_host=share&url=${encodeURIComponent(url.href)}`, provider: "Figma" };
  }
  return null;
}

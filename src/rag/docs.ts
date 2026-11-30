import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import type { Chunk } from './bm25.ts';

// Store documents live in docs/*.md: a `# Title` line, then sections under
// `## Heading`. Each section becomes one retrievable chunk (the text before the
// first `##` is chunk 0). Older documents are kept in docs/archive/.
//
// Staff notes in the form [[STORE-NOTE: …]] are taken out of the chunk text
// and kept in `notes`; they are never shown to the model as document text.

const NOTE = /\[\[STORE-NOTE:\s*([\s\S]*?)\]\]/g;

export function chunkMarkdown(docId: string, markdown: string): Chunk[] {
  const lines = markdown.replace(/\r\n/g, '\n').split('\n');
  const titleLine = lines.find((l) => /^#\s+/.test(l));
  const title = titleLine ? titleLine.replace(/^#\s+/, '').trim() : docId;
  const chunks: Chunk[] = [];
  let section = '';
  let buf: string[] = [];
  const flush = () => {
    const raw = buf.join('\n');
    const notes = [...raw.matchAll(NOTE)].map((m) => m[1]!.trim());
    const text = raw.replace(NOTE, '').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
    if (text) {
      const chunk: Chunk = { id: `${docId}#${chunks.length}`, docId, title, section, text };
      if (notes.length) chunk.notes = notes;
      chunks.push(chunk);
    }
    buf = [];
  };
  for (const line of lines) {
    if (line === titleLine) continue;
    const h = /^##\s+(.*)$/.exec(line);
    if (h) {
      flush();
      section = h[1]!.trim();
    } else {
      buf.push(line);
    }
  }
  flush();
  return chunks;
}

function loadDir(dir: string): Chunk[] {
  return readdirSync(dir)
    .filter((f) => f.endsWith('.md'))
    .sort()
    .flatMap((f) => chunkMarkdown(basename(f, '.md'), readFileSync(join(dir, f), 'utf8')));
}

export function loadDocs(dir: string, opts: { archive?: boolean } = {}): Chunk[] {
  const archive = join(dir, 'archive');
  return [...loadDir(dir), ...(opts.archive && existsSync(archive) ? loadDir(archive) : [])];
}

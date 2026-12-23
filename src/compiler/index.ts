import { type DataEntry,type Entity,renderEntries,dataFile } from "./document";

function documentXml(body: string, signature = "Data", encoding = "UTF-8") {
  return `<?xml version="1.0" encoding="${encoding}"?>
<document signature="Hero Lab ${signature}">
${body}
</document>
`;
}

export const compileStructure = (entries: readonly Entity[]) => documentXml(renderEntries(entries,new Set()),"Structure");

export function compileData(parts: readonly ReturnType<typeof dataFile>["entries"][],options: {
  reserved: Set<string>; multiline: Set<DataEntry>; encoding: string;
}) {
  const { reserved,multiline,encoding } = options;
  const render = (revision: string) => {
    const ids = new Set(reserved);
    // Hero Lab requires one ordered set of sections even across multiple modules.
    const sections = ["fileinfo", "procedure", "thing", "portal", "template", "layout", "panel"];
    const entries: DataEntry[] = [];
    for (const part of parts) {
      const result = typeof part === "function" ? part(revision) : part;
      if (!result.length) throw new Error("Empty Hero Lab document");
      entries.push(...result);
    }
    if (parts.length > 1) entries.sort((a,b) => sections.indexOf(a[0])-sections.indexOf(b[0]));
    return documentXml(renderEntries(entries,ids,multiline), "Data", encoding);
  };
  const first = render("");
  return parts.some(part => typeof part === "function") ? render(Bun.SHA256.hash(first,"hex").slice(0,8)) : first;
}

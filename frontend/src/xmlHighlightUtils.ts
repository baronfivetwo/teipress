export interface XmlToken {
  type: "punct" | "tag" | "attr" | "value" | "comment" | "pi" | "text";
  text: string;
}

export function tokenizeXmlLine(line: string): XmlToken[] {
  const tokens: XmlToken[] = [];
  let i = 0;
  const len = line.length;

  while (i < len) {
    if (line.startsWith("<!--", i)) {
      const end = line.indexOf("-->", i + 4);
      const stop = end === -1 ? len : end + 3;
      tokens.push({ type: "comment", text: line.slice(i, stop) });
      i = stop;
      continue;
    }

    if (line.startsWith("<?", i)) {
      const end = line.indexOf("?>", i + 2);
      const stop = end === -1 ? len : end + 2;
      tokens.push({ type: "pi", text: line.slice(i, stop) });
      i = stop;
      continue;
    }

    if (line[i] === "<") {
      const isClosing = line[i + 1] === "/";
      tokens.push({ type: "punct", text: isClosing ? "</" : "<" });
      i += isClosing ? 2 : 1;

      const tagStart = i;
      while (i < len && !/[\s/>]/.test(line[i])) i++;
      if (i > tagStart) {
        tokens.push({ type: "tag", text: line.slice(tagStart, i) });
      }

      while (i < len) {
        const wsStart = i;
        while (i < len && /\s/.test(line[i])) i++;
        if (i > wsStart) {
          tokens.push({ type: "text", text: line.slice(wsStart, i) });
        }
        if (i >= len) break;

        if (line.startsWith("/>", i)) {
          tokens.push({ type: "punct", text: "/>" });
          i += 2;
          break;
        }
        if (line[i] === ">") {
          tokens.push({ type: "punct", text: ">" });
          i += 1;
          break;
        }

        const attrStart = i;
        while (i < len && !/[\s=/>]/.test(line[i])) i++;
        if (i > attrStart) {
          tokens.push({ type: "attr", text: line.slice(attrStart, i) });
        }

        if (line[i] === "=") {
          tokens.push({ type: "punct", text: "=" });
          i++;
        }

        if (line[i] === '"' || line[i] === "'") {
          const quote = line[i];
          const valStart = i;
          i++;
          while (i < len && line[i] !== quote) i++;
          if (i < len) i++;
          tokens.push({ type: "value", text: line.slice(valStart, i) });
        } else if (i === attrStart) {
          tokens.push({ type: "text", text: line[i] });
          i++;
        }
      }
      continue;
    }

    const nextLt = line.indexOf("<", i);
    const stop = nextLt === -1 ? len : nextLt;
    tokens.push({ type: "text", text: line.slice(i, stop) });
    i = stop;
  }

  return tokens;
}

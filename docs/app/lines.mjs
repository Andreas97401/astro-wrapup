// Splits a web ReadableStream of bytes into text lines, without holding the whole file.
// Same line breaks as node:readline with crlfDelay Infinity (\r\n, \n or \r).
export async function* streamLines(byteStream) {
  const reader = byteStream.pipeThrough(new TextDecoderStream()).getReader();
  let rest = "";
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      const parts = (rest + value).split(/\r\n|\r|\n/);
      rest = parts.pop();
      for (const l of parts) yield l;
    }
  } finally {
    reader.releaseLock();
  }
  if (rest) yield rest;
}

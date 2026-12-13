const stop = new Set(('the a an for to of on in is are was where when which what can do does how many much me and my with any about please tell den det der når hvad hvor hvilken hvordan og på om er i til for du jeg en et').split(' '));
function terms(text) {
  return new Set((text.normalize('NFKC').toLowerCase().match(/[\p{L}\p{N}]+/gu) || []).filter(term => term.length > 1 && !stop.has(term)));
}
function snippets(text) {
  return text.replace(/\s+/gu, ' ').trim().split(/(?<=[.!?])\s+/u)
    .flatMap(sentence => sentence.match(/.{1,420}(?:\s|$)|.{1,420}/gu) ?? [])
    .map(sentence => sentence.trim()).filter(Boolean);
}
export function retrieve(question, documents) {
  const tokens = [...terms(question)];
  if (tokens.length < 2) return null;
  let best = null;
  for (const doc of documents) {
    for (const [index, page] of doc.pages.entries()) {
      for (const quote of snippets(page)) {
        const words = terms(quote);
        const count = tokens.filter(token => words.has(token)).length;
        if (count < Math.max(2, Math.ceil(tokens.length * 0.6))) continue;
        const score = count / tokens.length + count / Math.max(10, words.size) / 10;
        if (!best || score > best.score) best = { name: doc.name, page: index + 1, quote, score };
      }
    }
  }
  return best;
}

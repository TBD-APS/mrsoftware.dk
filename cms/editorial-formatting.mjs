const bodyField = /-(?:body|description|intro|lead|bio|detail|summary)$/u;
const styles = ['strong', 'em', 'strong-em'];
const maxRanges = 64;

export function isRichBodyField(id) {
  return bodyField.test(id);
}

export function allowsEditorialFormatting(entry, id, fields) {
  return entry === 'workslip-case' ? id === 'body' : fields?.some(field => field.id === id && field.richText === true) === true;
}

// Offsets are UTF-16 indices into the exact stored plain text. Do not allow a
// mark to split a surrogate pair or to introduce an arbitrary tag or attribute.
export function validEditorialRanges(text, ranges) {
  if (typeof text !== 'string' || !Array.isArray(ranges) || ranges.length > maxRanges) return false;
  const boundary = index => index === 0 || index === text.length || !/[\uDC00-\uDFFF]/u.test(text[index]);
  let previous = 0;
  for (const range of ranges) {
    if (!Array.isArray(range) || range.length !== 3) return false;
    const [start, end, style] = range;
    if (!Number.isInteger(start) || !Number.isInteger(end) || start < previous || end <= start || end > text.length ||
        !boundary(start) || !boundary(end) || !styles.includes(style)) return false;
    previous = end;
  }
  return true;
}

export function editorialTextParts(text, ranges) {
  if (!validEditorialRanges(text, ranges) || ranges.length === 0) return [{ text }];
  const parts = [];
  let offset = 0;
  for (const [start, end, style] of ranges) {
    if (offset < start) parts.push({ text: text.slice(offset, start) });
    parts.push({ text: text.slice(start, end), style });
    offset = end;
  }
  if (offset < text.length) parts.push({ text: text.slice(offset) });
  return parts;
}

export function formattedEditorialHtml(text, ranges, escapeHtml) {
  return editorialTextParts(text, ranges).map(part => {
    const escaped = escapeHtml(part.text);
    if (part.style === 'strong') return `<strong>${escaped}</strong>`;
    if (part.style === 'em') return `<em>${escaped}</em>`;
    if (part.style === 'strong-em') return `<strong><em>${escaped}</em></strong>`;
    return escaped;
  }).join('');
}

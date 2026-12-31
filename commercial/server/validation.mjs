import { employeeBands, leadPresets } from '../shared/lead-presets.mjs';
import { municipalities, regions } from '../shared/municipalities.mjs';

export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

// Workslip is no longer offered, but stored leads, opportunities, quotes and
// catalogues still name it, and the company contact form may send it until its own
// release. Public pages offer only the products in commercial/src/data/pricing.mjs.
const products = ['workslip', 'tradey', 'shippy'];
const enquiryProducts = [...products, 'other'];
const stages = ['lead', 'enquiry', 'contacted', 'demo', 'quote', 'won', 'lost'];
const statuses = ['draft', 'sent', 'accepted', 'declined', 'expired'];
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const packagePattern = /^[a-z][a-z0-9-]{0,63}$/;
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const isEmail = value => typeof value === 'string' && value.length <= 254 && emailPattern.test(value);
const invalid = message => { throw new HttpError(400, message); };

function object(value, keys, label = 'Request') {
  if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).some(key => !keys.includes(key))) invalid(`${label} has invalid fields.`);
  return value;
}

function text(value, label, max, min = 0) {
  if (typeof value !== 'string' || value.length > max || value.trim().length < min || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value)) invalid(`${label} must contain ${min ? `between ${min} and` : 'at most'} ${max} characters.`);
  return value.trim();
}

function list(value, label, max, min = 0) {
  if (!Array.isArray(value) || value.length < min || value.length > max) invalid(`${label} must contain ${min ? `between ${min} and` : 'at most'} ${max} items.`);
  return value;
}

function oneOf(value, choices, label) {
  if (!choices.includes(value)) invalid(`${label} is invalid.`);
  return value;
}

export function recordId(value, label = 'Record id') {
  if (typeof value !== 'string' || !uuidPattern.test(value)) invalid(`${label} must be a UUID.`);
  return value.toLowerCase();
}

function packageId(value) {
  if (typeof value !== 'string' || !packagePattern.test(value)) invalid('Package id is invalid.');
  return value;
}

function revision(value) {
  if (!Number.isSafeInteger(value) || value < 1 || value >= Number.MAX_SAFE_INTEGER) invalid('Revision must be a positive integer.');
  return value;
}

function amount(value, label) {
  if (!Number.isSafeInteger(value) || value < 0 || value > 1000000000) invalid(`${label} must be an integer between 0 and 1000000000 minor units.`);
  return value;
}

function date(value, label) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value < '1000-01-01') invalid(`${label} must be a valid YYYY-MM-DD date.`);
  const parsed = new Date(`${value}T00:00:00.000Z`);
  if (!Number.isFinite(parsed.valueOf()) || parsed.toISOString().slice(0, 10) !== value) invalid(`${label} must be a valid YYYY-MM-DD date.`);
  return value;
}

const bandCodes = new Set(employeeBands.map(band => band.code));
const regionCodes = new Set(regions.map(region => region.code));
const municipalityCodeSet = new Set(municipalities.map(entry => entry.code));

export function cvrNumber(value) {
  if (typeof value !== 'string' || !/^\d{8}$/.test(value)) invalid('CVR number must have 8 digits.');
  return value;
}

function csvList(params, key) {
  const raw = params.get(key);
  if (raw === null || raw.trim() === '') return [];
  if (raw.length > 1000) invalid('The lead search link has invalid fields.');
  return [...new Set(raw.split(',').map(part => part.trim()).filter(Boolean))];
}

export function validateLeadSearch(params) {
  const keys = ['product', 'codes', 'regions', 'municipalities', 'sizes'];
  for (const key of params.keys()) if (!keys.includes(key) || params.getAll(key).length !== 1) invalid('The lead search link has invalid fields.');
  const product = oneOf(params.get('product'), products, 'Product');
  const given = csvList(params, 'codes');
  const codes = given.length ? given : [...leadPresets[product].codes];
  if (codes.length > 30 || codes.some(code => !/^\d{2,6}$/.test(code))) invalid('Industry codes must be 2 to 6 digits.');
  const chosenRegions = csvList(params, 'regions');
  if (chosenRegions.some(code => !regionCodes.has(code))) invalid('Region is invalid.');
  const chosenMunicipalities = csvList(params, 'municipalities');
  if (chosenMunicipalities.some(code => !municipalityCodeSet.has(code))) invalid('Municipality is invalid.');
  if (!chosenRegions.length && !chosenMunicipalities.length) invalid('Choose at least one region or municipality.');
  const sizes = csvList(params, 'sizes');
  if (sizes.some(size => !bandCodes.has(size))) invalid('Company size is invalid.');
  return { product, codes, regions: chosenRegions, municipalities: chosenMunicipalities, sizes };
}

export function validateLeadSave(data) {
  object(data, ['cvr', 'product', 'nextFollowUp']);
  if (data.nextFollowUp === undefined) invalid('Next follow-up must be a valid YYYY-MM-DD date.');
  return { cvr: cvrNumber(data.cvr), product: oneOf(data.product, products, 'Product'), nextFollowUp: date(data.nextFollowUp, 'Next follow-up') };
}

export function validateLeadProduct(params) {
  for (const key of params.keys()) if (key !== 'product' || params.getAll(key).length !== 1) invalid('The lead link has invalid fields.');
  return oneOf(params.get('product'), products, 'Product');
}

export function validateTodayQuery(params) {
  const keys = ['date', 'followUpsAfter', 'enquiriesAfter', 'quotesAfter'];
  for (const key of params.keys()) if (!keys.includes(key) || params.getAll(key).length !== 1) invalid('The daily queue link has invalid fields.');
  const cursors = {};
  for (const kind of ['followUps', 'enquiries', 'quotes']) {
    const raw = params.get(kind + 'After');
    if (raw === null) { cursors[kind] = null; continue; }
    let tuple;
    try { if (raw.length > 200) throw Error(); tuple = JSON.parse(raw); } catch { invalid('The daily queue link is invalid. Open Today to start again.'); }
    if (!Array.isArray(tuple) || tuple.length !== 2) invalid('The daily queue link is invalid. Open Today to start again.');
    if (kind === 'enquiries') {
      if (typeof tuple[0] !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(tuple[0]) || !Number.isFinite(Date.parse(tuple[0])) || new Date(tuple[0]).toISOString() !== tuple[0]) invalid('The enquiry queue link has an invalid date.');
    } else date(tuple[0], 'Queue date');
    cursors[kind] = [tuple[0], recordId(tuple[1])];
  }
  return { date: date(params.get('date'), 'Today'), cursors };
}

function email(value, optional = false) {
  const result = text(value, 'Email', 254);
  if ((!optional || result) && !emailPattern.test(result)) invalid('Email must be a valid email address.');
  return result;
}

function active(value) {
  if (typeof value !== 'boolean') invalid('Active must be true or false.');
  return value;
}

export async function readJson(request, { limit = 65536, parse, oversizeStatus = 400 } = {}) {
  const tooLarge = () => { throw new HttpError(oversizeStatus, 'Request body is too large.'); };
  const declaredLength = request.headers.get('Content-Length');
  if (declaredLength && Number(declaredLength) > limit) tooLarge();
  if (!request.body) invalid('A JSON request body is required.');
  const reader = request.body.getReader();
  let size = 0;
  const chunks = [];
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > limit) {
        await reader.cancel();
        tooLarge();
      }
      chunks.push(value);
    }
    const bytes = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
    const source = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    return parse ? parse(source, size) : JSON.parse(source);
  } catch (error) {
    if (error instanceof HttpError) throw error;
    invalid('Request body must be valid JSON.');
  } finally {
    reader.releaseLock();
  }
}

// A CVR number is set only by saving a lead. An edit may carry it unchanged; the store
// refuses a different one.
export function validateCustomer(data, update = false) {
  object(data, ['name', 'contacts', 'notes', ...(update ? ['revision', 'cvr'] : [])]);
  const result = {
    name: text(data.name, 'Company name', 200, 1),
    contacts: list(data.contacts, 'Contacts', 20).map(contact => {
      object(contact, ['name', 'email', 'phone'], 'Contact');
      const result = { name: text(contact.name, 'Contact name', 100), email: email(contact.email, true), phone: text(contact.phone, 'Phone', 50) };
      if (!result.name && !result.email && !result.phone) invalid('A contact must contain a name, email or phone.');
      return result;
    }),
    notes: text(data.notes, 'Notes', 4000),
  };
  if (update && data.cvr !== undefined && data.cvr !== null) result.cvr = cvrNumber(data.cvr);
  return update ? { ...result, revision: revision(data.revision) } : result;
}

export function validateAssistantFollowUp(data) {
  object(data, ['revision', 'nextFollowUp']);
  return { revision: revision(data.revision), nextFollowUp: date(data.nextFollowUp, 'Next follow-up') };
}

export function validateOpportunity(data, update = false) {
  object(data, ['customerId', 'title', 'product', 'stage', 'nextFollowUp', 'notes', ...(update ? ['revision'] : [])]);
  const result = { customerId: recordId(data.customerId, 'Customer id'), title: text(data.title, 'Title', 200, 1), product: oneOf(data.product, enquiryProducts, 'Product'), stage: oneOf(data.stage, stages, 'Stage'), nextFollowUp: data.nextFollowUp == null ? null : date(data.nextFollowUp, 'Next follow-up'), notes: text(data.notes, 'Notes', 4000) };
  return update ? { ...result, revision: revision(data.revision) } : result;
}

export function validateQuote(data) {
  object(data, ['requestId', 'customerId', 'opportunityId', 'packageId', 'monthlyMinor', 'setupMinor', 'validUntil', 'notes']);
  if (data.requestId === undefined) invalid('Reload the quote form before saving.');
  return { requestId: recordId(data.requestId, 'Quote request id'), customerId: recordId(data.customerId, 'Customer id'), opportunityId: data.opportunityId == null || data.opportunityId === '' ? null : recordId(data.opportunityId, 'Opportunity id'), packageId: packageId(data.packageId), ...(data.monthlyMinor === undefined ? {} : { monthlyMinor: amount(data.monthlyMinor, 'Monthly price') }), setupMinor: amount(data.setupMinor, 'Setup price'), validUntil: date(data.validUntil, 'Validity date'), notes: text(data.notes, 'Notes', 4000) };
}

export function validateQuoteUpdate(data) {
  object(data, ['revision', 'status']);
  return { revision: revision(data.revision), status: oneOf(data.status, statuses, 'Quote status') };
}

export function validateCatalog(data) {
  object(data, ['revision', 'packages', 'demos']);
  const packages = list(data.packages, 'Packages', 50, 1).map(pkg => {
    object(pkg, ['id', 'product', 'name', 'monthlyMinor', 'includes', 'active'], 'Package');
    return { id: packageId(pkg.id), product: oneOf(pkg.product, products, 'Product'), name: text(pkg.name, 'Package name', 200, 1), monthlyMinor: pkg.monthlyMinor === null ? null : amount(pkg.monthlyMinor, 'Monthly price'), includes: list(pkg.includes, 'Included features', 30).map(feature => text(feature, 'Included feature', 200, 1)), active: active(pkg.active) };
  });
  if (new Set(packages.map(pkg => pkg.id)).size !== packages.length) invalid('Package ids must be unique.');
  const demos = list(data.demos, 'Demos', 3, 3).map(demo => {
    object(demo, ['id', 'title', 'summary', 'active'], 'Demo');
    return { id: oneOf(demo.id, products, 'Demo id'), title: text(demo.title, 'Demo title', 200, 1), summary: text(demo.summary, 'Demo summary', 1000, 1), active: active(demo.active) };
  });
  if (new Set(demos.map(demo => demo.id)).size !== 3) invalid('Each product must have exactly one demo.');
  return { revision: revision(data.revision), currency: 'DKK', packages, demos };
}

export function validateShopOrder(data) {
  object(data, ['sessionId', 'cvr', 'companyName', 'email', 'packageId']);
  const sessionId = text(data.sessionId, 'Payment session', 200, 8);
  if (!/^[A-Za-z0-9._-]+$/.test(sessionId)) invalid('Payment session is invalid.');
  return { sessionId, cvr: cvrNumber(data.cvr), companyName: text(data.companyName, 'Company name', 200, 1), email: email(data.email).toLowerCase(), packageId: packageId(data.packageId) };
}

// One 28-day Search Console period for pages of the company site, as read from
// a Pages.csv export in the browser. The export carries no dates, so the closing
// date is the one the person entered; it must be a real day that has ended.
// A page the export does not hold is not sent and stays unknown.
export const seoPeriodDays = 28;
export function validateSeoPeriod(data, now) {
  object(data, ['end', 'rows']);
  const end = data.end;
  const day = typeof end === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(end) ? new Date(end + 'T00:00:00Z') : null;
  if (!day || Number.isNaN(day.getTime()) || day.toISOString().slice(0, 10) !== end) invalid('The closing date must be a calendar day.');
  if (end < '2000-01-01' || end >= now.toISOString().slice(0, 10)) invalid('The closing date must be a day that has ended.');
  const start = new Date(day.getTime() - (seoPeriodDays - 1) * 86400000).toISOString().slice(0, 10);
  const seen = new Set();
  const decimal = (value, min, max, label) => {
    if (value !== null && (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max)) invalid(`${label} is invalid.`);
    return value;
  };
  const rows = list(data.rows, 'Pages', 100, 1).map(row => {
    object(row, ['url', 'clicks', 'impressions', 'ctr', 'position'], 'Page');
    if (typeof row.url !== 'string' || row.url.length > 200 || !/^https:\/\/mrsoftware\.dk\/(?:[a-z0-9-]+\/)*$/.test(row.url) || seen.has(row.url)) invalid('Each page must be a different address on mrsoftware.dk.');
    seen.add(row.url);
    for (const count of [row.clicks, row.impressions]) if (!Number.isSafeInteger(count) || count < 0 || count > 1000000000) invalid('Clicks and impressions must be whole numbers.');
    if (row.clicks > row.impressions) invalid('A page cannot have more clicks than impressions.');
    return { url: row.url, clicks: row.clicks, impressions: row.impressions, ctr: decimal(row.ctr, 0, 100, 'Click rate'), position: decimal(row.position, 1, 1000, 'Position') };
  });
  return { start, end, rows };
}

export function validateEnquiry(data) {
  const keys = ['requestId', 'company', 'name', 'email', 'product', 'packageId', 'message', 'website'];
  object(data, keys);
  if (data.website !== '') invalid('Website must be empty.');
  const input = { requestId: recordId(data.requestId, 'Request id'), company: text(data.company, 'Company name', 200, 1), name: text(data.name, 'Name', 100, 1), email: email(data.email), product: oneOf(data.product, enquiryProducts, 'Product'), packageId: data.packageId == null || data.packageId === '' ? null : packageId(data.packageId), message: text(data.message, 'Message', 4000), website: '' };
  if (input.product === 'other' && input.packageId !== null) invalid('Choose a product before selecting a package.');
  // Field ordering is irrelevant; changes to submitted values still conflict,
  // including whitespace that is trimmed when storing the customer.
  return { input, canonical: JSON.stringify(keys.map(key => [key, data[key] ?? null])) };
}

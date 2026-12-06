import { apiJson, ApiError } from '../api.mjs';
import { el } from './dom.mjs';

const guid = value => typeof value === 'string' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(value) && value !== '00000000-0000-0000-0000-000000000000';
export const moduleDenial = error => ['feature_disabled', 'authy_features_unavailable'].includes(error?.code);
const accessError = error => [401, 403].includes(error?.status) && !moduleDenial(error);
const unavailable = () => new ApiError('Current workspace modules could not be checked. Try again shortly.', 503, 'authy_features_unavailable');
export function checkedCustomerModules(value, workspace) {
  const feature = value?.availability?.features?.[0];
  if (workspace?.applicationId !== 'mrsoftware-website' || !guid(workspace.organization) || !guid(workspace.registeredClient)) throw unavailable();
  const destination = `https://authy.mrsoftware.dk/apps/${workspace.registeredClient}/organizations/${workspace.organization}/features`;
  if (value?.schemaVersion !== 1 || value.mode !== 'authy' || value.managementUrl !== destination ||
      value.workspace?.applicationId !== 'mrsoftware-website' || value.workspace.organization !== workspace.organization || value.workspace.registeredClient !== workspace.registeredClient ||
      value.availability?.scope?.applicationId !== 'mrsoftware-website' || value.availability.scope.tenantId !== workspace.organization ||
      !Number.isSafeInteger(value.availability.version) || value.availability.version < 0 || value.availability.features?.length !== 1 ||
      feature?.key !== 'newsletter-delivery' || typeof feature.enabled !== 'boolean' || !Array.isArray(feature.dependencies) || feature.dependencies.length || feature.customImplementation !== false)
    throw unavailable();
  return { enabled: feature.enabled, version: value.availability.version, managementUrl: destination };
}

export async function readCustomerModuleState(workspace, signal) {
  try { return { current: checkedCustomerModules(await apiJson('/api/v1/features', { signal }), workspace) }; }
  catch (error) { if (accessError(error) || signal?.aborted) throw error; return { unavailable: true }; }
}

/** Metadata refresh never redraws an editor or retries a delivery. */
export function customerModuleStatus({ workspace, signal, onChange = () => {}, onAccessError }) {
  const status = el('p', { role: 'status', 'data-customer-module-status': '' });
  const management = el('span', { className: 'customer-module-management' });
  const retry = el('button', { type: 'button', className: 'button secondary' }, 'Check again');
  const panel = el('section', { className: 'customer-module-panel', 'aria-label': 'Newsletter delivery module' },
    el('div', {}, el('h2', {}, 'Newsletter delivery'), status),
    el('div', { className: 'heading-actions' }, retry, management));
  let closed = false, sequence = 0, pending;
  const render = state => {
    status.textContent = state.current ? state.current.enabled ? 'Turned on' : 'Turned off for this workspace' : 'Status is unavailable. Newsletter delivery is paused.';
    management.replaceChildren(...(state.current ? [el('a', { className: 'button secondary', href: state.current.managementUrl, target: '_blank', rel: 'noopener noreferrer' }, 'Manage in Authy')] : []));
    onChange(state.current?.enabled === true);
  };
  render({ unavailable: true });
  const close = () => {
    if (closed) return; closed = true; sequence++; pending?.abort(); clearInterval(timer);
    window.removeEventListener('focus', visible); document.removeEventListener('visibilitychange', visible);
    signal?.removeEventListener('abort', close);
  };
  const refresh = async () => {
    if (closed) return;
    const current = ++sequence; pending?.abort(); pending = new AbortController();
    retry.disabled = true; panel.setAttribute('aria-busy', 'true'); status.textContent = 'Checking current status…';
    // An unknown decision never keeps a previously positive view visible.
    onChange(false); management.replaceChildren();
    try {
      const state = await readCustomerModuleState(workspace, signal ? AbortSignal.any([signal, pending.signal]) : pending.signal);
      if (!closed && current === sequence) render(state);
    } catch (error) {
      if (!closed && current === sequence) { close(); onAccessError(error); }
    } finally { if (!closed && current === sequence) { retry.disabled = false; panel.removeAttribute('aria-busy'); } }
  };
  const visible = () => { if (document.visibilityState === 'visible') void refresh(); };
  const timer = setInterval(visible, 30_000);
  retry.addEventListener('click', () => void refresh());
  window.addEventListener('focus', visible); document.addEventListener('visibilitychange', visible);
  signal?.addEventListener('abort', close, { once: true });
  if (signal?.aborted) close();
  return { panel, refresh, close };
}

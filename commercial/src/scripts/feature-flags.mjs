import { apiJson } from './api.mjs';
import { customerModuleStatus } from './sales/customer-modules.mjs';

const main = document.querySelector('main');
const status = document.querySelector('#flags-status');
const editorialFlags = document.querySelector('#editorial-flags');
const customerFlags = document.querySelector('#customer-flags');

function showError(error) {
  const access = [401, 403].includes(error.status);
  editorialFlags.hidden = true;
  customerFlags.replaceChildren();
  status.hidden = false;
  status.textContent = access ? 'Sign in again to check feature flags.' : 'Feature flags could not be checked. Reload the page to try again.';
}

try {
  const [session, { editorial }] = await Promise.all([
    apiJson('/api/backoffice/session'),
    apiJson('/api/backoffice/feature-flags'),
  ]);
  document.querySelector('#session-email').textContent = session.email;
  for (const flag of editorialFlags.querySelectorAll('[data-flag]')) {
    flag.textContent = editorial[flag.dataset.flag] ? 'On' : 'Off';
  }
  editorialFlags.hidden = false;
  status.hidden = true;
  const { panel, refresh } = customerModuleStatus({ workspace: session.customerWorkspace, onAccessError: showError });
  customerFlags.append(panel);
  await refresh();
} catch (error) {
  showError(error);
} finally {
  main.removeAttribute('aria-busy');
  main.dataset.ready = 'true';
}

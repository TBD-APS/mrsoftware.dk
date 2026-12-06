import { createAuthyFeatureClient } from '@mr-software/feature-flags/authy';
import { createAuthyMachineTokenExchange, validateAuthyMachineRegistration } from '@mr-software/feature-flags/authy-machine';
import { HttpError } from './validation.mjs';

const product = 'mrsoftware-website', moduleKey = 'newsletter-delivery';
export const customerReaderFields = Object.freeze(['AUTHY_FEATURE_CLIENT_ID', 'AUTHY_FEATURE_CUSTOMER_ORGANIZATION',
  'AUTHY_FEATURE_MACHINE_CLIENT_ID', 'AUTHY_FEATURE_AUDIENCE', 'AUTHY_FEATURE_CONNECTION_ID', 'AUTHY_FEATURE_PRIVATE_JWK']);
const guid = value => typeof value === 'string' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(value) && value !== '00000000-0000-0000-0000-000000000000';

export class CustomerModuleError extends HttpError {
  constructor(status = 503) {
    super(status, status === 403 ? 'Newsletter delivery is turned off for this workspace.' : 'Current workspace modules could not be checked. Try again shortly.');
    this.code = status === 403 ? 'feature_disabled' : 'authy_features_unavailable';
  }
}

/** Read-only deployment metadata, independent of Access subjects and emails.
 * There is no production/local-identity fallback and no user-supplied tenant. */
export function customerReaderSettings(env = {}) {
  if (customerReaderFields.every(name => env[name] === undefined || env[name] === '')) return null;
  try {
    if (!customerReaderFields.every(name => typeof env[name] === 'string' && env[name].length > 0) ||
        !guid(env.AUTHY_FEATURE_CLIENT_ID) || !guid(env.AUTHY_FEATURE_CUSTOMER_ORGANIZATION) ||
        !guid(env.AUTHY_FEATURE_AUDIENCE) || !guid(env.AUTHY_FEATURE_CONNECTION_ID) || env.AUTHY_FEATURE_PRIVATE_JWK.length > 16384)
      throw new CustomerModuleError();
    const registration = { clientId: env.AUTHY_FEATURE_MACHINE_CLIENT_ID, audience: env.AUTHY_FEATURE_AUDIENCE, connectionId: env.AUTHY_FEATURE_CONNECTION_ID };
    validateAuthyMachineRegistration(registration);
    const jwk = JSON.parse(env.AUTHY_FEATURE_PRIVATE_JWK);
    if (jwk.kty !== 'EC' || jwk.crv !== 'P-256' || !jwk.d || (jwk.use !== undefined && jwk.use !== 'sig') || (jwk.alg !== undefined && jwk.alg !== 'ES256'))
      throw new CustomerModuleError();
    return { workspace: { applicationId: product, organization: env.AUTHY_FEATURE_CUSTOMER_ORGANIZATION, registeredClient: env.AUTHY_FEATURE_CLIENT_ID },
      registration, signer: { async sign(input, signal) {
        signal.throwIfAborted();
        const key = await crypto.subtle.importKey('jwk', jwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
        const signature = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, input);
        signal.throwIfAborted(); return new Uint8Array(signature);
      } } };
  } catch { throw new CustomerModuleError(); }
}

export function customerWorkspace(env) {
  const unknown = { applicationId: product, organization: null, registeredClient: null };
  try { return customerReaderSettings(env)?.workspace ?? unknown; }
  catch (error) {
    // Optional metadata configuration must never become native session admission.
    // Reader requests and release preflight still validate the complete row.
    if (!(error instanceof CustomerModuleError)) throw error;
    return unknown;
  }
}

/** The original Boney SDK owns assertion/exchange and feature validation.
 * Test transports are host-owned parameters, never deployment settings. */
export async function readCustomerFeatures(env, signal, { tokenFetcher, featureFetcher } = {}) {
  try {
    const settings = customerReaderSettings(env);
    if (!settings) throw new CustomerModuleError();
    const options = signal ? { signal } : {};
    const exchange = createAuthyMachineTokenExchange(tokenFetcher ? { fetcher: tokenFetcher } : undefined);
    const token = await exchange.acquire(settings.registration, settings.signer, options);
    const availability = await createAuthyFeatureClient({ clientId: settings.workspace.registeredClient, applicationId: product,
      ...(featureFetcher ? { fetcher: featureFetcher } : {}) }).availability(settings.workspace.organization, token.credential(), options);
    if (availability.scope.applicationId !== product || availability.scope.tenantId !== settings.workspace.organization ||
        availability.features.length !== 1 || availability.features[0].key !== moduleKey ||
        availability.features[0].dependencies.length !== 0 || availability.features[0].customImplementation !== false)
      throw new CustomerModuleError();
    return { schemaVersion: 1, workspace: settings.workspace, mode: 'authy', availability,
      managementUrl: `https://authy.mrsoftware.dk/apps/${settings.workspace.registeredClient}/organizations/${settings.workspace.organization}/features` };
  } catch {
    if (signal?.aborted) throw signal.reason;
    throw new CustomerModuleError();
  }
}

export async function requireNewsletterDelivery(env, signal, reader = readCustomerFeatures) {
  const current = await reader(env, signal);
  if (!current.availability.features.some(feature => feature.key === moduleKey && feature.enabled)) throw new CustomerModuleError(403);
}

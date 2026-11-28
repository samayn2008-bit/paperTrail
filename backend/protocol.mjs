export const backendProtocol = {
  service: 'papertrail',
  apiVersion: 2,
  capabilities: ['citation-pagination'],
};

export function isCompatibleBackend(health) {
  return health?.ok === true
    && health.service === backendProtocol.service
    && health.apiVersion === backendProtocol.apiVersion
    && health.configured === true
    && health.capabilities?.includes('citation-pagination') === true;
}

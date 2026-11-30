/** @agentos/core/gateway — host-agnostic fetch handlers. */

export { createGateway } from './create-gateway';
export { createPlansEnablement } from './plans-enablement';
export type { PlansEnablement } from './plans-enablement';
export {
  GATEWAY_ORG_ID_HEADER,
  resolveRequestOrgId,
} from './resolve-request-org';
export {
  createAgentControlPlaneHandler,
  parseAgentExtensionEnablePath,
} from './agent-control-plane';
export {
  EXT_API_PREFIX,
  createExtApiProxyHandler,
  parseExtApiPath,
  resolveUpstream,
} from './ext-api-proxy';
export type { ParsedExtApiPath, ResolvedUpstream } from './ext-api-proxy';
export {
  createExtensionEnableHandler,
  handleExtensionEnableRequest,
  handleExtensionEnableStateGet,
  isExtensionEnableStatePath,
  parseExtensionEnablePath,
} from './extension-enable';
export {
  applyExtensionEnable,
  createExtensionEnableState,
  isLockedExtension,
  parseEnabledFlag,
} from './enable-state';
export type { ApplyEnableResult, ExtensionEnableState } from './enable-state';
export {
  ENABLE_STATE_COLLECTION,
  ENABLE_STATE_DOC_ID,
  applyEnableOverrides,
  createArmableEnableStatePersister,
  createDbStoreEnableStatePersister,
  createMemoryEnableStatePersister,
  hydrateExtensionEnableState,
  hydrateExtensionEnableStateWithRetry,
  parseEnableOverrides,
  persistExtensionEnableState,
  serializeEnableOverrides,
} from './enable-state-store';
export type {
  EnableOverrides,
  EnableStatePersister,
} from './enable-state-store';
export { DEFAULT_DB_STORE_API_BASE, gatewayKeys } from './env';
export {
  EXT_HTML_PREFIX,
  isUiViewName,
  parseExtHtmlPath,
  renderExtHtmlEntry,
} from './html-entry';
export type { ParsedExtHtmlPath } from './html-entry';
export { createExtHtmlHandler } from './ext-html';
export {
  PUBLIC_ASSETS_PREFIX,
  createPublicAssetsHandler,
  parsePublicAssetPath,
  pathUnderRoot,
  publicAssetNotFoundHtml,
  resolvePublicAssetFile,
  resolvePublicRoot,
} from './public-assets';
export {
  jsonResponse,
  methodNotAllowedResponse,
  plainResponse,
  requestPathname,
  requestSearch,
} from './http';
export type {
  GatewayContext,
  GatewayHandler,
  ProxyFetch,
  RegistryModel,
  ScannedExtension,
  UiViewName,
} from './types';

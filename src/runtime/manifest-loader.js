/**
 * Open Agentic Web Manifest & Network Loader
 * Fetches agent-manifest.json, links.json, .well-known/agent-card.json,
 * and all declarative *.network.json blueprints via standard HTTP(S) / CORS.
 */

export function resolveRelativeUrl(baseUrl, relativeOrAbsolute) {
  return new URL(relativeOrAbsolute, baseUrl).toString();
}

async function fetchJson(url, fetchImpl = globalThis.fetch) {
  const res = await fetchImpl(url, {
    headers: { Accept: "application/json" }
  });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} fetching ${url}`);
  }
  return await res.json();
}

export async function loadAgenticSiteBundle(baseUrl, fetchImpl = globalThis.fetch) {
  const normalizedBase = baseUrl.endsWith("/") ? baseUrl : `${baseUrl}/`;
  const manifestUrl = resolveRelativeUrl(normalizedBase, "./agent-manifest.json");
  const manifest = await fetchJson(manifestUrl, fetchImpl);

  let links = null;
  let linksError = null;
  try {
    const linksPath = manifest.links || "./links.json";
    links = await fetchJson(resolveRelativeUrl(normalizedBase, linksPath), fetchImpl);
  } catch (err) {
    linksError = err.message;
  }

  let agentCard = null;
  let agentCardError = null;
  try {
    const cardPath = manifest.agent_card || "./.well-known/agent-card.json";
    agentCard = await fetchJson(resolveRelativeUrl(normalizedBase, cardPath), fetchImpl);
  } catch (err) {
    agentCardError = err.message;
  }

  const networks = {};
  const networkErrors = {};
  const manifestNetworks = manifest.networks || {};

  for (const [netId, meta] of Object.entries(manifestNetworks)) {
    const netUrl = typeof meta === "string" ? meta : meta.url;
    try {
      const resolvedUrl = resolveRelativeUrl(normalizedBase, netUrl);
      const definition = await fetchJson(resolvedUrl, fetchImpl);
      networks[netId] = {
        id: netId,
        url: resolvedUrl,
        meta: typeof meta === "string" ? { url: meta } : meta,
        definition
      };
    } catch (err) {
      networkErrors[netId] = err.message;
    }
  }

  return {
    baseUrl: normalizedBase,
    manifestUrl,
    manifest,
    links,
    linksError,
    agentCard,
    agentCardError,
    networks,
    networkErrors
  };
}

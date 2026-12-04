// Read-only revision-bound view. Never infer credentials, quota, runtime or approval from configuration.
const defaultHandbook = {repo:'appsworld2027/parent-plus-ai-org',ref:'main'};
const routeId = value => typeof value === 'string' &&
 /^[a-z0-9][a-z0-9._-]{0,63}\/[A-Za-z0-9][A-Za-z0-9._:/+-]{0,255}$/.test(value);
const preferences = values => Array.isArray(values) ? [...new Set(values.filter(routeId))] : [];
const empty = values => Array.isArray(values) && values.length === 0;
function locate(readManifest) {
 let manifest;
 try { manifest = JSON.parse(readManifest()); }
 catch (err) { if (err.code === 'ENOENT') return defaultHandbook; throw err; }
 if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest)) throw Error('Invalid product manifest');
 const h = manifest.handbook ?? {};
 if (!h || typeof h !== 'object' || Array.isArray(h)) throw Error('Invalid handbook');
 const repo = h.repo ?? defaultHandbook.repo, ref = h.ref ?? defaultHandbook.ref;
 if (typeof repo !== 'string' || !/^[\w.-]+\/[\w.-]+$/.test(repo) || typeof ref !== 'string' || !ref.trim()) throw Error('Invalid handbook location');
 return {repo,ref};
}
export async function readWorkerPolicy({ghJson,readManifest}) {
 try {
  const {repo,ref} = locate(readManifest);
  const commit = await ghJson('repos/'+repo+'/commits/'+encodeURIComponent(ref));
  const sha = commit?.sha;
  if (typeof sha !== 'string' || !/^[a-f0-9]{40}$/.test(sha)) throw Error('Revision not verified');
  const file = await ghJson('repos/'+repo+'/contents/governance/AUTONOMY_POLICY.json?ref='+sha);
  if (file?.encoding !== 'base64' || typeof file.content !== 'string') throw Error('Policy content unavailable');
  const e = JSON.parse(Buffer.from(file.content,'base64').toString('utf8'))?.execution, p = e?.providerPolicy;
  const freedom = e?.modelFreedom;
  if (e?.allowPaidFallback !== false || e?.allowedEngines?.length !== 1 || e.allowedEngines[0] !== 'free' ||
      p?.mode !== 'free-only' || p.paidFallback !== false || p.subscriptionAuthentication !== false ||
      p.eligibilityRequired !== true || p.eligibilityVariable !== 'AI_ORG_PROVIDER_ELIGIBILITY' ||
      p.billingGuard !== 'provider-enforced-no-charge' || p.unverifiedAction !== 'pause' ||
      freedom?.providerSelection !== 'provider-agnostic' ||
      !empty(freedom.providerAllowlist) || !empty(freedom.modelAllowlist) ||
      freedom.discoverProviders !== true || freedom.discoverModels !== true ||
      freedom.preferencesAreAdvisory !== true || freedom.fallback !== 'any-qualified-zero-charge-route' ||
      freedom.requireCurrentZeroChargeEligibility !== true || freedom.requireAdapterQualification !== true ||
      freedom.requireToolCallingQualification !== true || freedom.requireDistinctReviewerModelFamily !== true ||
      freedom.paidInferenceAllowed !== false || freedom.paidFallbackAllowed !== false) {
   throw Error('Unsupported worker policy');
  }
  return {status:'configured-unverified',dispatchEligible:false,eligibilityRequired:true,eligibilityVariable:p.eligibilityVariable,billingGuard:p.billingGuard,reason:'Provider billing eligibility, model identity, adapter qualification and runtime quota cannot be verified from the policy document alone. Studio may queue an approved task; the AI Org worker must verify eligibility before inference.',repo,ref,sha,engine:'free',builders:preferences(p.builderPreference),reviewer:routeId(p.independentReviewer)?p.independentReviewer:undefined,evaluation:preferences(p.evaluationBuilderPreference),nvidiaMode:p.nvidiaMode};
 } catch { return {status:'unavailable'}; }
}
export function workerPolicyNote(p) {
 if (p.status !== 'configured-unverified') return 'Authoritative worker policy unavailable; background routes are unknown. Local Team recommendations do not substitute for it.';
 return 'Policy configuration is present, but model execution eligibility is not verified. Studio can submit an approved task to the canonical AI Org queue; the worker must verify provider identity, billing and adapter qualification before inference. Source '+p.repo+' @ '+p.sha+' ('+p.ref+').';
}

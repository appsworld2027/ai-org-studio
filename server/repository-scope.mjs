function allowedPublicCodeRepository(studioManifest, repository) {
  return Array.isArray(studioManifest?.allowedPublicCodeRepositories) &&
    studioManifest.allowedPublicCodeRepositories.some(value =>
      typeof value === 'string' && value.toLowerCase() === String(repository || '').toLowerCase());
}

export async function verifyProductRepositoryScope({ github, studioManifest, repository }) {
  if (typeof repository !== 'string' || !/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repository)) {
    return { allowed: false, reason: 'Product repository identity is invalid.' };
  }
  if (typeof github?.getRepository !== 'function') {
    return { allowed: false, reason: 'GitHub repository verification is unavailable.' };
  }
  let info;
  try { info = await github.getRepository({ repository }); }
  catch { return { allowed: false, reason: 'Could not verify the exact GitHub repository identity for ' + repository + '.' }; }
  if (typeof info?.fullName !== 'string' || info.fullName.toLowerCase() !== repository.toLowerCase() || typeof info.private !== 'boolean') {
    return { allowed: false, reason: 'Could not verify the exact GitHub repository identity and visibility for ' + repository + '.' };
  }
  if (info.private === true) return { allowed: true, visibility: 'private', repository: info.fullName };
  if (allowedPublicCodeRepository(studioManifest, repository)) {
    return { allowed: true, visibility: 'public', repository: info.fullName };
  }
  return { allowed: false, reason: 'Public repository is not registered for product work: ' + repository + '.' };
}

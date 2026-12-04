import test from 'node:test';
import assert from 'node:assert/strict';
import { verifyProductRepositoryScope } from '../server/repository-scope.mjs';

const repository = 'appsworld2027/Parent-plus-';
const manifest = {
  allowedPublicCodeRepositories: [repository],
  publicCodeDataPolicy: {
    scope: 'public-source-code-and-synthetic-test-data-only',
    prohibitSecrets: true,
    prohibitProductionCredentials: true,
    prohibitCustomerPersonalData: true,
    prohibitChildPersonalData: true
  }
};
const github = (info) => ({ getRepository: async () => info });

test('private allowlisted repositories are accepted after exact identity verification', async () => {
  const result = await verifyProductRepositoryScope({ github: github({ fullName: repository, private: true }), studioManifest: {}, repository });
  assert.equal(result.allowed, true);
  assert.equal(result.visibility, 'private');
});

test('registered public product repositories are accepted without private-only or synthetic-only rules', async () => {
  const result = await verifyProductRepositoryScope({ github: github({ fullName: repository, private: false }), studioManifest: { allowedPublicCodeRepositories: [repository] }, repository });
  assert.equal(result.allowed, true);
  assert.equal(result.visibility, 'public');
});

test('public repositories are rejected when not explicitly allowlisted', async () => {
  const result = await verifyProductRepositoryScope({ github: github({ fullName: repository, private: false }), studioManifest: { ...manifest, allowedPublicCodeRepositories: [] }, repository });
  assert.equal(result.allowed, false);
  assert.match(result.reason, /not registered/i);
});

test('repository identity, visibility and GitHub verification must be available', async () => {
  const wrong = await verifyProductRepositoryScope({ github: github({ fullName: 'appsworld2027/other', private: false }), studioManifest: manifest, repository });
  assert.equal(wrong.allowed, false);
  const unknown = await verifyProductRepositoryScope({ github: github({ fullName: repository, private: null }), studioManifest: manifest, repository });
  assert.equal(unknown.allowed, false);
  const failed = await verifyProductRepositoryScope({ github: { getRepository: async () => { throw new Error('403'); } }, studioManifest: manifest, repository });
  assert.equal(failed.allowed, false);
  const invalid = await verifyProductRepositoryScope({ github: github({ fullName: repository, private: true }), studioManifest: manifest, repository: '../Parent-plus-' });
  assert.equal(invalid.allowed, false);
});

#!/usr/bin/env node
/**
 * Automated Backend Verification & Security Suite
 * Tests:
 *  1. Password hashing & timing-safe verification (scrypt)
 *  2. Public bootstrap & published-only project filtering
 *  3. Draft project isolation from public routes & public slug lookup
 *  4. Contact form server-side validation, persistence & rate limiting
 *  5. Admin authentication, HTTP-only cookie issuance & CSRF enforcement
 *  6. Unauthorized access rejection on /api/admin/*
 *  7. Admin CRUD: create draft -> preview -> publish -> verify on public API -> delete
 *  8. Media upload magic-byte verification & path traversal rejection
 *  9. Login rate limiting enforcement
 */
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { createPortfolioServer } = require('../src/app');
const analyticsService = require('../src/services/analyticsService');
const { hashPassword, verifyPassword } = require('../src/services/cryptoService');
const { extractJsonObject } = require('../src/services/geminiClient');
const { isCloudinaryConfigured, resolveCloudinaryFolder } = require('../src/config/cloudinary');

const TEST_DB_PATH = path.join(__dirname, '../data/portfolio.test.runtime.json');
const TEST_UPLOADS_DIR = path.join(__dirname, '../uploads.test.runtime');

async function requestJson(baseUrl, pathname, options = {}) {
  const res = await fetch(`${baseUrl}${pathname}`, {
    method: options.method || 'GET',
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {})
    },
    body: options.body ? JSON.stringify(options.body) : undefined
  });
  const setCookie = res.headers.get('set-cookie');
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data, setCookie };
}

async function runTests() {
  if (fs.existsSync(TEST_DB_PATH)) fs.unlinkSync(TEST_DB_PATH);
  if (fs.existsSync(TEST_UPLOADS_DIR)) fs.rmSync(TEST_UPLOADS_DIR, { recursive: true, force: true });

  const { server, store, loginLimiter } = createPortfolioServer({
    port: 0,
    dataFilePath: TEST_DB_PATH,
    uploadsDir: TEST_UPLOADS_DIR,
    geminiApiKey: '',
    cloudinaryCloudName: '',
    cloudinaryApiKey: '',
    cloudinaryApiSecret: ''
  });

  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  const baseUrl = `http://127.0.0.1:${address.port}`;
  const initialAnalyticsSnapshot = analyticsService.getSnapshot();
  const analyticsFilePath = path.join(__dirname, '../data/analytics.json');
  const hadAnalyticsFile = fs.existsSync(analyticsFilePath);
  const initialAnalyticsFileRaw = hadAnalyticsFile ? fs.readFileSync(analyticsFilePath, 'utf8') : null;
  let passed = 0;

  try {
    // Test 1: Password hashing & verification
    const hash = hashPassword('StrongPortfolioPass#2026');
    assert.strictEqual(verifyPassword('StrongPortfolioPass#2026', hash), true, 'Valid password should verify');
    assert.strictEqual(verifyPassword('WrongPassword#2026', hash), false, 'Invalid password should fail');
    assert.throws(() => hashPassword('short'), /at least 10 characters/, 'Weak password must be rejected');
    console.log('✓ [1/9] Scrypt password hashing & weak password rejection verified');
    passed++;

    // Bootstrap test admin account
    store.upsertAdminUser('ayush_admin', hash);

    // Setup isolated test mock projects (2 published, 1 draft)
    store.state.projects = [
      {
        id: 'proj-test-1',
        title: 'Trading Platform — Zerodha-inspired',
        slug: 'trading-platform-zerodha-inspired',
        status: 'published',
        category: 'Full-Stack Web App',
        shortDescription: 'Trading project',
        technologies: ['React', 'Node'],
        displayOrder: 1
      },
      {
        id: 'proj-test-2',
        title: 'AI Chat Application — ChatGPT-inspired',
        slug: 'ai-chat-application-chatgpt-inspired',
        status: 'published',
        category: 'AI & Web Engineering',
        shortDescription: 'AI chat project',
        technologies: ['React', 'Python'],
        displayOrder: 2
      },
      {
        id: 'proj-test-3',
        title: 'Algorithm & Graph Traversal Sandbox',
        slug: 'algorithm-graph-traversal-sandbox',
        status: 'draft',
        category: 'Problem Solving & DSA',
        shortDescription: 'Graph draft project',
        technologies: ['C++', 'Python'],
        displayOrder: 3
      }
    ];
    store._persist();

    // Test 2: Public projects return ONLY published projects (2 published, 1 draft in seed)
    const pubProjects = await requestJson(baseUrl, '/api/public/projects');
    assert.strictEqual(pubProjects.status, 200);
    assert.strictEqual(pubProjects.data.projects.length, 2, 'Public endpoint must only return 2 published projects');
    assert.strictEqual(
      pubProjects.data.projects.some(p => p.status === 'draft'),
      false,
      'No draft project may leak in /api/public/projects'
    );
    console.log('✓ [2/9] Public project listing returns only published projects');
    passed++;

    // Test 3: Draft slug returns 404 on public case-study endpoint
    const draftCheck = await requestJson(baseUrl, '/api/public/projects/algorithm-graph-traversal-sandbox');
    assert.strictEqual(draftCheck.status, 404, 'Draft project slug must return 404 on public endpoint');
    const pubSlugCheck = await requestJson(baseUrl, '/api/public/projects/trading-platform-zerodha-inspired');
    assert.strictEqual(pubSlugCheck.status, 200, 'Published project slug must resolve on public endpoint');
    console.log('✓ [3/9] Draft case-study isolation & published slug lookup verified');
    passed++;

    // Test 4: Contact form validation & database persistence
    const badContact = await requestJson(baseUrl, '/api/public/contact', {
      method: 'POST',
      body: { name: 'A', email: 'invalid-email', subject: 'Hi', message: 'Too short' }
    });
    assert.strictEqual(badContact.status, 400, 'Invalid contact payload must return 400');

    const goodContact = await requestJson(baseUrl, '/api/public/contact', {
      method: 'POST',
      body: {
        name: 'Recruiter Test',
        email: 'recruiter@productco.example.com',
        subject: 'Software Engineering Internship Inquiry',
        message: 'Hi Ayush, we reviewed your Zerodha-inspired trading dashboard and would love to connect.'
      }
    });
    assert.strictEqual(goodContact.status, 201, 'Valid contact submission must return 201');
    assert.strictEqual(goodContact.data.deliveryMode, 'database-persisted');
    console.log('✓ [4/9] Contact form server validation & honest DB persistence verified');
    passed++;

    // Test 5: Unauthenticated admin request rejection
    const unauthAdmin = await requestJson(baseUrl, '/api/admin/summary');
    assert.strictEqual(unauthAdmin.status, 401, 'Unauthenticated admin request must be rejected with 401');
    console.log('✓ [5/9] Protected /api/admin/* routes reject unauthenticated access');
    passed++;

    // Test 6: Admin login, HttpOnly cookie issuance, and CSRF token requirement
    const loginRes = await requestJson(baseUrl, '/api/auth/login', {
      method: 'POST',
      body: { username: 'ayush_admin', password: 'StrongPortfolioPass#2026' }
    });
    assert.strictEqual(loginRes.status, 200);
    assert.ok(loginRes.setCookie && loginRes.setCookie.includes('HttpOnly'), 'Session cookie must be HttpOnly');
    const cookieHeader = loginRes.setCookie.split(';')[0];
    const csrfToken = loginRes.data.csrfToken;
    assert.ok(csrfToken, 'Login must issue a CSRF token');

    // Attempt mutating admin request WITHOUT CSRF token -> must return 403
    const missingCsrf = await requestJson(baseUrl, '/api/admin/settings', {
      method: 'PUT',
      headers: { Cookie: cookieHeader },
      body: { siteTitle: 'Updated Title' }
    });
    assert.strictEqual(missingCsrf.status, 403, 'Mutating admin request without CSRF token must return 403');
    console.log('✓ [6/10] Admin HttpOnly session cookie & CSRF enforcement verified');
    passed++;

    // Test 7: Authenticated visitor telemetry returns the analytics summary
    const analyticsRes = await requestJson(baseUrl, '/api/admin/analytics', {
      headers: { Cookie: cookieHeader }
    });
    assert.strictEqual(analyticsRes.status, 200, 'Authenticated telemetry request must succeed');
    assert.ok(analyticsRes.data.analytics, 'Telemetry response must include analytics data');
    assert.ok(
      Number.isFinite(analyticsRes.data.analytics.totalPageViews),
      'Telemetry summary must include page view metrics'
    );
    console.log('✓ [7/10] Authenticated visitor telemetry API returns analytics data');
    passed++;

    // Regression: arbitrary client-supplied tokens must not impersonate an admin.
    const forgedTokenRes = await requestJson(baseUrl, '/api/admin/analytics', {
      headers: { Authorization: 'Bearer jwt_attacker_controlled_token' }
    });
    assert.strictEqual(forgedTokenRes.status, 401, 'Unsigned bearer tokens must be rejected');
    const forgedCsrfRes = await requestJson(baseUrl, '/api/admin/analytics', {
      headers: { 'X-CSRF-Token': 'attacker-controlled-csrf-token' }
    });
    assert.strictEqual(forgedCsrfRes.status, 401, 'CSRF headers must not authenticate a request');
    console.log('✓ [8/11] Forged admin tokens and CSRF headers are rejected');
    passed++;

    // Test 8: Full Draft -> Preview -> Publish -> Delete project lifecycle
    const createDraftRes = await requestJson(baseUrl, '/api/admin/projects', {
      method: 'POST',
      headers: { Cookie: cookieHeader, 'X-CSRF-Token': csrfToken },
      body: {
        title: 'Neural Document Indexer',
        slug: 'neural-document-indexer',
        category: 'AI & Web Engineering',
        shortDescription: 'A semantic search utility built to explore embeddings and vector similarity.',
        problemContext: 'Testing draft creation workflow.',
        approachArchitecture: 'Node.js + Python embedding script.',
        implementedFeatures: ['Cosine similarity search', 'Markdown chunking'],
        lessonsLearned: 'Chunk size impacts retrieval precision.',
        technologies: ['Python', 'Node.js', 'React.js'],
        status: 'draft'
      }
    });
    assert.strictEqual(createDraftRes.status, 201);
    const createdId = createDraftRes.data.project.id;

    // Verify still hidden from public API while in draft
    const publicWhileDraft = await requestJson(baseUrl, '/api/public/projects/neural-document-indexer');
    assert.strictEqual(publicWhileDraft.status, 404, 'Newly created draft must not be visible publicly');

    // Verify preview works for admin
    const adminPreview = await requestJson(baseUrl, `/api/admin/projects/preview/${createdId}`, {
      headers: { Cookie: cookieHeader }
    });
    assert.strictEqual(adminPreview.status, 200);
    assert.strictEqual(adminPreview.data.previewMode, true);

    // Publish the project
    const publishRes = await requestJson(baseUrl, `/api/admin/projects/${createdId}`, {
      method: 'PUT',
      headers: { Cookie: cookieHeader, 'X-CSRF-Token': csrfToken },
      body: { status: 'published' }
    });
    assert.strictEqual(publishRes.status, 200);
    assert.strictEqual(publishRes.data.project.status, 'published');

    // Now visible on public route
    const publicAfterPublish = await requestJson(baseUrl, '/api/public/projects/neural-document-indexer');
    assert.strictEqual(publicAfterPublish.status, 200, 'Published project must be visible publicly');

    // Clean up test project
    const delRes = await requestJson(baseUrl, `/api/admin/projects/${createdId}`, {
      method: 'DELETE',
      headers: { Cookie: cookieHeader, 'X-CSRF-Token': csrfToken }
    });
    assert.strictEqual(delRes.status, 200);
    console.log('✓ [9/11] Project CRUD & Draft -> Preview -> Publish workflow verified');
    passed++;

    // Test 9: Media upload validation (reject path traversal & spoofed non-image bytes)
    const traversalUpload = await requestJson(baseUrl, '/api/admin/media', {
      method: 'POST',
      headers: { Cookie: cookieHeader, 'X-CSRF-Token': csrfToken },
      body: {
        filename: '../../etc/passwd',
        mimeType: 'image/png',
        base64Data: Buffer.from('not-an-image').toString('base64')
      }
    });
    assert.strictEqual(traversalUpload.status, 400, 'Path traversal & fake MIME bytes must be rejected');
    console.log('✓ [10/11] Media upload magic-byte & path-traversal protection verified');
    passed++;

    // Test 10: Login rate limiting enforcement
    loginLimiter.reset();
    for (let i = 0; i < 5; i++) {
      await requestJson(baseUrl, '/api/auth/login', {
        method: 'POST',
        body: { username: 'ayush_admin', password: 'WrongPassword' }
      });
    }
    const rateLimitedLogin = await requestJson(baseUrl, '/api/auth/login', {
      method: 'POST',
      body: { username: 'ayush_admin', password: 'WrongPassword' }
    });
    assert.strictEqual(rateLimitedLogin.status, 429, '6th login attempt within window must return 429');
    console.log('✓ [11/13] Login brute-force rate limiting (HTTP 429) verified');
    passed++;

    // Test 12: Verify /api/portfolio/sync rejects requests missing CSRF token
    const syncNoCsrf = await requestJson(baseUrl, '/api/portfolio/sync', {
      method: 'POST',
      headers: { Cookie: cookieHeader },
      body: { state: {} }
    });
    assert.strictEqual(syncNoCsrf.status, 403, '/api/portfolio/sync without CSRF token must be rejected with 403');
    console.log('✓ [12/13] Portfolio sync CSRF protection verified');
    passed++;

    // Test 13: Social crawler user-agent receives dynamic OpenGraph meta tags
    const crawlerRes = await fetch(`${baseUrl}/projects/trading-platform-zerodha-inspired`, {
      headers: { 'User-Agent': 'Twitterbot/1.0' }
    });
    assert.strictEqual(crawlerRes.status, 200);
    const crawlerHtml = await crawlerRes.text();
    assert.ok(crawlerHtml.includes('og:title') || crawlerHtml.includes('Trading Platform'), 'Social crawler must receive OpenGraph tags');
    console.log('✓ [13/14] Social crawler OpenGraph meta tag pre-injection verified');
    passed++;

    // Test 14: Public bootstrap settings allowlist isolation (never leaks private configuration or secrets)
    store.state.settings = {
      ...store.state.settings,
      siteTitle: 'Ayush Prajapati — Portfolio',
      particlesEnabled: true,
      mongodbUri: 'mongodb+srv://admin:superSecretAtlasPass99@cluster0.mongodb.net/prod_portfolio?retryWrites=true',
      jwtSecret: 'super-sensitive-jwt-production-secret-key-32chars',
      sessionSecret: 'super-sensitive-session-secret-key',
      cloudinaryApiKey: '987654321012345',
      cloudinaryApiSecret: 'aB1cD2eF3gH4iJ5kL6mN7oP8qR9sT0',
      internalCredential: 'doNotExposeMe'
    };
    store._persist();

    const bootstrapRes = await requestJson(baseUrl, '/api/public/bootstrap');
    assert.strictEqual(bootstrapRes.status, 200);
    const publicSettings = bootstrapRes.data.settings;
    assert.ok(publicSettings, 'Bootstrap must return settings object');
    assert.strictEqual(publicSettings.siteTitle, 'Ayush Prajapati — Portfolio');
    assert.strictEqual(publicSettings.particlesEnabled, true);
    assert.strictEqual(publicSettings.mongodbUri, undefined, 'mongodbUri must never be exposed');
    assert.strictEqual(publicSettings.jwtSecret, undefined, 'jwtSecret must never be exposed');
    assert.strictEqual(publicSettings.sessionSecret, undefined, 'sessionSecret must never be exposed');
    assert.strictEqual(publicSettings.cloudinaryApiKey, undefined, 'cloudinaryApiKey must never be exposed');
    assert.strictEqual(publicSettings.cloudinaryApiSecret, undefined, 'cloudinaryApiSecret must never be exposed');
    assert.strictEqual(publicSettings.internalCredential, undefined, 'internal credentials must never be exposed');
    console.log('✓ [14/15] Public bootstrap settings allowlist strictly blocks private credentials');
    passed++;

    // Test 15: Fail-closed public settings isolation (when getPublicSettings is unavailable, never falls back to getSettings)
    const originalGetPublicSettings = store.getPublicSettings;
    try {
      store.getPublicSettings = undefined;
      const failClosedRes = await requestJson(baseUrl, '/api/public/bootstrap');
      assert.strictEqual(failClosedRes.status, 200);
      assert.ok(failClosedRes.data.settings, 'Bootstrap must return safe object');
      assert.deepStrictEqual(failClosedRes.data.settings, {}, 'Must fail closed to empty object');
      assert.strictEqual(failClosedRes.data.settings.mongodbUri, undefined, 'mongodbUri must never leak');
      assert.strictEqual(failClosedRes.data.settings.jwtSecret, undefined, 'jwtSecret must never leak');
      console.log('✓ [15/16] Fail-closed public settings isolation verified (zero fallback leakage)');
      passed++;
    } finally {
      store.getPublicSettings = originalGetPublicSettings;
    }

    // Test 16: Exception resilience in getPublicSettings (when method throws, fails closed to {} and avoids leakage)
    try {
      store.getPublicSettings = () => {
        throw new Error('Simulated internal store corruption failure');
      };
      const exceptionRes = await requestJson(baseUrl, '/api/public/bootstrap');
      assert.strictEqual(exceptionRes.status, 200);
      assert.ok(exceptionRes.data.settings, 'Bootstrap must return safe settings object');
      assert.deepStrictEqual(exceptionRes.data.settings, {}, 'Must fail closed to empty object upon thrown exception');
      assert.strictEqual(exceptionRes.data.settings.mongodbUri, undefined, 'mongodbUri must never leak');
      assert.strictEqual(exceptionRes.data.settings.jwtSecret, undefined, 'jwtSecret must never leak');
      console.log('✓ [16/18] getPublicSettings exception resilience verified (fails closed to {})');
      passed++;
    } finally {
      store.getPublicSettings = originalGetPublicSettings;
    }

    // Test 17: Published certificate predicate & fail-closed filtering
    store.state.certificates = [
      { id: 'cert-pub-1', title: 'Kubernetes Administrator', issuer: 'CNCF', status: 'published', published: true },
      { id: 'cert-verified-1', title: 'Delta Full-Stack MERN', issuer: 'Apna College', status: 'Verified', published: true },
      { id: 'cert-accredited-1', title: 'AWS Solutions Architect', issuer: 'Amazon Web Services', status: 'Accredited', published: true },
      { id: 'cert-draft-1', title: 'Draft Internal Credential', issuer: 'Secret Corp', status: 'draft', published: false },
      { id: 'cert-pending-1', title: 'Pending Review Exam', issuer: 'Testing Agency', status: 'pending' },
      { id: 'cert-in-review-1', title: 'In Review Credential', issuer: 'Testing Agency', status: 'In Review' },
      { id: 'cert-pub-false-verified', title: 'Unpublished Verified Exam', issuer: 'Academy', status: 'Verified', published: false },
      { id: 'cert-pub-false-accredited', title: 'Unpublished Accredited Exam', issuer: 'Academy', status: 'Accredited', published: false },
      { id: 'cert-unknown-status-pub-true', title: 'Unknown Status Published True', issuer: 'Academy', status: 'unknown_status', published: true },
      { id: 'cert-missing-status-pub-true', title: 'Missing Status Published True', issuer: 'Academy', published: true },
      { id: 'cert-archived-pub-true', title: 'Archived Exam Published True', issuer: 'Academy', status: 'archived', published: true },
      { id: 'cert-malformed-no-title', issuer: 'No Title Org', status: 'Verified', published: true },
      { id: 'cert-malformed-no-issuer', title: 'No Issuer Exam', status: 'Verified', published: true }
    ];

    const pubCertsRes = await requestJson(baseUrl, '/api/public/certificates');
    assert.strictEqual(pubCertsRes.status, 200);
    const pubCerts = pubCertsRes.data.certificates;

    // 1. Published canonical certificates are returned by public API
    const returnedIds = pubCerts.map(c => c.id);
    assert.ok(returnedIds.includes('cert-pub-1'), 'status: published + published: true must be accepted');
    assert.ok(returnedIds.includes('cert-verified-1'), 'status: Verified + published: true must be accepted');
    assert.ok(returnedIds.includes('cert-accredited-1'), 'status: Accredited + published: true must be accepted');

    // 2. status: unknown + published: true -> rejected
    assert.strictEqual(returnedIds.includes('cert-unknown-status-pub-true'), false, 'status: unknown + published: true must be rejected');

    // 3. missing status + published: true -> rejected
    assert.strictEqual(returnedIds.includes('cert-missing-status-pub-true'), false, 'missing status + published: true must be rejected');

    // 4. draft and pending -> rejected
    assert.strictEqual(returnedIds.includes('cert-draft-1'), false, 'draft must be rejected');
    assert.strictEqual(returnedIds.includes('cert-pending-1'), false, 'pending must be rejected');
    assert.strictEqual(returnedIds.includes('cert-in-review-1'), false, 'In Review must be rejected');
    assert.strictEqual(returnedIds.includes('cert-archived-pub-true'), false, 'archived must be rejected even with published: true');

    // 5. published: false -> rejected
    assert.strictEqual(returnedIds.includes('cert-pub-false-verified'), false, 'published: false on Verified must be rejected');
    assert.strictEqual(returnedIds.includes('cert-pub-false-accredited'), false, 'published: false on Accredited must be rejected');

    // 6. Malformed records rejected
    assert.strictEqual(returnedIds.includes('cert-malformed-no-title'), false, 'missing title must be rejected');
    assert.strictEqual(returnedIds.includes('cert-malformed-no-issuer'), false, 'missing issuer must be rejected');

    // 7. Array ordering remains unchanged
    assert.deepStrictEqual(returnedIds, ['cert-pub-1', 'cert-verified-1', 'cert-accredited-1'], 'Array ordering must remain strictly unchanged');
    console.log('✓ [17/19] Server-side published-only certificate filtering & ordering verified');
    passed++;

    // Test 18: Malformed certificate collection protection (null, undefined, {}, "invalid", [])
    const originalCerts = store.state.certificates;
    const malformedCases = [
      { name: 'null', value: null },
      { name: 'undefined', value: undefined },
      { name: '{}', value: {} },
      { name: '"invalid"', value: 'invalid' },
      { name: '[]', value: [] }
    ];

    for (const testCase of malformedCases) {
      store.state.certificates = testCase.value;

      // 1. Direct repository method invocation
      const directCerts = store.getPublicCertificates();
      assert.ok(Array.isArray(directCerts), `store.getPublicCertificates() must return an array for ${testCase.name}`);
      assert.strictEqual(directCerts.length, 0, `store.getPublicCertificates() must return [] for ${testCase.name}`);

      // 2. Public API endpoint invocation
      const apiRes = await requestJson(baseUrl, '/api/public/certificates');
      assert.strictEqual(apiRes.status, 200, `/api/public/certificates must return 200 for ${testCase.name}`);
      assert.ok(Array.isArray(apiRes.data.certificates), `/api/public/certificates must return an array for ${testCase.name}`);
      assert.strictEqual(apiRes.data.certificates.length, 0, `/api/public/certificates must return [] for ${testCase.name}`);

      // 3. Public bootstrap endpoint invocation
      const bootRes = await requestJson(baseUrl, '/api/public/bootstrap');
      assert.strictEqual(bootRes.status, 200, `/api/public/bootstrap must return 200 for ${testCase.name}`);
      assert.ok(Array.isArray(bootRes.data.certificates), `/api/public/bootstrap must return an array for ${testCase.name}`);
      assert.strictEqual(bootRes.data.certificates.length, 0, `/api/public/bootstrap must return [] for ${testCase.name}`);
    }

    // Restore original certificates for subsequent tests
    store.state.certificates = originalCerts;
    console.log('✓ [18/19] Malformed certificate collection protection (null, undefined, {}, "invalid", []) verified');
    passed++;

    // Test 19: Admin draft certificate retrieval & Bootstrap draft isolation
    // 8. Admin draft retrieval remains functional
    const adminCertsRes = await requestJson(baseUrl, '/api/admin/certificates', {
      headers: { Cookie: cookieHeader }
    });
    assert.strictEqual(adminCertsRes.status, 200);
    const adminCerts = adminCertsRes.data.certificates;
    const adminCertIds = adminCerts.map(c => c.id);
    assert.ok(adminCertIds.includes('cert-draft-1'), 'Admin must be able to retrieve draft certificates');
    assert.ok(adminCertIds.includes('cert-pending-1'), 'Admin must be able to retrieve pending certificates');
    assert.ok(adminCertIds.includes('cert-pub-false-verified'), 'Admin must be able to retrieve unpublished certificates');

    // Admin edit draft certificate
    const editDraftRes = await requestJson(baseUrl, '/api/admin/certificates', {
      method: 'POST',
      headers: {
        'Cookie': cookieHeader,
        'X-CSRF-Token': csrfToken
      },
      body: {
        id: 'cert-draft-1',
        title: 'Draft Internal Credential (Admin Revised)',
        issuer: 'Secret Corp',
        status: 'draft',
        published: false
      }
    });
    assert.strictEqual(editDraftRes.status, 200);
    const updatedDraft = store.state.certificates.find(c => c.id === 'cert-draft-1');
    assert.strictEqual(updatedDraft.title, 'Draft Internal Credential (Admin Revised)', 'Admin must be able to edit draft certificates');

    // 9. Bootstrap endpoint does not leak draft certificate records
    const bootstrapCertCheckRes = await requestJson(baseUrl, '/api/public/bootstrap');
    assert.strictEqual(bootstrapCertCheckRes.status, 200);
    const bootstrapCertIds = (bootstrapCertCheckRes.data.certificates || []).map(c => c.id);
    assert.strictEqual(bootstrapCertIds.includes('cert-draft-1'), false, 'Bootstrap must not leak draft certificates');
    assert.strictEqual(bootstrapCertIds.includes('cert-pending-1'), false, 'Bootstrap must not leak pending certificates');
    assert.deepStrictEqual(bootstrapCertIds, ['cert-pub-1', 'cert-verified-1', 'cert-accredited-1'], 'Bootstrap must contain only published certificates in exact order');
    console.log('✓ [19/20] Admin draft certificate retrieval/editing & Bootstrap draft isolation verified');
    passed++;

    // Test 20: Backend Settings Validation (API-VAL-03)
    // 20.1: Valid 3-digit hex accepted
    const valid3HexRes = await requestJson(baseUrl, '/api/admin/settings', {
      method: 'PUT',
      headers: { Cookie: cookieHeader, 'X-CSRF-Token': csrfToken },
      body: { accentColor: '#abc' }
    });
    assert.strictEqual(valid3HexRes.status, 200, 'Valid 3-digit hex #abc must be accepted');
    assert.strictEqual(valid3HexRes.data.settings.accentColor, '#abc');

    // 20.2: Valid 6-digit hex accepted
    const valid6HexRes = await requestJson(baseUrl, '/api/admin/settings', {
      method: 'PUT',
      headers: { Cookie: cookieHeader, 'X-CSRF-Token': csrfToken },
      body: { accentColor: '#06b6d4', bgBase: '#05070f', bgSurface: '#0f1422' }
    });
    assert.strictEqual(valid6HexRes.status, 200, 'Valid 6-digit hex must be accepted');
    assert.strictEqual(valid6HexRes.data.settings.accentColor, '#06b6d4');

    // 20.3: Invalid hex rejected (e.g. 'red', '#12345', '#1234567')
    const invalidHexRes = await requestJson(baseUrl, '/api/admin/settings', {
      method: 'PUT',
      headers: { Cookie: cookieHeader, 'X-CSRF-Token': csrfToken },
      body: { accentColor: 'invalid-red' }
    });
    assert.strictEqual(invalidHexRes.status, 400, 'Invalid hex color must return 400');
    assert.ok(invalidHexRes.data.error.includes('hex color'), 'Error message must specify hex color failure');

    const invalidHex5Res = await requestJson(baseUrl, '/api/admin/settings', {
      method: 'PUT',
      headers: { Cookie: cookieHeader, 'X-CSRF-Token': csrfToken },
      body: { bgBase: '#12345' }
    });
    assert.strictEqual(invalidHex5Res.status, 400, '5-digit hex must return 400');

    // 20.4: Missing optional values (omitted or empty) accepted without resetting other settings
    const missingOptionalRes = await requestJson(baseUrl, '/api/admin/settings', {
      method: 'PUT',
      headers: { Cookie: cookieHeader, 'X-CSRF-Token': csrfToken },
      body: { siteTitle: 'Title Only Update' }
    });
    assert.strictEqual(missingOptionalRes.status, 200, 'Missing optional settings must be safely preserved');
    assert.strictEqual(missingOptionalRes.data.settings.siteTitle, 'Title Only Update');
    assert.strictEqual(missingOptionalRes.data.settings.accentColor, '#06b6d4', 'Previous accentColor must be retained');

    // 20.5: Valid HTTPS URL accepted
    const validUrlRes = await requestJson(baseUrl, '/api/admin/settings', {
      method: 'PUT',
      headers: { Cookie: cookieHeader, 'X-CSRF-Token': csrfToken },
      body: { canonicalUrl: 'https://ayushprajapati.dev', ogImage: '/og-image.png' }
    });
    assert.strictEqual(validUrlRes.status, 200, 'Valid HTTPS canonical URL and relative ogImage must be accepted');

    // 20.6: Invalid URL rejected
    const invalidUrlRes = await requestJson(baseUrl, '/api/admin/settings', {
      method: 'PUT',
      headers: { Cookie: cookieHeader, 'X-CSRF-Token': csrfToken },
      body: { canonicalUrl: 'not-a-valid-url' }
    });
    assert.strictEqual(invalidUrlRes.status, 400, 'Malformed canonicalUrl must return 400');

    // 20.7: Unsupported protocol rejected (javascript:, data:)
    const jsProtocolRes = await requestJson(baseUrl, '/api/admin/settings', {
      method: 'PUT',
      headers: { Cookie: cookieHeader, 'X-CSRF-Token': csrfToken },
      body: { canonicalUrl: 'javascript:alert(1)' }
    });
    assert.strictEqual(jsProtocolRes.status, 400, 'javascript: URL protocol must return 400');

    const ogJsProtocolRes = await requestJson(baseUrl, '/api/admin/settings', {
      method: 'PUT',
      headers: { Cookie: cookieHeader, 'X-CSRF-Token': csrfToken },
      body: { ogImage: 'javascript:alert(2)' }
    });
    assert.strictEqual(ogJsProtocolRes.status, 400, 'javascript: in ogImage must return 400');

    // 20.8: Arbitrary field injection discarded
    const arbitraryRes = await requestJson(baseUrl, '/api/admin/settings', {
      method: 'PUT',
      headers: { Cookie: cookieHeader, 'X-CSRF-Token': csrfToken },
      body: { evilInjectedField: 'dangerous_payload', internalSecretToken: 'leak_me' }
    });
    assert.strictEqual(arbitraryRes.status, 200);
    assert.strictEqual(arbitraryRes.data.settings.evilInjectedField, undefined, 'Arbitrary fields must be discarded');
    assert.strictEqual(arbitraryRes.data.settings.internalSecretToken, undefined, 'Arbitrary secret fields must be discarded');

    // 20.9: Unauthenticated settings request rejected
    const unauthSettingsRes = await requestJson(baseUrl, '/api/admin/settings', {
      method: 'PUT',
      body: { siteTitle: 'Hacked' }
    });
    assert.strictEqual(unauthSettingsRes.status, 401, 'Unauthenticated settings mutation must return 401');

    // 20.10: Invalid CSRF request rejected
    const invalidCsrfRes = await requestJson(baseUrl, '/api/admin/settings', {
      method: 'PUT',
      headers: { Cookie: cookieHeader, 'X-CSRF-Token': 'attacker_fake_csrf_token' },
      body: { siteTitle: 'CSRF Hacked' }
    });
    assert.strictEqual(invalidCsrfRes.status, 403, 'Invalid CSRF header must return 403');

    console.log('✓ [20/23] Backend settings validation & security guards verified (API-VAL-03)');
    passed++;

    // Test 21: Public Ask Ayush AI (question + message + projectSlug + CGPA/skills live RAG fallback)
    const askProjRes = await requestJson(baseUrl, '/api/public/ask-ai', {
      method: 'POST',
      body: { question: 'Explain its database architecture', projectSlug: 'airbnb-clone' }
    });
    assert.strictEqual(askProjRes.status, 200);
    assert.strictEqual(askProjRes.data.success, true);
    assert.ok(askProjRes.data.answer && askProjRes.data.reply, 'Must return both answer and reply');
    assert.strictEqual(askProjRes.data.source, 'fallback');

    const askLegacyFieldRes = await requestJson(baseUrl, '/api/public/ask-ai', {
      method: 'POST',
      body: { message: 'What is his academic CGPA and college?' }
    });
    assert.strictEqual(askLegacyFieldRes.status, 200);
    assert.ok(/8\.42|SISTec/i.test(askLegacyFieldRes.data.answer), 'Must answer academic/CGPA queries from profile context');
    assert.strictEqual(askLegacyFieldRes.data.answer.includes('undefined'), false, 'Academic answer must never include undefined');
    console.log('✓ [21/23] Public Ask Ayush AI hybrid RAG & compatibility verified');
    passed++;

    // Test 22: Public Contact AI Polish validation & draft generation
    const badPolishRes = await requestJson(baseUrl, '/api/public/ai/contact-polish', {
      method: 'POST',
      body: { notes: 'hi' }
    });
    assert.strictEqual(badPolishRes.status, 400, 'Short notes must return 400');

    const goodPolishRes = await requestJson(baseUrl, '/api/public/ai/contact-polish', {
      method: 'POST',
      body: { notes: 'need full stack mern intern remote 3 months', name: 'Recruiter' }
    });
    assert.strictEqual(goodPolishRes.status, 200);
    assert.ok(goodPolishRes.data.polishedSubject && goodPolishRes.data.polishedMessage.includes('Ayush'));
    console.log('✓ [22/23] Public Contact AI draft polish & validation verified');
    passed++;

    // Test 23: Admin AI Studio status, auth/CSRF guards, action validation & Gemini JSON parser
    const unauthAiRes = await requestJson(baseUrl, '/api/admin/ai/assist', {
      method: 'POST',
      body: { action: 'seo_generate', payload: {} }
    });
    assert.strictEqual(unauthAiRes.status, 401, 'Unauthenticated admin AI call must return 401');

    const csrfAiRes = await requestJson(baseUrl, '/api/admin/ai/assist', {
      method: 'POST',
      headers: { Cookie: cookieHeader, 'X-CSRF-Token': 'bad_csrf' },
      body: { action: 'seo_generate', payload: {} }
    });
    assert.strictEqual(csrfAiRes.status, 403, 'Forged CSRF on admin AI must return 403');

    const aiStatusRes = await requestJson(baseUrl, '/api/admin/ai/status', {
      headers: { Cookie: cookieHeader }
    });
    assert.strictEqual(aiStatusRes.status, 200);
    assert.strictEqual(aiStatusRes.data.aiConfigured, false);
    assert.strictEqual(aiStatusRes.data.mode, 'local-fallback');

    const badActionRes = await requestJson(baseUrl, '/api/admin/ai/assist', {
      method: 'POST',
      headers: { Cookie: cookieHeader, 'X-CSRF-Token': csrfToken },
      body: { action: 'unknown_ai_op', payload: {} }
    });
    assert.strictEqual(badActionRes.status, 400, 'Unsupported AI action must return 400');

    const bioPolishRes = await requestJson(baseUrl, '/api/admin/ai/assist', {
      method: 'POST',
      headers: { Cookie: cookieHeader, 'X-CSRF-Token': csrfToken },
      body: {
        action: 'profile_bio_polish',
        payload: { text: 'Word '.repeat(120), tone: 'executive' }
      }
    });
    assert.strictEqual(bioPolishRes.status, 200);
    assert.ok(bioPolishRes.data.polishedText.length <= 300, 'Bio polish must strictly obey 300 char limit');

    const actionsToVerify = [
      ['milestone_categorize', { title: 'Won College Hackathon' }],
      ['milestone_description', { title: 'Built Distributed Cache', tags: ['React', 'Node.js'] }],
      ['milestone_summary', { html: '<p>Built scalable REST API platform cleanly.</p>' }],
      ['milestone_grammar', { html: '<p>i built app cleanly .</p>' }],
      ['milestone_tags', { title: 'React MongoDB App', html: '<p>Built REST API</p>' }],
      ['project_autofill', { title: 'Realtime Chat', category: 'Full-Stack Web App' }],
      ['hero_copy', {}],
      ['message_assist', { name: 'HR Team', subject: 'MERN Intern Opening', message: 'Are you available for interview?' }],
      ['seo_generate', {}],
      ['certificate_extract', { title: 'Delta Full Stack Web Development', issuer: 'Apna College' }],
      ['voice_intent', { transcript: 'open seo settings' }],
      ['analytics_insights', { metrics: { totalPageViews: 42, totalChatQueries: 5, topPages: [] } }]
    ];
    for (const [actionName, payload] of actionsToVerify) {
      const actionRes = await requestJson(baseUrl, '/api/admin/ai/assist', {
        method: 'POST',
        headers: { Cookie: cookieHeader, 'X-CSRF-Token': csrfToken },
        body: { action: actionName, payload }
      });
      assert.strictEqual(actionRes.status, 200, `AI action ${actionName} failed with status ${actionRes.status}`);
      assert.strictEqual(actionRes.data.success, true);
    }

    const parsedFenced = extractJsonObject('```json\n{"answer":"OK","followUps":[]}\n```');
    assert.strictEqual(parsedFenced?.answer, 'OK', 'extractJsonObject must strip markdown fences');

    console.log('✓ [23/24] Admin AI Studio endpoints, security guards, all 13 actions & parser verified');
    passed++;

    // Test 24: Cloudinary folder routing (argon-portfolio/profile & projects), placeholder guard & PDF media validation
    assert.strictEqual(resolveCloudinaryFolder('profile'), 'argon-portfolio/profile');
    assert.strictEqual(resolveCloudinaryFolder('hero_portrait'), 'argon-portfolio/profile');
    assert.strictEqual(resolveCloudinaryFolder('resume'), 'argon-portfolio/profile');
    assert.strictEqual(resolveCloudinaryFolder('projects'), 'argon-portfolio/projects');
    assert.strictEqual(resolveCloudinaryFolder('project_thumb'), 'argon-portfolio/projects');
    assert.strictEqual(resolveCloudinaryFolder('certificates'), 'argon-portfolio/certificates');
    assert.strictEqual(resolveCloudinaryFolder('milestones'), 'argon-portfolio/milestones');
    assert.strictEqual(resolveCloudinaryFolder('unknown'), 'argon-portfolio');
    assert.strictEqual(isCloudinaryConfigured({ cloudinaryCloudName: 'your_cloud_name', cloudinaryApiKey: 'k', cloudinaryApiSecret: 's' }), false);
    assert.strictEqual(isCloudinaryConfigured({ cloudinaryCloudName: 'drbehqnnv', cloudinaryApiKey: 'k', cloudinaryApiSecret: 's' }), true);

    const fakePdfRes = await requestJson(baseUrl, '/api/admin/media', {
      method: 'POST',
      headers: { Cookie: cookieHeader, 'X-CSRF-Token': csrfToken },
      body: {
        filename: 'spoof.pdf',
        mimeType: 'application/pdf',
        role: 'resume',
        base64Data: 'data:application/pdf;base64,' + Buffer.from('not-a-real-pdf').toString('base64')
      }
    });
    assert.strictEqual(fakePdfRes.status, 400, 'Spoofed non-PDF payload must be rejected');

    const validPdfRes = await requestJson(baseUrl, '/api/admin/media', {
      method: 'POST',
      headers: { Cookie: cookieHeader, 'X-CSRF-Token': csrfToken },
      body: {
        filename: 'Ayush_Resume.pdf',
        mimeType: 'application/pdf',
        role: 'resume',
        base64Data: 'data:application/pdf;base64,' + Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n').toString('base64')
      }
    });
    assert.strictEqual(validPdfRes.status, 201, 'Valid PDF upload must succeed');
    assert.strictEqual(validPdfRes.data.cloudinaryAssetFolder, 'argon-portfolio/profile');
    assert.ok(validPdfRes.data.media?.url?.endsWith('.pdf'));

    const tinyPngBase64 = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
    const projectPngRes = await requestJson(baseUrl, '/api/admin/media', {
      method: 'POST',
      headers: { Cookie: cookieHeader, 'X-CSRF-Token': csrfToken },
      body: {
        filename: 'cover.png',
        mimeType: 'image/png',
        role: 'projects',
        base64Data: tinyPngBase64
      }
    });
    assert.strictEqual(projectPngRes.status, 201, 'Valid PNG project upload must succeed');
    assert.strictEqual(projectPngRes.data.cloudinaryAssetFolder, 'argon-portfolio/projects');

    console.log('✓ [24/24] Cloudinary folder routing, placeholder guard & PDF/image media upload verified');
    passed++;

    // Test 25: Admin bootstrap isolation, uiLabels sync, resume->resumes sync & non-destructive base64 persistence
    const unauthAdminBoot = await requestJson(baseUrl, '/api/admin/bootstrap');
    assert.strictEqual(unauthAdminBoot.status, 401, 'Unauthenticated /api/admin/bootstrap must return 401');

    const authAdminBoot = await requestJson(baseUrl, '/api/admin/bootstrap', {
      headers: { Cookie: cookieHeader }
    });
    assert.strictEqual(authAdminBoot.status, 200);
    assert.ok(Array.isArray(authAdminBoot.data.projects), 'Admin bootstrap must return full projects array');
    assert.ok(Array.isArray(authAdminBoot.data.messages), 'Admin bootstrap must return messages array');

    const syncRes = await requestJson(baseUrl, '/api/portfolio/sync', {
      method: 'POST',
      headers: { Cookie: cookieHeader, 'X-CSRF-Token': csrfToken },
      body: {
        uiLabels: {
          homeProjectsHeading: 'Custom Engineered Systems',
          homeCertificatesHeading: 'Accredited Honours'
        },
        projects: [
          ...store.getAllProjectsAdmin(),
          {
            id: 'proj-base64-test',
            title: 'Base64 Thumbnail Persist Test',
            slug: 'base64-thumb-persist-test',
            category: 'Full-Stack Web App',
            shortDescription: 'Testing non-destructive base64 upload saving',
            technologies: ['React', 'Node.js'],
            thumbnailUrl: tinyPngBase64,
            githubUrl: 'https://github.com/ayushprajapati9669-dev',
            liveDemoUrl: '',
            status: 'published',
            displayOrder: 99
          }
        ]
      }
    });
    assert.strictEqual(syncRes.status, 200);
    const savedBase64Proj = syncRes.data.state?.projects?.find((p) => p.id === 'proj-base64-test');
    assert.ok(savedBase64Proj && savedBase64Proj.thumbnailUrl.startsWith('/uploads/project_thumb_'), 'Base64 thumbnailUrl must persist to /uploads/');
    assert.notStrictEqual(savedBase64Proj.thumbnailUrl, '/images/airbnb-clone-preview.jpg');

    const resumeSyncRes = await requestJson(baseUrl, '/api/admin/profile', {
      method: 'PUT',
      headers: { Cookie: cookieHeader, 'X-CSRF-Token': csrfToken },
      body: { resumeUrl: 'https://cdn.example.com/updated-resume-v2.pdf' }
    });
    assert.strictEqual(resumeSyncRes.status, 200);

    const publicBootAfter = await requestJson(baseUrl, '/api/public/bootstrap');
    assert.strictEqual(publicBootAfter.status, 200);
    assert.strictEqual(publicBootAfter.data.uiLabels?.homeProjectsHeading, 'Custom Engineered Systems');
    assert.strictEqual(publicBootAfter.data.uiLabels?.homeCertificatesHeading, 'Accredited Honours');
    assert.strictEqual(publicBootAfter.data.profile?.resumeUrl, 'https://cdn.example.com/updated-resume-v2.pdf');
    assert.strictEqual(publicBootAfter.data.resumes?.[0]?.fileUrl, 'https://cdn.example.com/updated-resume-v2.pdf');

    // Verify store constructor reload never overwrites base64 thumbnails with stock images
    const StoreCtor = store.constructor;
    const rawSaved = JSON.parse(fs.readFileSync(TEST_DB_PATH, 'utf8'));
    rawSaved.projects[0].thumbnailUrl = tinyPngBase64;
    fs.writeFileSync(TEST_DB_PATH, JSON.stringify(rawSaved, null, 2));
    const reloadedStore = new StoreCtor(TEST_DB_PATH, TEST_UPLOADS_DIR);
    assert.ok(reloadedStore.state.projects[0].thumbnailUrl.startsWith('/uploads/project_thumb_'), 'Store reload must save base64 thumbnail to /uploads/ instead of overwriting with stock URL');

    console.log('✓ [25/25] Admin bootstrap, uiLabels sync, resume array sync & base64 non-overwrite verified');
    passed++;

    // Test 26: Private adminWorkspace persistence & isolation + profile email/phone synchronization
    const wsPayload = {
      adminWorkspace: {
        milestoneTrash: [{ id: 'm-trash-1', title: 'Archived Milestone', deletedAt: 1700000000000 }],
        milestoneActivityLogs: [{ id: 101, action: 'Delete', details: 'Moved item', time: '10:00', device: 'Test' }],
        milestoneTemplates: [{ id: 'tmpl-1', isCustom: true, name: 'Hackathon Template', title: 'Hackathon Win' }],
        heroMediaLibrary: ['/uploads/custom-portrait.png']
      }
    };
    const saveWsRes = await requestJson(baseUrl, '/api/admin/settings', {
      method: 'PUT',
      headers: { Cookie: cookieHeader, 'X-CSRF-Token': csrfToken },
      body: wsPayload
    });
    assert.strictEqual(saveWsRes.status, 200);
    assert.strictEqual(saveWsRes.data.settings?.adminWorkspace?.milestoneTrash?.[0]?.id, 'm-trash-1');

    const adminBootWs = await requestJson(baseUrl, '/api/admin/bootstrap', {
      headers: { Cookie: cookieHeader }
    });
    assert.strictEqual(adminBootWs.status, 200);
    assert.strictEqual(adminBootWs.data.settings?.adminWorkspace?.milestoneTrash?.length, 1);
    assert.strictEqual(adminBootWs.data.settings?.adminWorkspace?.milestoneActivityLogs?.length, 1);
    assert.strictEqual(adminBootWs.data.settings?.adminWorkspace?.milestoneTemplates?.length, 1);
    assert.strictEqual(adminBootWs.data.settings?.adminWorkspace?.heroMediaLibrary?.[0], '/uploads/custom-portrait.png');

    const pubBootIsolation = await requestJson(baseUrl, '/api/public/bootstrap');
    const pubSettingsIsolation = await requestJson(baseUrl, '/api/public/settings');
    assert.strictEqual(pubBootIsolation.status, 200);
    assert.strictEqual(pubSettingsIsolation.status, 200);
    assert.strictEqual(pubBootIsolation.data.settings?.adminWorkspace, undefined, 'Public bootstrap must NOT leak adminWorkspace');
    assert.strictEqual(pubSettingsIsolation.data.settings?.adminWorkspace, undefined, 'Public settings must NOT leak adminWorkspace');

    const profileContactRes = await requestJson(baseUrl, '/api/admin/profile', {
      method: 'PUT',
      headers: { Cookie: cookieHeader, 'X-CSRF-Token': csrfToken },
      body: { email: 'consolidated@example.dev', phone: '(+91) 9000011111' }
    });
    assert.strictEqual(profileContactRes.status, 200);

    const pubAfterContact = await requestJson(baseUrl, '/api/public/settings');
    assert.strictEqual(pubAfterContact.data.settings?.contactEmail, 'consolidated@example.dev');
    assert.strictEqual(pubAfterContact.data.settings?.contactPhone, '(+91) 9000011111');

    console.log('✓ [26/27] Private adminWorkspace DB persistence/isolation & canonical contact sync verified');
    passed++;

    // Test 27: Display Name & Phone synchronization, obsolete field stripping & non-overwrite safety
    store.state.profile.footerTagline = 'Legacy Tagline';
    store.state.profile.headerSubtitle = 'Legacy Subtitle';
    store.state.profile.heroDescription = 'Legacy Intro';
    store.state.profile.headline = 'From blank screen to live product. That’s Ayush Prajapat';
    store.state.profile.supportingHeadline = 'From blank screen to live product. That’s Ayush Prajapat';
    store.state.profile.education = {
      degree: 'B.Tech in Computer Science & Engineering (CSE)',
      college: 'SISTec, Bhopal',
      cgpa: '8.42',
      stage: 'Legacy Stage'
    };
    store.state.settings.siteName = 'Ayush Prajapati';
    store.state.settings.contactNote = 'Messages submitted through the contact form are validated on the server and persisted directly to the portfolio database for review in the Admin CMS.';
    store.state.settings.copyrightText = '© 2026 Ayush Prajapati. All rights reserved.';
    store.state.uiLabels = { ...(store.state.uiLabels || {}), homeBannerSubtext: 'Available for custom legacy roles.' };
    store._persist();

    // Verify reload safely strips obsolete fields without deleting valid profile data
    const reloadedCleanStore = new StoreCtor(TEST_DB_PATH, TEST_UPLOADS_DIR);
    assert.strictEqual(reloadedCleanStore.state.profile.footerTagline, undefined, 'Obsolete footerTagline must be stripped on load');
    assert.strictEqual(reloadedCleanStore.state.profile.headerSubtitle, undefined, 'Obsolete headerSubtitle must be stripped on load');
    assert.strictEqual(reloadedCleanStore.state.profile.heroDescription, undefined, 'Obsolete heroDescription must be stripped on load');
    assert.strictEqual(reloadedCleanStore.state.profile.education.stage, undefined, 'Obsolete education.stage must be stripped on load');
    assert.strictEqual(reloadedCleanStore.state.profile.headline, 'From blank screen to live product.', 'Legacy trailing That’s <name> must be stripped from headline');
    assert.strictEqual(reloadedCleanStore.state.profile.supportingHeadline, 'From blank screen to live product.', 'Legacy trailing That’s <name> must be stripped from supportingHeadline');
    assert.strictEqual(reloadedCleanStore.state.uiLabels.homeBannerSubtext, undefined, 'Obsolete homeBannerSubtext must be stripped unconditionally on load');
    assert.strictEqual(reloadedCleanStore.state.settings.contactNote, '', 'Obsolete internal contactNote must be stripped on load');
    assert.strictEqual(reloadedCleanStore.state.profile.education.degree, 'B.Tech in Computer Science & Engineering (CSE)', 'Valid education fields must be preserved');

    // Update displayName & phone via PUT /api/admin/profile (with obsolete keys injected -> must ignore/strip)
    const putProfileRes = await requestJson(baseUrl, '/api/admin/profile', {
      method: 'PUT',
      headers: { Cookie: cookieHeader, 'X-CSRF-Token': csrfToken },
      body: {
        displayName: 'Test Sync Name',
        phone: '+91 9876543210',
        footerTagline: 'Should Be Stripped',
        headerSubtitle: 'Should Be Stripped',
        heroDescription: 'Should Be Stripped',
        education: { cgpa: '9.10', stage: 'Should Be Stripped' }
      }
    });
    assert.strictEqual(putProfileRes.status, 200);
    assert.strictEqual(putProfileRes.data.profile.displayName, 'Test Sync Name');
    assert.strictEqual(putProfileRes.data.profile.name, 'Test Sync Name');
    assert.strictEqual(putProfileRes.data.profile.phone, '+91 9876543210');
    assert.strictEqual(putProfileRes.data.profile.education.cgpa, '9.10');
    assert.strictEqual(putProfileRes.data.profile.education.degree, 'B.Tech in Computer Science & Engineering (CSE)', 'Partial education update must preserve degree');
    assert.strictEqual(putProfileRes.data.profile.footerTagline, undefined);
    assert.strictEqual(putProfileRes.data.profile.headerSubtitle, undefined);
    assert.strictEqual(putProfileRes.data.profile.heroDescription, undefined);
    assert.strictEqual(putProfileRes.data.profile.education.stage, undefined);

    const bootAfterPut = await requestJson(baseUrl, '/api/public/bootstrap');
    assert.strictEqual(bootAfterPut.status, 200);
    assert.strictEqual(bootAfterPut.data.profile.displayName, 'Test Sync Name');
    assert.strictEqual(bootAfterPut.data.profile.name, 'Test Sync Name');
    assert.strictEqual(bootAfterPut.data.profile.phone, '+91 9876543210');
    assert.strictEqual(bootAfterPut.data.settings.siteName, 'Test Sync Name');
    assert.strictEqual(bootAfterPut.data.settings.contactPhone, '+91 9876543210');
    assert.strictEqual(bootAfterPut.data.settings.copyrightText, '© 2026 Test Sync Name. All rights reserved.');

    // Sync with stale settings phone & untrimmed displayName + obsolete uiLabels -> profile update must win cleanly
    const syncOverrideCheck = await requestJson(baseUrl, '/api/portfolio/sync', {
      method: 'POST',
      headers: { Cookie: cookieHeader, 'X-CSRF-Token': csrfToken },
      body: {
        profile: {
          ...bootAfterPut.data.profile,
          displayName: '  Synced Name Two  ',
          name: 'Test Sync Name',
          phone: '  (+91) 9111222333  '
        },
        settings: {
          ...bootAfterPut.data.settings
        },
        uiLabels: {
          ...bootAfterPut.data.uiLabels,
          homeBannerSubtext: 'Should also be stripped'
        }
      }
    });
    assert.strictEqual(syncOverrideCheck.status, 200);
    assert.strictEqual(syncOverrideCheck.data.state.profile.displayName, 'Synced Name Two');
    assert.strictEqual(syncOverrideCheck.data.state.profile.name, 'Synced Name Two');
    assert.strictEqual(syncOverrideCheck.data.state.settings.siteName, 'Synced Name Two');
    assert.strictEqual(syncOverrideCheck.data.state.settings.copyrightText, '© 2026 Synced Name Two. All rights reserved.');
    assert.strictEqual(syncOverrideCheck.data.state.settings.contactPhone, '(+91) 9111222333');
    assert.strictEqual(syncOverrideCheck.data.state.uiLabels.homeBannerSubtext, undefined);
    assert.strictEqual(syncOverrideCheck.data.state.profile.education.degree, 'B.Tech in Computer Science & Engineering (CSE)');

    // Second sequential rename via PUT /api/admin/profile verifies chained copyright & siteName sync
    const secondPutRes = await requestJson(baseUrl, '/api/admin/profile', {
      method: 'PUT',
      headers: { Cookie: cookieHeader, 'X-CSRF-Token': csrfToken },
      body: { displayName: 'Third Sync Name' }
    });
    assert.strictEqual(secondPutRes.status, 200);
    const bootAfterSecondPut = await requestJson(baseUrl, '/api/public/bootstrap');
    assert.strictEqual(bootAfterSecondPut.data.profile.displayName, 'Third Sync Name');
    assert.strictEqual(bootAfterSecondPut.data.profile.name, 'Third Sync Name');
    assert.strictEqual(bootAfterSecondPut.data.settings.siteName, 'Third Sync Name');
    assert.strictEqual(bootAfterSecondPut.data.settings.copyrightText, '© 2026 Third Sync Name. All rights reserved.');
    assert.strictEqual(bootAfterSecondPut.data.profile.phone, '(+91) 9111222333', 'Phone must remain intact when only displayName is updated');

    console.log('✓ [27/27] Display Name & Phone sync, obsolete field stripping & non-overwrite safety verified');
    passed++;

    // Test 28: Authentic Visitor Telemetry, isolation, parsing & CSRF-protected reset
    const unauthResetRes = await requestJson(baseUrl, '/api/admin/analytics/reset', {
      method: 'POST',
      headers: { Cookie: cookieHeader }
    });
    assert.strictEqual(unauthResetRes.status, 403, 'Analytics reset without CSRF token must be rejected');

    const resetAnalyticsRes = await requestJson(baseUrl, '/api/admin/analytics/reset', {
      method: 'POST',
      headers: { Cookie: cookieHeader, 'X-CSRF-Token': csrfToken }
    });
    assert.strictEqual(resetAnalyticsRes.status, 200);
    assert.strictEqual(resetAnalyticsRes.data.analytics.totalPageViews, 0);
    assert.strictEqual(resetAnalyticsRes.data.analytics.uniqueVisitors, 0);
    assert.strictEqual(resetAnalyticsRes.data.analytics.resumeDownloads, 0);
    assert.strictEqual(resetAnalyticsRes.data.analytics.cliLaunches, 0);
    assert.strictEqual(resetAnalyticsRes.data.analytics.visitorHashes, undefined);

    // Admin & login routes must never be tracked
    const ignoredAdminEv = await requestJson(baseUrl, '/api/public/telemetry', {
      method: 'POST',
      body: { type: 'page_view', path: '/admin', title: 'Admin CMS', visitorId: 'v-admin-route-1234' }
    });
    assert.strictEqual(ignoredAdminEv.status, 200);
    assert.strictEqual(ignoredAdminEv.data.event.ignored, true);

    const ignoredLoginEv = await requestJson(baseUrl, '/api/public/telemetry', {
      method: 'POST',
      body: { type: 'page_view', path: '/login', title: 'Login', visitorId: 'v-login-route-1234' }
    });
    assert.strictEqual(ignoredLoginEv.data.event.ignored, true);

    // Mobile Safari visitor from LinkedIn with CDN country/city headers
    const mobilePageRes = await requestJson(baseUrl, '/api/public/telemetry', {
      method: 'POST',
      headers: {
        'User-Agent':
          'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
        'cf-ipcountry': 'IN',
        'x-vercel-ip-city': 'Bhopal'
      },
      body: {
        type: 'page_view',
        path: '/',
        title: 'Home',
        referrer: 'https://www.linkedin.com/in/recruiter',
        visitorId: 'visitor-alpha-123456'
      }
    });
    assert.strictEqual(mobilePageRes.status, 200);
    assert.strictEqual(mobilePageRes.data.event.country, 'India');
    assert.strictEqual(mobilePageRes.data.event.city, 'Bhopal');

    // Second internal navigation by same visitor must not add duplicate uniqueVisitor or Direct referrer
    await requestJson(baseUrl, '/api/public/telemetry', {
      method: 'POST',
      headers: {
        'User-Agent':
          'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1'
      },
      body: {
        type: 'page_view',
        path: '/about',
        title: 'About',
        referrer: '',
        visitorId: 'visitor-alpha-123456'
      }
    });

    // Action events (resume download + cli launch) must NOT inflate totalPageViews
    await requestJson(baseUrl, '/api/public/telemetry', {
      method: 'POST',
      body: {
        type: 'resume_download',
        path: '/resume',
        title: 'Resume PDF',
        visitorId: 'visitor-alpha-123456'
      }
    });
    await requestJson(baseUrl, '/api/public/telemetry', {
      method: 'POST',
      body: {
        type: 'cli_launch',
        path: '/',
        title: 'Terminal CLI Opened',
        visitorId: 'visitor-alpha-123456'
      }
    });

    // Project view validates slug against published catalog and ignores nonexistent 404 slugs
    const publicProjects = store.getPublicProjects();
    const firstSlug = publicProjects[0]?.slug;
    assert.ok(firstSlug, 'Expected at least one published project for telemetry validation');

    await requestJson(baseUrl, '/api/public/telemetry', {
      method: 'POST',
      body: {
        type: 'project_view',
        path: `/projects/${firstSlug}`,
        title: 'Stale Client Title',
        visitorId: 'visitor-beta-987654'
      }
    });
    const fakeProjEv = await requestJson(baseUrl, '/api/public/telemetry', {
      method: 'POST',
      body: {
        type: 'project_view',
        path: '/projects/non-existent-project-slug',
        title: 'Not Found',
        visitorId: 'visitor-beta-987654'
      }
    });
    assert.strictEqual(fakeProjEv.data.event.ignored, true);

    const liveAnalyticsRes = await requestJson(baseUrl, '/api/admin/analytics', {
      headers: { Cookie: cookieHeader }
    });
    assert.strictEqual(liveAnalyticsRes.status, 200);
    const live = liveAnalyticsRes.data.analytics;
    assert.strictEqual(live.totalPageViews, 3, 'Expected 2 public pageviews + 1 valid project view (actions excluded)');
    assert.strictEqual(live.uniqueVisitors, 2, 'Expected 2 deduplicated unique visitors');
    assert.strictEqual(live.resumeDownloads, 1);
    assert.strictEqual(live.cliLaunches, 1);
    assert.strictEqual(live.devices.mobile, 2);
    assert.strictEqual(live.browsers.Safari, 2);
    assert.strictEqual(live.referrers.LinkedIn, 1);
    assert.strictEqual(live.referrers['Direct / URL'], undefined);
    assert.ok(live.topProjects[firstSlug], 'Published project must appear in topProjects');
    assert.strictEqual(live.topProjects[firstSlug].title, publicProjects[0].title, 'Project title must come from server store');
    assert.strictEqual(live.topProjects['non-existent-project-slug'], undefined);
    assert.strictEqual(live.visitorHashes, undefined, 'visitorHashes must never be exposed in API summary');

    console.log('✓ [28/28] Authentic Visitor Telemetry, route exclusion, UA/geo parsing & reset verified');
    passed++;

    // Test 29: Case Study end-to-end persistence, galleryImages validation, AI Case Study draft & Ask AI RAG fallback
    const badGalleryProjRes = await requestJson(baseUrl, '/api/admin/projects', {
      method: 'POST',
      headers: { Cookie: cookieHeader, 'X-CSRF-Token': csrfToken },
      body: {
        title: 'Invalid Gallery Limit Test',
        slug: 'invalid-gallery-limit-test',
        category: 'Full-Stack Web App',
        shortDescription: 'Testing gallery images upper limit validation cleanly.',
        technologies: ['React', 'Node.js'],
        galleryImages: ['/images/1.png', '/images/2.png', '/images/3.png', '/images/4.png', '/images/5.png', '/images/6.png'],
        status: 'published'
      }
    });
    assert.strictEqual(badGalleryProjRes.status, 400, 'More than 5 gallery images must fail validation');

    const csAiRes = await requestJson(baseUrl, '/api/admin/ai/assist', {
      method: 'POST',
      headers: { Cookie: cookieHeader, 'X-CSRF-Token': csrfToken },
      body: {
        action: 'project_case_study',
        payload: {
          title: 'Realtime Telemetry Bus',
          category: 'Backend & APIs',
          tags: ['Node.js', 'Express.js', 'MongoDB'],
          shortDescription: 'Low-latency ingestion pipeline for real-time portfolio events.'
        }
      }
    });
    assert.strictEqual(csAiRes.status, 200);
    assert.ok(csAiRes.data.problemStatement && csAiRes.data.strategy && csAiRes.data.tradeoffs);
    assert.ok(Array.isArray(csAiRes.data.implementedFeatures) && csAiRes.data.implementedFeatures.length > 0);
    assert.ok(csAiRes.data.learnings && csAiRes.data.impactSummary);

    const createCsProjRes = await requestJson(baseUrl, '/api/admin/projects', {
      method: 'POST',
      headers: { Cookie: cookieHeader, 'X-CSRF-Token': csrfToken },
      body: {
        title: 'Distributed Ledger Studio',
        slug: 'distributed-ledger-studio',
        category: 'Full-Stack Web App',
        shortDescription: 'Audit-friendly transaction journal built with React, Node.js, and MongoDB.',
        implementedFeatures: ['Double-entry ledger checks', 'Audit trail export'],
        galleryImages: ['/images/airbnb-clone-preview.jpg'],
        disclaimer: 'Sandbox demo data only.',
        technologies: ['React JS', 'Node.js', 'MongoDB'],
        liveDemoUrl: 'https://example.com/ledger',
        githubUrl: 'https://github.com/example/ledger',
        caseStudy: {
          problem: 'Eliminates manual spreadsheet reconciliation errors.',
          approach: 'Event-sourced Express APIs backed by atomic MongoDB writes.',
          techDecisions: 'Chose optimistic concurrency versioning over pessimistic locks.',
          learnings: 'Idempotency keys prevent duplicate ledger postings under retries.',
          architectureDiagramUrl: '/images/airbnb-clone-preview.jpg',
          beforeScreenshots: [],
          afterScreenshots: ['/images/airbnb-clone-preview.jpg'],
          result: {
            summary: 'Reduced reconciliation time during testing.',
            metrics: [{ label: 'Idempotency', value: '100%' }]
          }
        },
        status: 'published'
      }
    });
    assert.strictEqual(createCsProjRes.status, 201);
    const createdCsId = createCsProjRes.data.project.id;

    const publicCsRes = await requestJson(baseUrl, '/api/public/projects/distributed-ledger-studio');
    assert.strictEqual(publicCsRes.status, 200);
    assert.strictEqual(publicCsRes.data.project.caseStudy.techDecisions, 'Chose optimistic concurrency versioning over pessimistic locks.');
    assert.deepStrictEqual(publicCsRes.data.project.galleryImages, ['/images/airbnb-clone-preview.jpg']);
    assert.strictEqual(publicCsRes.data.project.caseStudy.result.metrics[0].label, 'Idempotency');

    const askCsAiRes = await requestJson(baseUrl, '/api/public/ask-ai', {
      method: 'POST',
      body: {
        question: 'What were the technical decisions and learnings?',
        projectSlug: 'distributed-ledger-studio'
      }
    });
    assert.strictEqual(askCsAiRes.status, 200);
    assert.ok(askCsAiRes.data.answer.includes('optimistic concurrency versioning'));
    assert.ok(askCsAiRes.data.answer.includes('Idempotency keys prevent duplicate'));

    const cleanupCsRes = await requestJson(baseUrl, `/api/admin/projects/${createdCsId}`, {
      method: 'DELETE',
      headers: { Cookie: cookieHeader, 'X-CSRF-Token': csrfToken }
    });
    assert.strictEqual(cleanupCsRes.status, 200);
    console.log('✓ [29/29] Case Study validation, persistence, AI draft & Ask AI wiring verified');
    passed++;

    // Test 30: Particle Card Slides validation, uppercase normalization, persistence & fallback defaults
    const badEmptySlidesRes = await requestJson(baseUrl, '/api/admin/profile', {
      method: 'PUT',
      headers: { Cookie: cookieHeader, 'X-CSRF-Token': csrfToken },
      body: { particleSlides: [] }
    });
    assert.strictEqual(badEmptySlidesRes.status, 400, 'Empty particleSlides array must be rejected');

    const tooManySlidesRes = await requestJson(baseUrl, '/api/admin/profile', {
      method: 'PUT',
      headers: { Cookie: cookieHeader, 'X-CSRF-Token': csrfToken },
      body: {
        particleSlides: Array.from({ length: 9 }, (_, i) => ({ line1: `Slide ${i + 1}`, line2: 'Role' }))
      }
    });
    assert.strictEqual(tooManySlidesRes.status, 400, 'Exceeding 8 particle slides must be rejected');

    const saveSlidesRes = await requestJson(baseUrl, '/api/admin/profile', {
      method: 'PUT',
      headers: { Cookie: cookieHeader, 'X-CSRF-Token': csrfToken },
      body: {
        particleSlides: [
          { line1: 'ayush dev', line2: 'portfolio' },
          { line1: '  cloud & ', line2: 'devops ' },
          { line1: '', line2: 'single line promo' },
          { line1: 'system', line2: 'architect' }
        ]
      }
    });
    assert.strictEqual(saveSlidesRes.status, 200);
    assert.deepStrictEqual(saveSlidesRes.data.profile.particleSlides, [
      { line1: 'AYUSH DEV', line2: 'PORTFOLIO' },
      { line1: 'CLOUD &', line2: 'DEVOPS' },
      { line1: 'SINGLE LINE PROMO', line2: '' },
      { line1: 'SYSTEM', line2: 'ARCHITECT' }
    ]);

    const pubSlidesBootstrap = await requestJson(baseUrl, '/api/public/bootstrap');
    assert.strictEqual(pubSlidesBootstrap.status, 200);
    assert.strictEqual(pubSlidesBootstrap.data.profile.particleSlides.length, 4);
    assert.strictEqual(pubSlidesBootstrap.data.profile.particleSlides[0].line1, 'AYUSH DEV');

    // Verify Store reload preserves persisted particleSlides cleanly
    const reloadedSlidesStore = new StoreCtor(TEST_DB_PATH, TEST_UPLOADS_DIR);
    assert.strictEqual(reloadedSlidesStore.state.profile.particleSlides.length, 4);
    assert.strictEqual(reloadedSlidesStore.state.profile.particleSlides[3].line2, 'ARCHITECT');

    // Verify /api/portfolio/sync also enforces uppercase sanitization and fallback if invalid
    const syncSlidesRes = await requestJson(baseUrl, '/api/portfolio/sync', {
      method: 'POST',
      headers: { Cookie: cookieHeader, 'X-CSRF-Token': csrfToken },
      body: {
        profile: {
          ...pubSlidesBootstrap.data.profile,
          particleSlides: [{ line1: 'custom hero', line2: 'card text' }]
        }
      }
    });
    assert.strictEqual(syncSlidesRes.status, 200);
    assert.deepStrictEqual(syncSlidesRes.data.state.profile.particleSlides, [
      { line1: 'CUSTOM HERO', line2: 'CARD TEXT' }
    ]);

    console.log('✓ [30/30] Particle Card Slides validation, uppercase normalization & DB persistence verified');
    passed++;

    // Test 31: Section 01 Bio Intro heading migration, sanitization & persistent sync
    store.state.uiLabels = {
      ...(store.state.uiLabels || {}),
      homeIntroEyebrow: '01 · ABOUT & EDUCATION',
      homeIntroHeading: 'Full-Stack MERN Developer & B.Tech CSE Undergraduate at SISTec, Bhopal.'
    };
    store._persist();
    const migratedIntroStore = new StoreCtor(TEST_DB_PATH, TEST_UPLOADS_DIR);
    assert.strictEqual(
      migratedIntroStore.state.uiLabels.homeIntroHeading,
      'Technology is the starting point. *People are the point.*',
      'Legacy static Section 01 intro heading must auto-migrate to default editorial heading on load'
    );

    const syncIntroRes = await requestJson(baseUrl, '/api/portfolio/sync', {
      method: 'POST',
      headers: { Cookie: cookieHeader, 'X-CSRF-Token': csrfToken },
      body: {
        uiLabels: {
          homeIntroEyebrow: '01 · PHILOSOPHY<script>alert(1)</script>',
          homeIntroHeading: 'Engineering systems. *Human impact first.*<script>bad()</script>'
        }
      }
    });
    assert.strictEqual(syncIntroRes.status, 200);
    assert.strictEqual(syncIntroRes.data.state.uiLabels.homeIntroEyebrow, '01 · PHILOSOPHY');
    assert.strictEqual(syncIntroRes.data.state.uiLabels.homeIntroHeading, 'Engineering systems. *Human impact first.*');

    const pubIntroBoot = await requestJson(baseUrl, '/api/public/bootstrap');
    assert.strictEqual(pubIntroBoot.status, 200);
    assert.strictEqual(pubIntroBoot.data.uiLabels.homeIntroEyebrow, '01 · PHILOSOPHY');
    assert.strictEqual(pubIntroBoot.data.uiLabels.homeIntroHeading, 'Engineering systems. *Human impact first.*');

    const reloadedIntroStore = new StoreCtor(TEST_DB_PATH, TEST_UPLOADS_DIR);
    assert.strictEqual(reloadedIntroStore.state.uiLabels.homeIntroHeading, 'Engineering systems. *Human impact first.*');

    console.log('✓ [31/31] Section 01 Bio Intro migration, script sanitization & DB persistence verified');
    passed++;

    // Test 32: Page Headers (Journey, Skills, Projects, Certificates) migration, 600-char description sanitization & persistence
    store.state.uiLabels = {
      ...(store.state.uiLabels || {}),
      homeSkillsHeading: 'Interactive Skills & Tech Stack'
    };
    store._persist();
    const migratedSkillsStore = new StoreCtor(TEST_DB_PATH, TEST_UPLOADS_DIR);
    assert.strictEqual(
      migratedSkillsStore.state.uiLabels.homeSkillsHeading,
      'Skills & *Tech Stack*',
      'Legacy Interactive Skills & Tech Stack must auto-migrate to editorial default on load'
    );

    const longDesc = `${'Validated end-to-end technical proficiency overview. '.repeat(8)}<script>alert(1)</script>`;
    const expectedCleanDesc = 'Validated end-to-end technical proficiency overview. '.repeat(8).trim();
    const syncHeadersRes = await requestJson(baseUrl, '/api/portfolio/sync', {
      method: 'POST',
      headers: { Cookie: cookieHeader, 'X-CSRF-Token': csrfToken },
      body: {
        uiLabels: {
          journeyEyebrow: '05 · VERIFIED TIMELINE',
          journeyHeading: 'Engineering *Milestones*',
          journeyDescription: longDesc,
          homeSkillsEyebrow: '02 · STACK OVERVIEW',
          homeSkillsHeading: 'Core *Technologies*',
          skillsDescription: 'Full-stack capabilities description synced from Admin.<script>x()</script>',
          homeProjectsEyebrow: '03 · PRODUCTION SYSTEMS',
          homeProjectsHeading: 'Deployed *Applications*',
          projectsDescription: 'Production MERN and AI engineering showcase.',
          homeCertificatesEyebrow: '04 · CREDENTIALS',
          homeCertificatesHeading: 'Verified *Certifications*',
          certificatesDescription: 'Industry credentials across web systems and cloud engineering.'
        }
      }
    });
    assert.strictEqual(syncHeadersRes.status, 200);
    assert.strictEqual(syncHeadersRes.data.state.uiLabels.journeyDescription, expectedCleanDesc);
    assert.ok(expectedCleanDesc.length > 240, 'Description test string must exceed 240 chars to prove 600-char limit');

    const pubHeadersBoot = await requestJson(baseUrl, '/api/public/bootstrap');
    assert.strictEqual(pubHeadersBoot.status, 200);
    assert.strictEqual(pubHeadersBoot.data.uiLabels.journeyEyebrow, '05 · VERIFIED TIMELINE');
    assert.strictEqual(pubHeadersBoot.data.uiLabels.journeyHeading, 'Engineering *Milestones*');
    assert.strictEqual(pubHeadersBoot.data.uiLabels.journeyDescription, expectedCleanDesc);
    assert.strictEqual(pubHeadersBoot.data.uiLabels.skillsDescription, 'Full-stack capabilities description synced from Admin.');
    assert.strictEqual(pubHeadersBoot.data.uiLabels.projectsDescription, 'Production MERN and AI engineering showcase.');
    assert.strictEqual(pubHeadersBoot.data.uiLabels.certificatesDescription, 'Industry credentials across web systems and cloud engineering.');

    console.log('✓ [32/32] All 4 Page Header Eyebrow/Heading/Description validation & DB persistence verified');
    passed++;

    // Test 33: Algorithmic Mastery (LeetCode Card) visibility toggle persistence & preservation
    const hideLeetRes = await requestJson(baseUrl, '/api/admin/settings', {
      method: 'PUT',
      headers: { Cookie: cookieHeader, 'X-CSRF-Token': csrfToken },
      body: { showLeetCodeCard: false }
    });
    assert.strictEqual(hideLeetRes.status, 200);
    assert.strictEqual(hideLeetRes.data.settings.showLeetCodeCard, false);

    // Updating unrelated settings must preserve showLeetCodeCard: false
    const unrelatedSettingsRes = await requestJson(baseUrl, '/api/admin/settings', {
      method: 'PUT',
      headers: { Cookie: cookieHeader, 'X-CSRF-Token': csrfToken },
      body: { siteTitle: 'Ayush Prajapati Portfolio' }
    });
    assert.strictEqual(unrelatedSettingsRes.status, 200);
    assert.strictEqual(unrelatedSettingsRes.data.settings.showLeetCodeCard, false);

    const pubHiddenSettings = await requestJson(baseUrl, '/api/public/settings');
    assert.strictEqual(pubHiddenSettings.status, 200);
    assert.strictEqual(pubHiddenSettings.data.settings.showLeetCodeCard, false);

    const pubHiddenBoot = await requestJson(baseUrl, '/api/public/bootstrap');
    assert.strictEqual(pubHiddenBoot.status, 200);
    assert.strictEqual(pubHiddenBoot.data.settings.showLeetCodeCard, false);

    const reloadedToggleStore = new StoreCtor(TEST_DB_PATH, TEST_UPLOADS_DIR);
    assert.strictEqual(reloadedToggleStore.state.settings.showLeetCodeCard, false);

    const showLeetRes = await requestJson(baseUrl, '/api/admin/settings', {
      method: 'PUT',
      headers: { Cookie: cookieHeader, 'X-CSRF-Token': csrfToken },
      body: { showLeetCodeCard: true }
    });
    assert.strictEqual(showLeetRes.status, 200);
    assert.strictEqual(showLeetRes.data.settings.showLeetCodeCard, true);

    console.log('✓ [33/33] Algorithmic Mastery card showLeetCodeCard toggle, public allowlist & DB persistence verified');
    passed++;

    // Test 34: Contact Direct Reach status badge & description sync, sanitization & persistence
    const reachLongDesc = 'Actively seeking Machine Learning & Full-Stack Software Engineering internships. '.repeat(4).trim();
    const syncReachRes = await requestJson(baseUrl, '/api/portfolio/sync', {
      method: 'POST',
      headers: { Cookie: cookieHeader, 'X-CSRF-Token': csrfToken },
      body: {
        uiLabels: {
          contactReachBadge: 'Open to ML Internships<script>alert(1)</script>',
          contactReachDesc: `${reachLongDesc}<script>bad()</script>`
        }
      }
    });
    assert.strictEqual(syncReachRes.status, 200);
    assert.strictEqual(syncReachRes.data.state.uiLabels.contactReachBadge, 'Open to ML Internships');
    assert.strictEqual(syncReachRes.data.state.uiLabels.contactReachDesc, reachLongDesc);

    const pubReachBoot = await requestJson(baseUrl, '/api/public/bootstrap');
    assert.strictEqual(pubReachBoot.status, 200);
    assert.strictEqual(pubReachBoot.data.uiLabels.contactReachBadge, 'Open to ML Internships');
    assert.strictEqual(pubReachBoot.data.uiLabels.contactReachDesc, reachLongDesc);

    const reloadedReachStore = new StoreCtor(TEST_DB_PATH, TEST_UPLOADS_DIR);
    assert.strictEqual(reloadedReachStore.state.uiLabels.contactReachBadge, 'Open to ML Internships');

    console.log('✓ [34/34] Contact Direct Reach status badge, >240-char description & DB persistence verified');
    passed++;

    // Test 35: Production Security Hardening (Reset-Password Backdoor Removal, CORS, API 404, Cookie Resilience, Sitemap)
    const disabledRecoveryRes = await requestJson(baseUrl, '/api/auth/reset-password', {
      method: 'POST',
      body: {
        usernameOrEmail: 'ayush_admin',
        recoveryKey: '9669802554',
        newPassword: 'AttackerPassword#2026!'
      }
    });
    assert.strictEqual(disabledRecoveryRes.status, 503, 'Recovery must be disabled (503) when ADMIN_RECOVERY_KEY is unset');

    const prodDbPath = path.join(__dirname, '../data/portfolio.prodtest.runtime.json');
    const prodUploadsDir = path.join(__dirname, '../uploads.prodtest.runtime');
    const prodDistDir = path.join(__dirname, '../dist.prodtest.runtime');
    try {
      if (fs.existsSync(prodDbPath)) fs.unlinkSync(prodDbPath);
      if (fs.existsSync(prodUploadsDir)) fs.rmSync(prodUploadsDir, { recursive: true, force: true });
      fs.mkdirSync(prodDistDir, { recursive: true });
      fs.writeFileSync(path.join(prodDistDir, 'index.html'), '<!doctype html><html><head><title>App</title></head><body><div id="root"></div></body></html>');

      // Production mode without explicit sessionSecret must fail closed
      const savedJwtSecret = process.env.JWT_SECRET;
      const savedSessionSecret = process.env.SESSION_SECRET;
      delete process.env.JWT_SECRET;
      delete process.env.SESSION_SECRET;
      try {
        assert.throws(
          () => createPortfolioServer({
            port: 0,
            nodeEnv: 'production',
            dataFilePath: prodDbPath,
            uploadsDir: prodUploadsDir
          }),
          /SESSION_SECRET or JWT_SECRET/
        );
      } finally {
        if (savedJwtSecret !== undefined) process.env.JWT_SECRET = savedJwtSecret;
        if (savedSessionSecret !== undefined) process.env.SESSION_SECRET = savedSessionSecret;
      }

      const { server: prodServer, store: prodStore } = createPortfolioServer({
        port: 0,
        nodeEnv: 'production',
        sessionSecret: 'VerifiedProdSessionSecret#2026!',
        adminRecoveryKey: 'HighEntropyRecovery#Key2026!',
        clientOrigin: 'https://ayushprajapati.dev',
        trustProxy: true,
        dataFilePath: prodDbPath,
        uploadsDir: prodUploadsDir,
        clientDistDir: prodDistDir
      });
      prodStore.upsertAdminUser('prod_admin', hashPassword('InitialProdPass#2026!'));
      prodStore.updateSettings({ canonicalUrl: 'https://ayushprajapati.dev' });
      await new Promise(resolve => prodServer.listen(0, '127.0.0.1', resolve));
      const prodBase = `http://127.0.0.1:${prodServer.address().port}`;

      try {
        // Unknown /api/* must return 404 JSON even when SPA dist index.html exists
        const api404 = await requestJson(prodBase, '/api/unknown-route-check');
        assert.strictEqual(api404.status, 404, 'Unknown /api/* routes must return 404 JSON instead of SPA HTML');

        // Malformed percent-encoded cookie must not crash server with 500
        const badCookieRes = await fetch(`${prodBase}/api/auth/session`, {
          headers: { Cookie: 'argon_session=%E0%A4%A' }
        });
        assert.strictEqual(badCookieRes.status, 200, 'Malformed cookie must fail gracefully without 500');

        // Production CORS must reject arbitrary localhost:* while allowing configured clientOrigin
        const badCorsRes = await fetch(`${prodBase}/api/health`, {
          headers: { Origin: 'http://localhost:9999' }
        });
        assert.strictEqual(badCorsRes.headers.get('access-control-allow-origin'), null, 'Production CORS must block arbitrary localhost origins');

        const goodCorsRes = await fetch(`${prodBase}/api/health`, {
          headers: { Origin: 'https://ayushprajapati.dev' }
        });
        assert.strictEqual(goodCorsRes.headers.get('access-control-allow-origin'), 'https://ayushprajapati.dev');

        // Public email/phone/handle must NOT unlock password reset
        for (const leakedGuess of ['9669802554', 'ayushprajapati9669@gmail.com', 'ayush7162']) {
          const guessRes = await requestJson(prodBase, '/api/auth/reset-password', {
            method: 'POST',
            body: {
              usernameOrEmail: 'prod_admin',
              recoveryKey: leakedGuess,
              newPassword: 'AttackerPassword#2026!'
            }
          });
          assert.strictEqual(guessRes.status, 403, `Public hint "${leakedGuess}" must never reset admin password`);
        }

        // Only configured high-entropy ADMIN_RECOVERY_KEY succeeds
        const validResetRes = await requestJson(prodBase, '/api/auth/reset-password', {
          method: 'POST',
          body: {
            usernameOrEmail: 'prod_admin',
            recoveryKey: 'HighEntropyRecovery#Key2026!',
            newPassword: 'RotatedProdPassword#2026!'
          }
        });
        assert.strictEqual(validResetRes.status, 200);

        // Sitemap must honor canonicalUrl and include /journey
        const sitemapRes = await fetch(`${prodBase}/sitemap.xml`);
        const sitemapXml = await sitemapRes.text();
        assert.strictEqual(sitemapRes.status, 200);
        assert.ok(sitemapXml.includes('<loc>https://ayushprajapati.dev/</loc>'), 'Sitemap must use settings.canonicalUrl');
        assert.ok(sitemapXml.includes('<loc>https://ayushprajapati.dev/journey</loc>'), 'Sitemap must include /journey');
      } finally {
        await new Promise(resolve => prodServer.close(resolve));
      }
    } finally {
      if (fs.existsSync(prodDbPath)) fs.unlinkSync(prodDbPath);
      if (fs.existsSync(prodUploadsDir)) fs.rmSync(prodUploadsDir, { recursive: true, force: true });
      if (fs.existsSync(prodDistDir)) fs.rmSync(prodDistDir, { recursive: true, force: true });
    }
    console.log('✓ [35/36] Production hardening (recovery guard, API 404, cookie resilience, strict CORS, sitemap) verified');
    passed++;

    // Test 36: Sync validation bypass protection & deleted milestone permanence across reload
    const badSyncSettingsRes = await requestJson(baseUrl, '/api/portfolio/sync', {
      method: 'POST',
      headers: { Cookie: cookieHeader, 'X-CSRF-Token': csrfToken },
      body: {
        settings: { accentColor: 'not-a-hex-color' }
      }
    });
    assert.strictEqual(badSyncSettingsRes.status, 400, '/api/portfolio/sync must reject invalid settings hex colors');

    const badSyncUrlRes = await requestJson(baseUrl, '/api/portfolio/sync', {
      method: 'POST',
      headers: { Cookie: cookieHeader, 'X-CSRF-Token': csrfToken },
      body: {
        settings: { canonicalUrl: 'javascript:alert(1)' }
      }
    });
    assert.strictEqual(badSyncUrlRes.status, 400, '/api/portfolio/sync must reject javascript: URLs');

    const clearJourneyRes = await requestJson(baseUrl, '/api/portfolio/sync', {
      method: 'POST',
      headers: { Cookie: cookieHeader, 'X-CSRF-Token': csrfToken },
      body: {
        profile: { learningJourney: [] }
      }
    });
    assert.strictEqual(clearJourneyRes.status, 200);
    const reloadedNoResurrectStore = new StoreCtor(TEST_DB_PATH, TEST_UPLOADS_DIR);
    assert.strictEqual(reloadedNoResurrectStore.state.profile.learningJourney.length, 0, 'Deleted milestones must not resurrect on store reload');

    console.log('✓ [36/36] Portfolio sync validation & deleted milestone persistence verified');
    passed++;

    console.log(`\nALL ${passed}/36 BACKEND & SECURITY TESTS PASSED.`);
  } finally {
    analyticsService.restoreSnapshot(initialAnalyticsSnapshot);
    if (hadAnalyticsFile && initialAnalyticsFileRaw !== null) {
      fs.writeFileSync(analyticsFilePath, initialAnalyticsFileRaw, 'utf8');
    } else if (!hadAnalyticsFile && fs.existsSync(analyticsFilePath)) {
      fs.unlinkSync(analyticsFilePath);
    }
    server.close();
    if (fs.existsSync(TEST_DB_PATH)) fs.unlinkSync(TEST_DB_PATH);
    if (fs.existsSync(TEST_UPLOADS_DIR)) fs.rmSync(TEST_UPLOADS_DIR, { recursive: true, force: true });
  }
}

runTests().catch(err => {
  console.error('Test suite failed:', err);
  process.exit(1);
});

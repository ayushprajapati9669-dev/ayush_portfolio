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
const { generateAiAnswerLocal, buildPortfolioContextSummary } = require('../src/services/aiAssistantService');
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
    adminEmail: '',
    mailFrom: '',
    brevoApiKey: '',
    resendApiKey: '',
    smtpHost: '',
    smtpUser: '',
    smtpPass: '',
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

    // Test 8: Full Draft -> Preview -> Publish -> Trash -> Permanent Delete project lifecycle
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

    // Trash status is an admin-only state and must persist through the full-state sync used by the CMS.
    const trashSyncRes = await requestJson(baseUrl, '/api/portfolio/sync', {
      method: 'POST',
      headers: { Cookie: cookieHeader, 'X-CSRF-Token': csrfToken },
      body: {
        projects: store.getAllProjectsAdmin().map((project) =>
          project.id === createdId ? { ...project, status: 'trash' } : project
        )
      }
    });
    assert.strictEqual(trashSyncRes.status, 200, 'Admin sync must accept projects moved to Trash');
    const publicWhileTrashed = await requestJson(baseUrl, '/api/public/projects/neural-document-indexer');
    assert.strictEqual(publicWhileTrashed.status, 404, 'Trashed projects must remain hidden from public routes');

    const createTrashRes = await requestJson(baseUrl, '/api/admin/projects', {
      method: 'POST',
      headers: { Cookie: cookieHeader, 'X-CSRF-Token': csrfToken },
      body: {
        title: 'Invalid Trash Creation',
        slug: 'invalid-trash-creation',
        category: 'Full-Stack Web App',
        shortDescription: 'Trash status is reserved for existing projects.',
        status: 'trash'
      }
    });
    assert.strictEqual(createTrashRes.status, 400, 'New projects must not be created directly in Trash');

    // Clean up test project
    const delRes = await requestJson(baseUrl, `/api/admin/projects/${createdId}`, {
      method: 'DELETE',
      headers: { Cookie: cookieHeader, 'X-CSRF-Token': csrfToken }
    });
    assert.strictEqual(delRes.status, 200);
    const adminProjectsAfterDelete = await requestJson(baseUrl, '/api/admin/projects', {
      headers: { Cookie: cookieHeader }
    });
    assert.strictEqual(
      adminProjectsAfterDelete.data.projects.some((project) => project.id === createdId),
      false,
      'Permanently deleted projects must be absent from admin listings'
    );
    console.log('✓ [9/11] Project CRUD, Trash sync, public hiding & permanent deletion verified');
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

    // Test 35: Production Security Hardening (Static Recovery Key Removal, CORS, API 404, Cookie Resilience, Sitemap)
    const disabledRecoveryReqRes = await requestJson(baseUrl, '/api/auth/forgot-password/request', {
      method: 'POST',
      body: { usernameOrEmail: 'ayush_admin' }
    });
    assert.strictEqual(disabledRecoveryReqRes.status, 503, 'Email OTP request must return 503 when email transport is unconfigured');

    const disabledRecoveryRes = await requestJson(baseUrl, '/api/auth/reset-password', {
      method: 'POST',
      body: {
        usernameOrEmail: 'ayush_admin',
        recoveryKey: '9669802554',
        newPassword: 'AttackerPassword#2026!'
      }
    });
    assert.strictEqual(disabledRecoveryRes.status, 503, 'Legacy reset-password must be disabled (503) when email transport is unset');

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

      const prodSentEmails = [];
      const { server: prodServer, store: prodStore } = createPortfolioServer({
        port: 0,
        nodeEnv: 'production',
        sessionSecret: 'VerifiedProdSessionSecret#2026!',
        adminEmail: 'owner-verified@example.dev',
        otpResendCooldownMs: 0,
        sendEmailTransport: async (payload) => {
          prodSentEmails.push(payload);
          return { provider: 'custom', messageId: `mock-${prodSentEmails.length}` };
        },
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

        // Legacy static recoveryKey must NEVER unlock password reset (OTP strictly required)
        for (const leakedGuess of ['9669802554', 'ayushprajapati9669@gmail.com', 'HighEntropyRecovery#Key2026!']) {
          const guessRes = await requestJson(prodBase, '/api/auth/reset-password', {
            method: 'POST',
            body: {
              usernameOrEmail: 'prod_admin',
              recoveryKey: leakedGuess,
              newPassword: 'AttackerPassword#2026!'
            }
          });
          assert.strictEqual(guessRes.status, 400, `Static recoveryKey "${leakedGuess}" must fail OTP validation`);
        }

        // Request OTP for prod_admin -> delivers ONLY to owner-verified@example.dev
        const otpReqRes = await requestJson(prodBase, '/api/auth/forgot-password/request', {
          method: 'POST',
          body: { usernameOrEmail: 'prod_admin' }
        });
        assert.strictEqual(otpReqRes.status, 200);
        assert.strictEqual(prodSentEmails.length, 1);
        assert.strictEqual(prodSentEmails[0].to, 'owner-verified@example.dev');
        const otpMatch = prodSentEmails[0].text.match(/\b(\d{6})\b/);
        assert.ok(otpMatch, 'OTP email body must include a 6-digit numeric code');
        const issuedOtp = otpMatch[1];

        // Unknown attacker username must NOT send an email
        const unknownOtpReq = await requestJson(prodBase, '/api/auth/forgot-password/request', {
          method: 'POST',
          body: { usernameOrEmail: 'attacker@evil.dev' }
        });
        assert.strictEqual(unknownOtpReq.status, 200);
        assert.strictEqual(prodSentEmails.length, 1, 'Unknown account must never trigger an outbound OTP email');

        // Wrong OTP rejected (403)
        const wrongOtpVerify = await requestJson(prodBase, '/api/auth/forgot-password/verify', {
          method: 'POST',
          body: {
            usernameOrEmail: 'prod_admin',
            otp: issuedOtp === '000000' ? '111111' : '000000',
            newPassword: 'WrongAttemptPassword#2026!'
          }
        });
        assert.strictEqual(wrongOtpVerify.status, 403);

        // Valid 6-digit OTP resets password and cannot be replayed
        const validResetRes = await requestJson(prodBase, '/api/auth/forgot-password/verify', {
          method: 'POST',
          body: {
            usernameOrEmail: 'prod_admin',
            otp: issuedOtp,
            newPassword: 'RotatedProdPassword#2026!'
          }
        });
        assert.strictEqual(validResetRes.status, 200);

        const replayOtpRes = await requestJson(prodBase, '/api/auth/forgot-password/verify', {
          method: 'POST',
          body: {
            usernameOrEmail: 'prod_admin',
            otp: issuedOtp,
            newPassword: 'ReplayedProdPassword#2026!'
          }
        });
        assert.strictEqual(replayOtpRes.status, 403, 'Single-use OTP must reject replay after successful reset');

        const rotatedLogin = await requestJson(prodBase, '/api/auth/login', {
          method: 'POST',
          body: { username: 'prod_admin', password: 'RotatedProdPassword#2026!' }
        });
        assert.strictEqual(rotatedLogin.status, 200, 'Login with OTP-rotated password must succeed');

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
    console.log('✓ [35/36] Production hardening (Email OTP recovery, zero static key, API 404, cookie resilience, strict CORS, sitemap) verified');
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

    console.log('✓ [36/38] Portfolio sync validation & deleted milestone persistence verified');
    passed++;

    // Test 37: Archived project status validation, public isolation & non-publishing trash restore
    const archCreateRes = await requestJson(baseUrl, '/api/admin/projects', {
      method: 'POST',
      headers: { Cookie: cookieHeader, 'X-CSRF-Token': csrfToken },
      body: {
        title: 'Archived Distributed Queue',
        slug: 'archived-distributed-queue',
        category: 'Full-Stack Web App',
        shortDescription: 'Legacy distributed queue service kept archived for reference.',
        status: 'archived'
      }
    });
    assert.strictEqual(archCreateRes.status, 201, 'Backend must accept archived status on project creation');
    assert.strictEqual(archCreateRes.data.project.status, 'archived');
    const archId = archCreateRes.data.project.id;

    const archPublicList = await requestJson(baseUrl, '/api/public/projects');
    assert.strictEqual(archPublicList.data.projects.some(p => p.id === archId), false, 'Archived project must not leak publicly');
    const archPublicSlug = await requestJson(baseUrl, '/api/public/projects/archived-distributed-queue');
    assert.strictEqual(archPublicSlug.status, 404, 'Archived project slug must return 404 publicly');

    const archToTrashRes = await requestJson(baseUrl, `/api/admin/projects/${archId}`, {
      method: 'PUT',
      headers: { Cookie: cookieHeader, 'X-CSRF-Token': csrfToken },
      body: { status: 'trash' }
    });
    assert.strictEqual(archToTrashRes.status, 200);
    assert.strictEqual(archToTrashRes.data.project.status, 'trash');
    assert.strictEqual(archToTrashRes.data.project.previousStatus, 'archived');

    const archRestoreRes = await requestJson(baseUrl, `/api/admin/projects/${archId}`, {
      method: 'PUT',
      headers: { Cookie: cookieHeader, 'X-CSRF-Token': csrfToken },
      body: { status: 'archived' }
    });
    assert.strictEqual(archRestoreRes.status, 200);
    assert.strictEqual(archRestoreRes.data.project.status, 'archived');
    assert.strictEqual(archRestoreRes.data.project.previousStatus, undefined);

    await requestJson(baseUrl, `/api/admin/projects/${archId}`, {
      method: 'DELETE',
      headers: { Cookie: cookieHeader, 'X-CSRF-Token': csrfToken }
    });
    console.log('✓ [37/38] Archived project lifecycle, public isolation & trash previousStatus verified');
    passed++;

    // Test 38: MAX_UPLOAD_BYTES enforcement & durable changePassword persistence
    const pngHeader = Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]);
    const slightlyOverBinary = Buffer.concat([pngHeader, Buffer.alloc(5.2 * 1024 * 1024, 0x41)]);
    const overLimitRes = await requestJson(baseUrl, '/api/admin/media', {
      method: 'POST',
      headers: { Cookie: cookieHeader, 'X-CSRF-Token': csrfToken },
      body: {
        filename: 'oversized.png',
        mimeType: 'image/png',
        base64Data: slightlyOverBinary.toString('base64')
      }
    });
    assert.strictEqual(overLimitRes.status, 413, 'Media upload exceeding MAX_UPLOAD_BYTES (5MB) must return 413');

    const wayOverJson = Buffer.concat([pngHeader, Buffer.alloc(7 * 1024 * 1024, 0x42)]);
    const overJsonLimitRes = await requestJson(baseUrl, '/api/admin/media', {
      method: 'POST',
      headers: { Cookie: cookieHeader, 'X-CSRF-Token': csrfToken },
      body: {
        filename: 'huge-body.png',
        mimeType: 'image/png',
        base64Data: wayOverJson.toString('base64')
      }
    });
    assert.strictEqual(overJsonLimitRes.status, 413, 'Request body exceeding maxJsonBodyBytes must return clean 413 without socket reset');

    const rotatedPw = 'RotatedPass#Phase13!';
    const changePwRes = await requestJson(baseUrl, '/api/auth/password', {
      method: 'POST',
      headers: { Cookie: cookieHeader, 'X-CSRF-Token': csrfToken },
      body: { currentPassword: 'StrongPortfolioPass#2026', newPassword: rotatedPw }
    });
    assert.strictEqual(changePwRes.status, 200);
    assert.strictEqual(changePwRes.data.updated, true);

    const reloadedPwStore = new StoreCtor(TEST_DB_PATH, TEST_UPLOADS_DIR);
    const reloadedAdmin = reloadedPwStore.findAdminByUsername('ayush_admin');
    assert.ok(reloadedAdmin, 'Admin user must remain persisted');
    loginLimiter.reset();
    const loginNewPwRes = await requestJson(baseUrl, '/api/auth/login', {
      method: 'POST',
      body: { username: 'ayush_admin', password: rotatedPw }
    });
    assert.strictEqual(loginNewPwRes.status, 200, 'Re-login with changed password must succeed immediately');
    console.log('✓ [38/39] MAX_UPLOAD_BYTES (413) & durable changePassword persistence verified');
    passed++;

    // Test 39: Certificate PDF upload, repository normalization, public retrieval & AI inline PDF support
    const certPdfDataUrl = 'data:application/pdf;base64,' + Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n').toString('base64');
    const certPdfUploadRes = await requestJson(baseUrl, '/api/admin/media', {
      method: 'POST',
      headers: { Cookie: cookieHeader, 'X-CSRF-Token': csrfToken },
      body: {
        filename: 'AWS_Cloud_Practitioner.pdf',
        mimeType: 'application/pdf',
        role: 'certificates',
        base64Data: certPdfDataUrl
      }
    });
    assert.strictEqual(certPdfUploadRes.status, 201, 'Certificate PDF upload via /api/admin/media must return 201');
    assert.strictEqual(certPdfUploadRes.data.cloudinaryAssetFolder, 'argon-portfolio/certificates');
    assert.ok(certPdfUploadRes.data.media?.url?.endsWith('.pdf'), 'Uploaded certificate URL must end with .pdf');
    assert.ok(certPdfUploadRes.data.media?.filename?.startsWith('certificate-'), 'Certificate PDF fallback filename should use certificate- prefix');

    const { parseImageDataUrl } = require('../src/services/geminiClient');
    const parsedPdfInline = parseImageDataUrl(certPdfDataUrl);
    assert.strictEqual(parsedPdfInline?.mimeType, 'application/pdf', 'Gemini helper must accept inline PDF data URLs');

    const upsertPdfCertRes = await requestJson(baseUrl, '/api/admin/certificates', {
      method: 'POST',
      headers: { Cookie: cookieHeader, 'X-CSRF-Token': csrfToken },
      body: {
        id: 'cert-pdf-api-1',
        title: 'AWS Certified Cloud Practitioner',
        issuer: 'Amazon Web Services',
        issueDate: '2026',
        category: 'Cloud Computing',
        fileUrl: certPdfUploadRes.data.media.url,
        fileType: 'pdf',
        fileName: 'AWS_Cloud_Practitioner.pdf',
        downloadUrl: certPdfUploadRes.data.media.url,
        imageUrl: 'https://res.cloudinary.com/drbehqnnv/image/upload/pg_1,w_1200,c_limit,f_auto,q_auto/v1/cert-preview.jpg',
        status: 'Verified',
        published: true,
        featured: true
      }
    });
    assert.strictEqual(upsertPdfCertRes.status, 200, 'Upserting PDF certificate must succeed');
    assert.strictEqual(upsertPdfCertRes.data.certificate?.fileType, 'pdf');
    assert.strictEqual(upsertPdfCertRes.data.certificate?.fileUrl, certPdfUploadRes.data.media.url);
    assert.strictEqual(upsertPdfCertRes.data.certificate?.fileName, 'AWS_Cloud_Practitioner.pdf');

    const syncPdfCertRes = await requestJson(baseUrl, '/api/portfolio/sync', {
      method: 'POST',
      headers: { Cookie: cookieHeader, 'X-CSRF-Token': csrfToken },
      body: {
        certificates: [
          ...(upsertPdfCertRes.data.certificates || []),
          {
            id: 'cert-pdf-sync-2',
            title: 'Kubernetes Administrator PDF',
            issuer: 'CNCF',
            issueDate: '2026',
            imageUrl: certPdfDataUrl,
            fileType: 'pdf',
            fileName: 'CKA_Credential.pdf',
            status: 'Verified',
            published: true
          }
        ]
      }
    });
    assert.strictEqual(syncPdfCertRes.status, 200, 'Syncing certificate with base64 PDF payload must succeed');
    const syncedPdfCert = (syncPdfCertRes.data.state?.certificates || []).find((c) => c.id === 'cert-pdf-sync-2');
    assert.ok(syncedPdfCert, 'Synced PDF certificate must exist in state');
    assert.strictEqual(syncedPdfCert.fileType, 'pdf');
    assert.ok(syncedPdfCert.fileUrl?.startsWith('/uploads/cert_pdf_') && syncedPdfCert.fileUrl?.endsWith('.pdf'), 'Inline PDF data URI must normalize to /uploads/cert_pdf_*.pdf');
    assert.strictEqual(syncedPdfCert.imageUrl, '', 'Raw PDF data URI must not remain inside imageUrl');

    const pubPdfCertsRes = await requestJson(baseUrl, '/api/public/certificates');
    assert.strictEqual(pubPdfCertsRes.status, 200);
    const pubPdfCert1 = (pubPdfCertsRes.data.certificates || []).find((c) => c.id === 'cert-pdf-api-1');
    const pubPdfCert2 = (pubPdfCertsRes.data.certificates || []).find((c) => c.id === 'cert-pdf-sync-2');
    assert.ok(pubPdfCert1 && pubPdfCert2, 'Published PDF certificates must be exposed on /api/public/certificates');
    assert.strictEqual(pubPdfCert1.fileUrl, certPdfUploadRes.data.media.url);

    const pdfFetchRes = await fetch(`${baseUrl}${certPdfUploadRes.data.media.url}`);
    assert.strictEqual(pdfFetchRes.status, 200);
    assert.ok(String(pdfFetchRes.headers.get('content-type') || '').includes('application/pdf'), 'Uploaded local certificate PDF must serve with application/pdf MIME type');

    console.log('✓ [39/39] Certificate PDF upload, normalization, public API & AI inline support verified');
    passed++;

    // Test 40: AI strict skill grounding (no hidden skills, no project/fake skill bleed, new Admin AI Studio actions)
    const isolatedCtx = buildPortfolioContextSummary({
      profile: {
        name: 'Test Candidate',
        learningJourney: [
          { id: 'm-pub', title: 'Published Win', published: true },
          { id: 'm-draft', title: 'Secret Draft Win', published: false }
        ]
      },
      skills: [
        {
          id: 'cat-1',
          category: 'Languages',
          items: [
            { name: 'JavaScript', isVisible: true },
            { name: 'SecretHiddenRust', isVisible: false }
          ]
        }
      ],
      projects: [
        {
          id: 'p-1',
          title: 'Personal OS Workspace',
          slug: 'personal-os-workspace',
          status: 'published',
          technologies: ['React JS', 'GraphQL']
        }
      ],
      certificates: [
        { id: 'c-pub', title: 'Published Cert', issuer: 'IssuerA', status: 'verified', published: true },
        { id: 'c-draft', title: 'Unpublished Draft Cert', issuer: 'IssuerB', status: 'draft', published: false }
      ]
    });
    assert.strictEqual(isolatedCtx.allSkillNames.includes('SecretHiddenRust'), false, 'Hidden skills must never enter AI context');
    assert.strictEqual(isolatedCtx.allSkillNames.includes('GraphQL'), false, 'Project technologies must not pollute allSkillNames');
    assert.ok(isolatedCtx.projectTechNotInSkills.includes('GraphQL'), 'Unlisted project tech should be tracked separately');
    assert.strictEqual(isolatedCtx.milestones.length, 1, 'Unpublished milestones must be excluded from AI context');
    assert.strictEqual(isolatedCtx.certificates.length, 1, 'Draft certificates must be excluded from AI context');

    const skillsAnswer = generateAiAnswerLocal('What skills are listed?', {
      profile: { name: 'Test Candidate' },
      skills: [{ id: 'cat-1', category: 'Languages', items: [{ name: 'JavaScript', isVisible: true }] }],
      projects: [{ id: 'p-1', title: 'Personal OS', slug: 'personal-os', status: 'published', technologies: ['GraphQL'] }]
    });
    assert.strictEqual(skillsAnswer.answer.includes('Next.js'), false, 'Skills AI answer must never invent Next.js');
    assert.strictEqual(skillsAnswer.answer.includes('Tailwind CSS'), false, 'Skills AI answer must never invent Tailwind CSS');

    const emptyPortfolioSkills = generateAiAnswerLocal('What skills does he have?', { profile: { name: 'Test' }, skills: [], projects: [], certificates: [] });
    assert.ok(/No visible skills/i.test(emptyPortfolioSkills.answer), 'Empty skills state must answer honestly');
    assert.strictEqual(emptyPortfolioSkills.answer.includes('Tailwind'), false, 'Empty skills must not use fake defaults');

    const emptyPortfolioCerts = generateAiAnswerLocal('What certificates does he have?', { profile: { name: 'Test' }, skills: [], projects: [], certificates: [] });
    assert.ok(/No verified certifications/i.test(emptyPortfolioCerts.answer), 'Empty certs state must answer honestly');
    assert.strictEqual(emptyPortfolioCerts.answer.includes('Apna College'), false, 'Empty certs must not fabricate Delta cert');

    const nosqlFit = generateAiAnswerLocal('Check JD fit for NoSQL role', {
      profile: { name: 'Test' },
      skills: [{ id: 'db', category: 'Databases', items: [{ name: 'MySQL', isVisible: true }] }],
      projects: [],
      certificates: []
    });
    assert.strictEqual(/Matched Portfolio Skills:\*\*[^\n]*MySQL/i.test(nosqlFit.answer), false, 'NoSQL query must not false-match MySQL');

    const grammarFixRes = await requestJson(baseUrl, '/api/admin/ai/assist', {
      method: 'POST',
      headers: { Cookie: cookieHeader, 'X-CSRF-Token': csrfToken },
      body: { action: 'milestone_grammar', payload: { html: '<p>i built app cleanly .</p>' } }
    });
    assert.strictEqual(grammarFixRes.status, 200);
    assert.strictEqual(grammarFixRes.data.correctedHtml, '<p>I built app cleanly.</p>', 'Local grammar check must normalize text without altering tags');

    for (const newAction of [
      ['skills_assist', {}],
      ['overview_audit', {}],
      ['appearance_suggest', { mood: 'Cyber Systems Blue' }]
    ]) {
      const resAction = await requestJson(baseUrl, '/api/admin/ai/assist', {
        method: 'POST',
        headers: { Cookie: cookieHeader, 'X-CSRF-Token': csrfToken },
        body: { action: newAction[0], payload: newAction[1] }
      });
      assert.strictEqual(resAction.status, 200, `Admin AI action ${newAction[0]} must return 200`);
      assert.strictEqual(resAction.data.success, true);
    }

    console.log('✓ [40/41] Strict AI grounding, anti-hallucination filters, grammar linter & new AI Studio actions verified');
    passed++;

    const regressionState = {
      profile: {
        name: 'Ayush  Prajapati',
        displayName: 'Ayush  Prajapati',
        headline: 'Full-Stack MERN Developer',
        availabilityLabel: 'CSE @ Test Institute · CGPA: 8.12 | (2026)',
        aboutBio: 'Built early prototype Stock Trading Platform during 2024 learning phase.',
        focusAreas: [],
        education: {
          degree: 'B.Tech in Computer Science & Engineering (CSE)',
          college: 'SISTec, Bhopal',
          cgpa: '8.12',
          graduationYear: '2026'
        },
        socialLinks: {
          github: 'https://github.com/example-ayush',
          linkedin: 'https://www.linkedin.com/in/example-ayush/'
        },
        learningJourney: [
          {
            id: 'm-retired',
            title: 'Stock Trading Platform & Gemini AI ChatGPT Clone',
            metric: 'Retired early practice builds',
            description: 'Early sandbox prototypes not kept in active published projects.',
            published: true,
            status: 'completed'
          },
          {
            id: 'm-hidden',
            title: 'Secret Draft Milestone',
            metric: '99999 users',
            published: false,
            status: 'draft'
          }
        ]
      },
      skills: [
        {
          id: 'cat-lang',
          category: 'Languages',
          isVisible: true,
          items: [
            { name: 'C', isVisible: true },
            { name: 'Java', isVisible: true },
            { name: 'JavaScript', isVisible: true }
          ]
        },
        {
          id: 'cat-fe',
          category: 'Frontend',
          isVisible: true,
          items: [
            { name: 'React JS', isVisible: true },
            { name: 'HiddenVue', isVisible: false }
          ]
        },
        {
          id: 'cat-be',
          category: 'Backend',
          isVisible: true,
          items: [
            { name: 'Node.js', isVisible: true },
            { name: 'Firebase Auth', isVisible: true }
          ]
        },
        {
          id: 'cat-db',
          category: 'Databases',
          isVisible: true,
          items: [{ name: 'MongoDB', isVisible: true }]
        },
        {
          id: 'cat-hid',
          category: 'HiddenOps',
          isVisible: false,
          items: [{ name: 'HiddenRust', isVisible: true }]
        }
      ],
      projects: [
        {
          id: 'p-older',
          title: 'Full-Stack Airbnb Clone',
          slug: 'full-stack-airbnb-clone',
          status: 'published',
          createdAt: '2026-10-31T00:00:00.000Z',
          technologies: ['React JS', 'Node.js', 'MongoDB'],
          description: 'MERN booking platform.'
        },
        {
          id: 'p-newer',
          title: 'My Personal OS — Personal & Placement Management System',
          slug: 'my-personal-os-personal-placement-management-system',
          status: 'published',
          createdAt: '2026-12-07T00:00:00.000Z',
          technologies: ['React JS', 'TypeScript', 'Tailwind CSS', 'Firebase', 'Cloud Firestore'],
          description: 'Workspace OS for placement tracking.'
        },
        {
          id: 'p-draft',
          title: 'Secret Draft Project',
          slug: 'secret-draft-project',
          status: 'draft',
          technologies: ['Docker']
        },
        {
          id: 'p-nostatus',
          title: 'Unverified No-Status Project',
          slug: 'unverified-no-status',
          technologies: ['Rust']
        }
      ],
      certificates: [
        {
          id: 'c-pub',
          title: 'Full Stack Web Development',
          issuer: 'Apna College',
          issueDate: '2026',
          status: 'Verified',
          published: true,
          skillsCovered: 'Docker, Kubernetes'
        },
        {
          id: 'c-nostatus',
          title: 'Missing Status Cert',
          issuer: 'HiddenOrg',
          published: true,
          skillsCovered: 'Elixir'
        }
      ]
    };

    const regCtx = buildPortfolioContextSummary(regressionState);
    assert.strictEqual(regCtx.projects.length, 2, 'Only status==="published" projects allowed');
    assert.strictEqual(regCtx.certificates.length, 1, 'Only published===true & status==="Verified" certs allowed');
    assert(!regCtx.allSkillNames.includes('HiddenVue'), 'Hidden skill must be excluded');
    assert(!regCtx.allSkillNames.includes('HiddenRust'), 'Skill inside hidden category must be excluded');
    assert(!regCtx.allSkillNames.includes('Docker'), 'Certificate skill must never merge into Skills');

    const rTailwind = generateAiAnswerLocal('Do I know Tailwind CSS?', regressionState);
    assert(/not listed|project technolog/i.test(rTailwind.answer), 'Tailwind CSS must not misroute to milestones or claim Skills listing');
    assert(!/attendee|milestone/i.test(rTailwind.answer), 'Tailwind CSS must not trigger "win" substring match');

    const rJs = generateAiAnswerLocal('Do I know JavaScript?', regressionState);
    assert(rJs.answer.includes('JavaScript') && !/\bJava is listed\b/i.test(rJs.answer), 'JavaScript must match JavaScript cleanly');

    const rFb = generateAiAnswerLocal('Do I know Firebase?', regressionState);
    assert(/Firebase Auth/i.test(rFb.answer) && /My Personal OS/i.test(rFb.answer), 'Firebase must clarify Skills (Firebase Auth) vs project tech (Firebase/Firestore)');

    const rHidden = generateAiAnswerLocal('Do I know HiddenRust?', regressionState);
    assert(/not (?:currently )?listed/i.test(rHidden.answer) && !rHidden.answer.includes('HiddenOps'), 'Hidden skill must report not currently listed');

    const rMultiUnknown = generateAiAnswerLocal('Do I know HiddenTerraform or HiddenSvelte?', regressionState);
    assert(
      /not currently listed/i.test(rMultiUnknown.answer) &&
      !rMultiUnknown.answer.includes('HiddenOps') &&
      !rMultiUnknown.answer.includes('Ask me about specific skills'),
      'Multi-unknown-tech Do I know X or Y query must not fall through to catch-all overview'
    );

    const rMixedHindi = generateAiAnswerLocal('मेरी कौन-कौन सी skills और cgpa क्या है?', regressionState);
    assert(
      /8\.12/.test(rMixedHindi.answer) && /React JS/.test(rMixedHindi.answer) && !rMixedHindi.answer.includes('HiddenVue'),
      'Mixed Hindi skills+cgpa query must return both CGPA and visible Skills'
    );

    const rJdMix = generateAiAnswerLocal('Check fit for Node.js, TypeScript, and Docker', regressionState);
    assert(
      /Matched Portfolio Skills:\*\*[^\n]*Node\.js/i.test(rJdMix.answer) &&
      /Used in Published Projects Only[^\n]*TypeScript/i.test(rJdMix.answer) &&
      /Not Listed in Portfolio:\*\*[^\n]*Docker/i.test(rJdMix.answer),
      'JD fit check must distinguish Skills, project-only tech, and absent tech'
    );

    const rFocusedCgpa = generateAiAnswerLocal('What is my actual CGPA?', regressionState, {
      projectSlug: 'my-personal-os-personal-placement-management-system'
    });
    assert(/8\.12/.test(rFocusedCgpa.answer), 'Focused projectSlug must not hijack non-project CGPA questions');

    const rMultiTopic = generateAiAnswerLocal('Show certficate list and colleg name with projcts.', regressionState);
    assert(
      /SISTec/i.test(rMultiTopic.answer) &&
      /Full Stack Web Development/i.test(rMultiTopic.answer) &&
      /Airbnb Clone/i.test(rMultiTopic.answer) &&
      !/Secret Draft Project|Missing Status Cert/.test(rMultiTopic.answer),
      'Compound typo query must include college, published certificates, and published projects only'
    );

    const rNewest = generateAiAnswerLocal('Explain my most recent project.', regressionState);
    assert.strictEqual(rNewest.relatedProject?.slug, 'my-personal-os-personal-placement-management-system', 'Most recent project must use createdAt ordering');

    const rFollowUp = generateAiAnswerLocal('What about database in that project?', regressionState, {
      history: [
        { sender: 'user', text: 'Tell me about My Personal OS' },
        { sender: 'ai', text: 'My Personal OS uses React JS, TypeScript, and Cloud Firestore.' }
      ]
    });
    assert.strictEqual(rFollowUp.relatedProject?.slug, 'my-personal-os-personal-placement-management-system', 'Follow-up must preserve project from history');
    assert(/Cloud Firestore/i.test(rFollowUp.answer), 'Follow-up database query should cite Cloud Firestore for My Personal OS');

    const rRetired = generateAiAnswerLocal('Tell me about my Stock Trading Platform.', regressionState);
    assert(
      /\*\*?not\*\*? currently listed as an active published project/i.test(rRetired.answer) &&
      /learning-journey milestone/i.test(rRetired.answer),
      'Retired milestone project must not be presented as active project'
    );
    assert.strictEqual(rRetired.relatedProject, null, 'Retired milestone query must not attach wrong published project card');

    const rAdobe = generateAiAnswerLocal('Do I have professional experience at Adobe?', regressionState);
    assert(/no record|not listed|no professional experience/i.test(rAdobe.answer), 'Unsupported Adobe claim must be rejected honestly');
    assert.strictEqual(rAdobe.relatedProject, null, 'Non-project negative query must not attach relatedProject');

    const rSalary = generateAiAnswerLocal('What is my salary expectation?', regressionState);
    assert(/not (specified|available|listed)/i.test(rSalary.answer), 'Salary expectation must state unavailable');

    const rName = generateAiAnswerLocal('What is my full name?', regressionState);
    assert(rName.answer.includes('Ayush Prajapati') && !rName.answer.includes('Ayush  Prajapati'), 'Name must normalize extra whitespace');

    const rGh = generateAiAnswerLocal('What is my GitHub profile?', regressionState);
    assert(rGh.answer.includes('https://github.com/example-ayush'), 'GitHub link must match CMS');

    const rBadJsonAsk = await fetch(`${baseUrl}/api/public/ask-ai`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{bad-json'
    });
    assert.strictEqual(rBadJsonAsk.status, 400, 'Malformed JSON to /api/public/ask-ai must return 400 instead of 500');

    console.log('✓ [41/42] Comprehensive Ask Ayush AI regression tests (grounding, boundaries, follow-ups, malformed JSON) verified');
    passed++;

    // Test 42: Email Service, Direct Admin Inbox Reply, Note-Only Fallback & Contact Inquiry Owner Alerts
    const emailDbPath = path.join(__dirname, '../data/portfolio.emailtest.runtime.json');
    const emailUploadsDir = path.join(__dirname, '../uploads.emailtest.runtime');
    try {
      if (fs.existsSync(emailDbPath)) fs.unlinkSync(emailDbPath);
      if (fs.existsSync(emailUploadsDir)) fs.rmSync(emailUploadsDir, { recursive: true, force: true });

      const deliveredEmails = [];
      let failTransportOnce = false;
      const { server: emailServer, store: emailStore } = createPortfolioServer({
        port: 0,
        dataFilePath: emailDbPath,
        uploadsDir: emailUploadsDir,
        adminEmail: 'ayush-owner@example.dev',
        mailFrom: 'Ayush Prajapati <ayush-owner@example.dev>',
        sendEmailTransport: async (payload) => {
          if (failTransportOnce) {
            failTransportOnce = false;
            throw Object.assign(new Error('Simulated SMTP outage'), { statusCode: 502 });
          }
          deliveredEmails.push(payload);
          return { provider: 'custom', messageId: `msg-mail-${deliveredEmails.length}` };
        }
      });
      emailStore.upsertAdminUser('mail_admin', hashPassword('StrongMailAdmin#2026!'));
      await new Promise(resolve => emailServer.listen(0, '127.0.0.1', resolve));
      const emailBase = `http://127.0.0.1:${emailServer.address().port}`;

      try {
        // 42.1 Public contact submission persists message and notifies owner email
        const contactRes = await requestJson(emailBase, '/api/public/contact', {
          method: 'POST',
          body: {
            name: 'Rohit Prajapati',
            email: 'rohit@gmail.com',
            subject: 'Hiring Inquiry',
            message: 'Dear Ayush Prajapati, I would like to hire you for a Full-Stack role.'
          }
        });
        assert.strictEqual(contactRes.status, 201);
        assert.strictEqual(contactRes.data.ownerNotified, true);
        assert.strictEqual(deliveredEmails.length, 1);
        assert.strictEqual(deliveredEmails[0].to, 'ayush-owner@example.dev');
        assert.strictEqual(deliveredEmails[0].replyTo, 'rohit@gmail.com');
        assert.ok(deliveredEmails[0].subject.includes('Hiring Inquiry'));
        const inquiryId = contactRes.data.record.id;

        // 42.2 Even if outbound alert email fails temporarily, /contact still saves & returns 201
        failTransportOnce = true;
        const contactOnOutageRes = await requestJson(emailBase, '/api/public/contact', {
          method: 'POST',
          body: {
            name: 'Backup Visitor',
            email: 'visitor2@gmail.com',
            subject: 'Quick Question',
            message: 'Testing resilient contact persistence during email outage.'
          }
        });
        assert.strictEqual(contactOnOutageRes.status, 201);
        assert.strictEqual(contactOnOutageRes.data.ownerNotified, false);

        // Authenticate Admin
        const adminLoginRes = await requestJson(emailBase, '/api/auth/login', {
          method: 'POST',
          body: { username: 'mail_admin', password: 'StrongMailAdmin#2026!' }
        });
        assert.strictEqual(adminLoginRes.status, 200);
        const mailCookie = adminLoginRes.setCookie.split(';')[0];
        const mailCsrf = adminLoginRes.data.csrfToken;

        // 42.3 Summary exposes email capabilities cleanly
        const summaryRes = await requestJson(emailBase, '/api/admin/summary', {
          headers: { Cookie: mailCookie, 'X-CSRF-Token': mailCsrf }
        });
        assert.strictEqual(summaryRes.status, 200);
        assert.strictEqual(summaryRes.data.capabilities?.email?.configured, true);

        // 42.4 Unauthenticated or CSRF-missing direct reply must be rejected
        const blockedReplyRes = await requestJson(emailBase, `/api/admin/messages/${inquiryId}/reply`, {
          method: 'POST',
          headers: { Cookie: mailCookie },
          body: { subject: 'Re: Hiring Inquiry', replyText: 'Thanks Rohit!' }
        });
        assert.strictEqual(blockedReplyRes.status, 403);

        // 42.5 Failed email send must NOT falsely mark inquiry as replied
        failTransportOnce = true;
        const failedReplyRes = await requestJson(emailBase, `/api/admin/messages/${inquiryId}/reply`, {
          method: 'POST',
          headers: { Cookie: mailCookie, 'X-CSRF-Token': mailCsrf },
          body: { subject: 'Re: Hiring Inquiry', replyText: 'Will fail delivery.' }
        });
        assert.strictEqual(failedReplyRes.status, 502);
        const msgAfterFail = emailStore.getMessageByIdAdmin(inquiryId);
        assert.strictEqual(msgAfterFail.status, 'unread', 'Failed email send must not mark inquiry as replied');

        // 42.6 Valid direct email reply with custom subject + copy to owner succeeds & persists
        const directReplyRes = await requestJson(emailBase, `/api/admin/messages/${inquiryId}/reply`, {
          method: 'POST',
          headers: { Cookie: mailCookie, 'X-CSRF-Token': mailCsrf },
          body: {
            subject: 'Re: Full-Stack Interview Availability',
            replyText: 'Hi Rohit, thank you for reaching out! I am available tomorrow at 4 PM IST.',
            sendEmail: true,
            sendCopyToSelf: true
          }
        });
        assert.strictEqual(directReplyRes.status, 200);
        assert.strictEqual(directReplyRes.data.emailSent, true);
        assert.strictEqual(directReplyRes.data.copySentToOwner, true);
        assert.strictEqual(directReplyRes.data.message.status, 'replied');
        assert.strictEqual(directReplyRes.data.message.replies.length, 1);
        assert.strictEqual(directReplyRes.data.message.replies[0].sentViaEmail, true);

        const lastEmail = deliveredEmails[deliveredEmails.length - 1];
        assert.strictEqual(lastEmail.to, 'rohit@gmail.com');
        assert.strictEqual(lastEmail.replyTo, 'ayush-owner@example.dev');
        assert.strictEqual(lastEmail.subject, 'Re: Full-Stack Interview Availability');
        assert.deepStrictEqual(lastEmail.bcc, ['ayush-owner@example.dev']);

        // 42.7 Save Internal Note Only skips email sending while appending thread note
        const emailCountBeforeNote = deliveredEmails.length;
        const noteOnlyRes = await requestJson(emailBase, `/api/admin/messages/${inquiryId}/reply`, {
          method: 'POST',
          headers: { Cookie: mailCookie, 'X-CSRF-Token': mailCsrf },
          body: {
            replyText: 'Internal reminder: follow up on Friday.',
            sendEmail: false
          }
        });
        assert.strictEqual(noteOnlyRes.status, 200);
        assert.strictEqual(noteOnlyRes.data.emailSent, false);
        assert.strictEqual(deliveredEmails.length, emailCountBeforeNote, 'Note-only mode must not send email');
        assert.strictEqual(noteOnlyRes.data.message.replies.length, 2);
        assert.strictEqual(noteOnlyRes.data.message.replies[1].sentViaEmail, false);
      } finally {
        await new Promise(resolve => emailServer.close(resolve));
      }
    } finally {
      if (fs.existsSync(emailDbPath)) fs.unlinkSync(emailDbPath);
      if (fs.existsSync(emailUploadsDir)) fs.rmSync(emailUploadsDir, { recursive: true, force: true });
    }
    console.log('✓ [42/43] Email Service, Direct Admin Inbox Reply, Note-Only Fallback & Contact Alerts verified');
    passed++;

    // Test 43: Domain-Agnostic Dynamic /robots.txt, .me Switching, & AI Crawler Semantic SSR Injection
    const seoDbPath = path.join(__dirname, '../data/portfolio.seotest.runtime.json');
    const seoUploadsDir = path.join(__dirname, '../uploads.seotest.runtime');
    const seoDistDir = path.join(__dirname, '../dist.seotest.runtime');
    try {
      if (fs.existsSync(seoDbPath)) fs.unlinkSync(seoDbPath);
      if (fs.existsSync(seoUploadsDir)) fs.rmSync(seoUploadsDir, { recursive: true, force: true });
      fs.mkdirSync(seoDistDir, { recursive: true });
      fs.writeFileSync(
        path.join(seoDistDir, 'index.html'),
        '<!doctype html><html><head><title>Static</title><meta name="description" content="old" /></head><body><div id="root"></div></body></html>'
      );

      const { server: seoServer, store: seoStore } = createPortfolioServer({
        port: 0,
        dataFilePath: seoDbPath,
        uploadsDir: seoUploadsDir,
        clientDistDir: seoDistDir
      });
      seoStore.updateSettings({ canonicalUrl: '' });
      seoStore.updateProfile({
        name: 'Ayush Prajapati',
        displayName: 'Ayush Prajapati',
        learningJourney: [
          {
            id: 'ms-web-winner',
            title: 'Website Making Competition Winner',
            period: 'Sep 2025',
            description: 'Won 1st place at SISTec Bhopal.',
            spotlight: true
          }
        ]
      });
      seoStore.createProject({
        slug: 'public-ai-project',
        title: 'Public AI Portfolio Engine',
        shortDescription: 'Scalable full-stack portfolio built with React and Node.js.',
        status: 'published',
        technologies: ['React', 'Node.js']
      });
      seoStore.createProject({
        slug: 'secret-draft-seo',
        title: 'Secret Unpublished SEO Draft',
        shortDescription: 'Must never appear to search crawlers.',
        status: 'draft'
      });

      await new Promise(resolve => seoServer.listen(0, '127.0.0.1', resolve));
      const seoBase = `http://127.0.0.1:${seoServer.address().port}`;

      try {
        // 43.1 Dynamic robots.txt auto-adapts to current live host when canonicalUrl is empty
        const autoRobotsRes = await fetch(`${seoBase}/robots.txt`);
        const autoRobotsTxt = await autoRobotsRes.text();
        assert.strictEqual(autoRobotsRes.status, 200);
        assert.ok(autoRobotsTxt.includes(`Sitemap: ${seoBase}/sitemap.xml`), 'robots.txt must use active request origin when canonicalUrl is empty');
        assert.ok(autoRobotsTxt.includes('OAI-SearchBot') && autoRobotsTxt.includes('Disallow: /admin'));

        // 43.2 Switching canonicalUrl to .me custom domain dynamically updates robots.txt, sitemap.xml, canonical & AI SSR HTML
        seoStore.updateSettings({ canonicalUrl: 'https://ayushprajapati.me' });

        const meRobotsRes = await fetch(`${seoBase}/robots.txt`);
        const meRobotsTxt = await meRobotsRes.text();
        assert.ok(meRobotsTxt.includes('Sitemap: https://ayushprajapati.me/sitemap.xml'), 'robots.txt must adapt immediately to .me domain');

        const meSitemapRes = await fetch(`${seoBase}/sitemap.xml`);
        const meSitemapXml = await meSitemapRes.text();
        assert.ok(meSitemapXml.includes('<loc>https://ayushprajapati.me/</loc>'));
        assert.ok(!meSitemapXml.includes('ayushprajapati.dev'), 'Sitemap must not leak hardcoded .dev placeholder');

        const aiHomeRes = await fetch(`${seoBase}/`, {
          headers: { 'User-Agent': 'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; OAI-SearchBot/1.0' }
        });
        const aiHomeHtml = await aiHomeRes.text();
        assert.strictEqual(aiHomeRes.status, 200);
        assert.ok(aiHomeHtml.includes('<link rel="canonical" href="https://ayushprajapati.me/" />'));
        assert.ok(aiHomeHtml.includes('"@type":"Person"'), 'AI crawler must receive Person schema JSON-LD');
        assert.ok(aiHomeHtml.includes('Public AI Portfolio Engine'), 'AI crawler SSR HTML must expose live published projects');
        assert.ok(aiHomeHtml.includes('Website Making Competition Winner'), 'AI crawler SSR HTML must expose live milestones');
        assert.ok(!aiHomeHtml.includes('Secret Unpublished SEO Draft'), 'Draft projects must never leak to crawlers');

        const aiAdminRes = await fetch(`${seoBase}/admin`, {
          headers: { 'User-Agent': 'Googlebot/2.1 (+http://www.google.com/bot.html)' }
        });
        const aiAdminHtml = await aiAdminRes.text();
        assert.ok(aiAdminHtml.includes('content="noindex, nofollow"'), '/admin must serve noindex, nofollow to crawlers');
      } finally {
        await new Promise(resolve => seoServer.close(resolve));
      }
    } finally {
      if (fs.existsSync(seoDbPath)) fs.unlinkSync(seoDbPath);
      if (fs.existsSync(seoUploadsDir)) fs.rmSync(seoUploadsDir, { recursive: true, force: true });
      if (fs.existsSync(seoDistDir)) fs.rmSync(seoDistDir, { recursive: true, force: true });
    }
    console.log('✓ [43/43] Dynamic /robots.txt, .me custom-domain adaptability & AI crawler SSR verified');
    passed++;

    // TEST 44: Pre-Deployment Hardening (ALLOW_FILE_DB_FALLBACK, learningJourney base64, sync validation, LeetCode handle, Analytics DATA_DIR)
    const os = require('os');
    const { connectMongoDB } = require('../src/config/db');
    const { extractLeetCodeUsername } = require('../src/services/leetcodeService');
    const { PortfolioDataStore } = require('../src/repositories/portfolioRepository');
    const hardenDir = fs.mkdtempSync(path.join(os.tmpdir(), 'argon-harden-'));
    try {
      await assert.rejects(
        () => connectMongoDB('', null, { allowFileFallback: false }),
        /MONGODB_URI is required/i,
        'connectMongoDB must fail fast when allowFileFallback=false and MONGODB_URI is empty'
      );
      await assert.rejects(
        () => connectMongoDB('mongodb://127.0.0.1:1/nonexistent_test_db', null, { allowFileFallback: false, serverSelectionTimeoutMS: 250 }),
        /ECONNREFUSED|timed out|selection|connect/i,
        'connectMongoDB must fail fast when allowFileFallback=false and MongoDB is unreachable'
      );

      assert.strictEqual(extractLeetCodeUsername('https://leetcode.com/u/custom_dev/'), 'custom_dev');
      assert.strictEqual(extractLeetCodeUsername('validHandle_99'), 'validHandle_99');

      const samplePngBase64 = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
      const svgDataUrl = 'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciPjwvc3ZnPg==';
      const hDb = path.join(hardenDir, 'portfolio.json');
      const hUploads = path.join(hardenDir, 'uploads');
      const hStore = new PortfolioDataStore(hDb, hUploads);
      hStore.syncPortfolioState({
        profile: {
          learningJourney: [
            { id: 'ms-1', title: 'Gallery Test', images: [samplePngBase64, svgDataUrl], spotlight: true }
          ]
        }
      });
      const savedJourneyImg = hStore.getProfile().learningJourney[0].images;
      assert.ok(savedJourneyImg[0].startsWith('/uploads/milestone_img_'), 'Raster base64 in learningJourney must offload to /uploads/');
      assert.ok(savedJourneyImg[1].startsWith('data:image/svg+xml;base64,'), 'Inline vector SVG visuals must stay intact');

      assert.throws(
        () => hStore.syncPortfolioState({ skills: 'invalid-non-array' }),
        /Skills payload must be an array/i
      );
      assert.throws(
        () => hStore.syncPortfolioState({ messages: 'invalid-non-array' }),
        /Messages payload must be an array/i
      );

      const originalDataDir = path.dirname(analyticsFilePath);
      analyticsService.configureDataDir(hardenDir);
      analyticsService.recordEvent({ type: 'page_view', path: '/test-dir' });
      await analyticsService.persistNow();
      assert.ok(fs.existsSync(path.join(hardenDir, 'analytics.json')), 'Analytics must honor custom DATA_DIR');
      analyticsService.configureDataDir(originalDataDir);
    } finally {
      if (fs.existsSync(hardenDir)) fs.rmSync(hardenDir, { recursive: true, force: true });
    }
    console.log('✓ [44/44] Pre-deployment hardening (fallback guard, learningJourney offload, sync validation, DATA_DIR) verified');
    passed++;

    // Test 45: Split-Origin Deployment Portability (Trailing-Slash CORS, SameSite=None, PUBLIC_SITE_URL, Broken Upload Healing)
    const splitDir = path.join(__dirname, '../data/split-deploy-test.runtime');
    if (fs.existsSync(splitDir)) fs.rmSync(splitDir, { recursive: true, force: true });
    fs.mkdirSync(splitDir, { recursive: true });
    const splitDbPath = path.join(splitDir, 'portfolio.json');
    fs.writeFileSync(
      splitDbPath,
      JSON.stringify({
        profile: {
          name: 'Test Owner',
          learningJourney: [
            { id: 'ms-heal', title: 'Test', images: ['/uploads/milestone_img_1796802636144_927.jpg'] }
          ]
        },
        projects: [],
        skills: [],
        certificates: [],
        resumes: [],
        media: [],
        messages: [],
        settings: { canonicalUrl: '' },
        uiLabels: {},
        users: []
      })
    );

    const { server: splitServer, store: splitStore } = createPortfolioServer({
      port: 0,
      nodeEnv: 'production',
      sessionSecret: 'VerifiedSplitDeploySecret#2026!',
      clientOrigin: 'https://portfolio-frontend.vercel.app/, https://ayushprajapati.me/',
      publicSiteUrl: 'https://portfolio-frontend.vercel.app/',
      cookieSameSite: 'None',
      cookieSecure: true,
      trustProxy: true,
      dataFilePath: splitDbPath,
      uploadsDir: path.join(splitDir, 'uploads')
    });
    splitStore.upsertAdminUser('split_admin', hashPassword('SplitAdminPass#2026!'));
    await new Promise(resolve => splitServer.listen(0, '127.0.0.1', resolve));
    const splitBase = `http://127.0.0.1:${splitServer.address().port}`;
    try {
      // 45.1 Broken milestone /uploads/ reference must auto-heal to verified Cloudinary asset
      const healedImgs = splitStore.getProfile().learningJourney[0].images;
      assert.strictEqual(
        healedImgs[0],
        'https://res.cloudinary.com/drbehqnnv/image/upload/v1796735462/mmkj9yi4preskt4v7yl9.jpg',
        'Broken local milestone upload path must auto-heal to verified Cloudinary URL'
      );

      // 45.2 Trailing-slash CLIENT_ORIGIN must allow exact origin without trailing slash
      const corsRes = await fetch(`${splitBase}/api/health`, {
        headers: { Origin: 'https://portfolio-frontend.vercel.app' }
      });
      assert.strictEqual(
        corsRes.headers.get('access-control-allow-origin'),
        'https://portfolio-frontend.vercel.app',
        'CORS must allow Vercel origin even when CLIENT_ORIGIN had a trailing slash'
      );
      assert.strictEqual(corsRes.headers.get('access-control-allow-credentials'), 'true');

      // 45.3 Cross-origin SameSite=None + Secure cookie attribute on login
      const splitLogin = await requestJson(splitBase, '/api/auth/login', {
        method: 'POST',
        body: { username: 'split_admin', password: 'SplitAdminPass#2026!' }
      });
      assert.strictEqual(splitLogin.status, 200);
      assert.ok(splitLogin.setCookie && splitLogin.setCookie.includes('SameSite=None'), 'Cookie must honor SameSite=None');
      assert.ok(splitLogin.setCookie && splitLogin.setCookie.includes('Secure'), 'Cookie must include Secure when SameSite=None');

      // 45.4 PUBLIC_SITE_URL must drive /robots.txt and /sitemap.xml when canonicalUrl is blank
      const splitRobots = await fetch(`${splitBase}/robots.txt`);
      const splitRobotsTxt = await splitRobots.text();
      assert.ok(splitRobotsTxt.includes('Sitemap: https://portfolio-frontend.vercel.app/sitemap.xml'));

      const splitSitemap = await fetch(`${splitBase}/sitemap.xml`);
      const splitSitemapXml = await splitSitemap.text();
      assert.ok(splitSitemapXml.includes('<loc>https://portfolio-frontend.vercel.app/</loc>'));
    } finally {
      await new Promise(resolve => splitServer.close(resolve));
      if (fs.existsSync(splitDir)) fs.rmSync(splitDir, { recursive: true, force: true });
    }
    console.log('✓ [45/45] Split-origin deployment portability (trailing-slash CORS, SameSite=None, PUBLIC_SITE_URL, asset healing) verified');
    passed++;

    console.log(`\nALL ${passed}/45 BACKEND & SECURITY TESTS PASSED.`);
  } finally {
    analyticsService.configureDataDir(path.dirname(analyticsFilePath));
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

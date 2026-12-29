const { test } = require('node:test');
const assert = require('node:assert/strict');
const ts = require('typescript');
const fs = require('node:fs');
const Module = require('node:module');
function config() {
 const filename = require('node:path').resolve('next.config.ts');
 const loaded = new Module(filename, module); loaded.filename = filename; loaded.paths = module.paths;
 loaded._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, filename);
 return loaded.exports.default('phase-production-build');
}
test('HTML routes receive restrictive browser headers including nonce CSP in middleware, COOP/CORP, and framing protection', async () => {
 const prevNodeEnv = process.env.NODE_ENV;
 process.env.NODE_ENV = 'production';
 try {
  const cfg = config();
  assert.equal(cfg.productionBrowserSourceMaps, false);
  const rules = await cfg.headers?.();
  assert.ok(Array.isArray(rules));
  const headers = Object.fromEntries(rules.find(r => r.source === '/:path*').headers.map(h => [h.key, h.value]));
  assert.equal(headers['X-Frame-Options'], 'DENY');
  assert.equal(headers['Cross-Origin-Opener-Policy'], 'same-origin-allow-popups');
  assert.equal(headers['Cross-Origin-Resource-Policy'], 'same-site');
  assert.equal(headers['X-Permitted-Cross-Domain-Policies'], 'none');
  assert.equal(headers['Content-Security-Policy'], undefined);
  assert.match(headers['Strict-Transport-Security'], /max-age=/);
  const { contentSecurityPolicy } = await import(require('node:url').pathToFileURL(require('node:path').resolve('security.config.mjs')).href);
  const csp = contentSecurityPolicy('unit-nonce');
  assert.match(csp, /script-src 'self' 'nonce-unit-nonce' /);
  assert.match(csp, /frame-ancestors 'none'/);
  assert.match(csp, /https:\/\/challenges\.cloudflare\.com/);
  assert.match(csp, /upgrade-insecure-requests/);
  const mwSrc = fs.readFileSync(require('node:path').resolve('src/middleware.ts'), 'utf8');
  assert.match(mwSrc, /response\.headers\.set\(['"]Content-Security-Policy['"],\s*policy\)/);
 } finally {
  process.env.NODE_ENV = prevNodeEnv;
 }
});
test('middleware attaches X-Robots-Tag noindex/nofollow/noarchive on /admin routes and admin host', () => {
 const mwSrc = fs.readFileSync(require('node:path').resolve('src/middleware.ts'), 'utf8');
 assert.match(mwSrc, /isAdminPath/);
 assert.match(mwSrc, /X-Robots-Tag.*noindex, nofollow, noarchive/);
 assert.match(mwSrc, /resolveHostRouteAction/);
});
test('adminHost isolates /admin to the dedicated admin subdomain when ADMIN_HOSTNAME is configured', () => {
 const filename = require('node:path').resolve('src/lib/adminHost.ts');
 const loaded = new Module(filename, module); loaded.filename = filename; loaded.paths = module.paths;
 loaded._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, filename);
 const { normalizeHostname, isAdminPath, resolveHostRouteAction } = loaded.exports;

 assert.equal(normalizeHostname('ERP.WhisperingWoods.vn:443'), 'erp.whisperingwoods.vn');
 assert.equal(normalizeHostname('https://erp.whisperingwoods.vn/admin'), 'erp.whisperingwoods.vn');
 assert.equal(normalizeHostname('[::1]:3000'), '::1');
 assert.equal(isAdminPath('/admin'), true);
 assert.equal(isAdminPath('/ADMIN/dang-nhap'), true);
 assert.equal(isAdminPath('/administrator-guide'), false);

 // Single-host mode (dev/staging): no split enforced
 assert.equal(resolveHostRouteAction({ adminHostname: null, storeHostname: 'localhost', requestHost: 'localhost:3000', pathname: '/admin' }), 'pass');
 assert.equal(resolveHostRouteAction({ adminHostname: 'localhost', storeHostname: 'localhost', requestHost: 'localhost:3000', pathname: '/admin' }), 'pass');

 // Split-host mode: Storefront host returns 404 on /admin*, passes Storefront paths
 assert.equal(resolveHostRouteAction({ adminHostname: 'erp.whisperingwoods.vn', storeHostname: 'whisperingwoods.vn', requestHost: 'whisperingwoods.vn', pathname: '/admin' }), 'not_found');
 assert.equal(resolveHostRouteAction({ adminHostname: 'erp.whisperingwoods.vn', storeHostname: 'whisperingwoods.vn', requestHost: 'whisperingwoods.vn', pathname: '/admin/dang-nhap' }), 'not_found');
 assert.equal(resolveHostRouteAction({ adminHostname: 'erp.whisperingwoods.vn', storeHostname: 'whisperingwoods.vn', requestHost: 'www.whisperingwoods.vn', pathname: '/ADMIN/don-hang' }), 'not_found');
 assert.equal(resolveHostRouteAction({ adminHostname: 'erp.whisperingwoods.vn', storeHostname: 'whisperingwoods.vn', requestHost: 'whisperingwoods.vn', pathname: '/san-pham' }), 'pass');

 // Split-host mode: Admin host redirects / -> /admin, allows /admin* & system pages, 404s storefront paths
 assert.equal(resolveHostRouteAction({ adminHostname: 'erp.whisperingwoods.vn', storeHostname: 'whisperingwoods.vn', requestHost: 'erp.whisperingwoods.vn', pathname: '/' }), 'redirect_admin');
 assert.equal(resolveHostRouteAction({ adminHostname: 'erp.whisperingwoods.vn', storeHostname: 'whisperingwoods.vn', requestHost: 'erp.whisperingwoods.vn:443', pathname: '/admin/don-hang' }), 'pass');
 assert.equal(resolveHostRouteAction({ adminHostname: 'erp.whisperingwoods.vn', storeHostname: 'whisperingwoods.vn', requestHost: 'erp.whisperingwoods.vn', pathname: '/forbidden' }), 'pass');
 assert.equal(resolveHostRouteAction({ adminHostname: 'erp.whisperingwoods.vn', storeHostname: 'whisperingwoods.vn', requestHost: 'erp.whisperingwoods.vn', pathname: '/san-pham' }), 'not_found');
 assert.equal(resolveHostRouteAction({ adminHostname: 'erp.whisperingwoods.vn', storeHostname: 'whisperingwoods.vn', requestHost: 'erp.whisperingwoods.vn', pathname: '/dang-nhap' }), 'not_found');
});
test('optional staging proxy preserves the API prefix and uses the configured upstream only', async () => {
 process.env.API_PROXY_TARGET = 'https://staging-api.example';
 try { const rules = await config().rewrites?.(); assert.deepEqual(rules, [{ source: '/api/v1/:path*', destination: 'https://staging-api.example/api/v1/:path*' }]); }
 finally { delete process.env.API_PROXY_TARGET; }
});
test('server-rendered JSON-LD preserves product text without creating executable HTML nodes', () => {
 const filename = require('node:path').resolve('src/components/ui/JsonLd.tsx');
 const loaded = new Module(filename, module); loaded.filename = filename; loaded.paths = module.paths;
 loaded._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } }).outputText, filename);
 const React = require('react'); const { renderToStaticMarkup } = require('react-dom/server');
 const data = { name: '</script><script>alert(1)</script>', description: '<img src=x onerror=alert(1)>' };
 const html = renderToStaticMarkup(React.createElement(loaded.exports.JsonLd, { data }));
 assert.equal((html.match(/<script/g) ?? []).length, 1);
 assert.equal(html.includes('<img'), false);
 assert.deepEqual(JSON.parse(html.slice(html.indexOf('>') + 1, html.lastIndexOf('</script>'))), data);
});

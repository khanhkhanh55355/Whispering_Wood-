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
test('HTML routes receive restrictive browser headers including CSP and framing protection', async () => {
 const rules = await config().headers?.();
 assert.ok(Array.isArray(rules));
 const headers = Object.fromEntries(rules.find(r => r.source === '/:path*').headers.map(h => [h.key, h.value]));
 assert.equal(headers['X-Frame-Options'], 'DENY');
 assert.match(headers['Content-Security-Policy'], /frame-ancestors 'none'/);
 assert.match(headers['Content-Security-Policy'], /https:\/\/challenges.cloudflare.com/);
 assert.match(headers['Strict-Transport-Security'], /max-age=/);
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

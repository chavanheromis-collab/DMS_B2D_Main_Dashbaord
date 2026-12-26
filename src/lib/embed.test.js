import test from 'node:test'
import assert from 'node:assert/strict'
import {
  DEFAULT_EMBED_WIDTH,
  EMBED_SANDBOX,
  cleanEmbedUrl,
  embedGeometry,
  embedHost,
  embedOf,
  embedProblem,
} from './embed.js'

const LINK = 'https://reports.example.com/report.html?b=MAIN&k=abc123&p=today'

test('a pasted link keeps every part of its query', () => {
  assert.equal(cleanEmbedUrl(`  ${LINK}\n`), LINK)
})

test('a pasted iframe snippet gives up its address', () => {
  const html = `<iframe width="600" src="${LINK.replace(/&/g, '&amp;')}" height="400"></iframe>`
  assert.equal(cleanEmbedUrl(html), LINK)
  assert.equal(cleanEmbedUrl(`<iframe src='${LINK}'></iframe>`), LINK)
})

test('a link without its scheme is taken as https', () => {
  assert.equal(cleanEmbedUrl('reports.example.com/today'), 'https://reports.example.com/today')
  assert.equal(cleanEmbedUrl('//reports.example.com/x'), 'https://reports.example.com/x')
})

test('nothing but a web page can reach the frame', () => {
  for (const bad of [
    'javascript:alert(1)',
    'javascript://example.com/%0aalert(1)',
    'data:text/html,<script>alert(1)</script>',
    '<iframe src="javascript:alert(1)"></iframe>',
    'file:///c:/x.html',
    'blob:https://example.com/1',
    'http://reports.example.com',
    'https://user:pass@example.com',
    'not a link',
    'hello',
  ]) {
    assert.equal(cleanEmbedUrl(bad), '', bad)
    assert.ok(embedProblem(bad), bad)
  }
})

test('a local dev server may be plain http', () => {
  assert.equal(cleanEmbedUrl('http://localhost:3000/x'), 'http://localhost:3000/x')
})

test('the app does not frame itself', () => {
  assert.equal(cleanEmbedUrl('https://dash.example.com/d/pg_1', 'https://dash.example.com'), '')
  assert.ok(embedProblem('https://dash.example.com/d/pg_1', 'https://dash.example.com'))
})

test('an ordinary page is not an embed', () => {
  assert.equal(embedOf(null), null)
  assert.equal(embedOf({ widgets: [] }), null)
  assert.equal(embedOf({ embedUrl: '' }), null)
  assert.equal(embedProblem(''), '')
})

test('a page with a link says how to draw it', () => {
  assert.deepEqual(embedOf({ embedUrl: LINK }), { url: LINK, fit: 'fill', width: DEFAULT_EMBED_WIDTH, bar: true })
  assert.deepEqual(embedOf({ embedUrl: LINK, embedFit: 'scale', embedWidth: '1400', embedBar: false }), {
    url: LINK,
    fit: 'scale',
    width: 1400,
    bar: false,
  })
})

test('a zoomed frame covers its box exactly', () => {
  for (const box of [{ width: 1848, height: 900 }, { width: 800, height: 600 }]) {
    const f = embedGeometry({ fit: 'scale', width: 1100 }, box)
    assert.equal(f.width, 1100)
    assert.ok(Math.abs(f.width * f.scale - box.width) < 0.001)
    assert.ok(Math.abs(f.height * f.scale - box.height) < 0.001)
  }
})

test('a phone gets the site’s own layout, not a shrunken desktop', () => {
  assert.equal(embedGeometry({ fit: 'scale', width: 1100 }, { width: 390, height: 700 }).scale, 1)
  assert.equal(embedGeometry({ fit: 'fill', width: 1100 }, { width: 1848, height: 900 }).scale, 1)
})

test('the framed site cannot take over the tab', () => {
  assert.ok(!EMBED_SANDBOX.includes('top-navigation'))
})

test('the host names a new page', () => {
  assert.equal(embedHost('https://www.example.com/x'), 'example.com')
})

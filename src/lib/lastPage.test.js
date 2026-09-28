import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

import { backToDashboard, rememberPage } from './lastPage.js'

function memory() {
  const bag = {}
  return { getItem: (k) => bag[k] ?? null, setItem: (k, v) => (bag[k] = String(v)), removeItem: (k) => delete bag[k] }
}

const pages = [
  { id: 'p_home' }, // no space: the first dashboard
  { id: 'p_sales', space: 'sales' },
  { id: 'p_sales2', space: 'sales' },
]

test('back from the admin panel goes to the page last open in that dashboard', () => {
  const storage = memory()
  rememberPage('sales', 'p_sales2', { storage })
  rememberPage('main', 'p_home', { storage })
  assert.equal(backToDashboard('sales', pages, { storage }), '/d/p_sales2')
  assert.equal(backToDashboard('main', pages, { storage }), '/d/p_home')
})

test('never to the root, which is the chooser of every dashboard', () => {
  const storage = memory()
  assert.equal(backToDashboard('sales', pages, { storage }), '/s/sales', 'nothing remembered: the dashboard itself')
  rememberPage('sales', 'p_gone', { storage })
  assert.equal(backToDashboard('sales', pages, { storage }), '/s/sales', 'a deleted page is not trusted')
  rememberPage('sales', 'p_home', { storage })
  assert.equal(backToDashboard('sales', pages, { storage }), '/s/sales', 'nor one in another dashboard')
  assert.equal(backToDashboard('', pages, { storage }), '/s/main')
})

test('the admin arrow uses it, and every page opened is remembered', () => {
  const read = (p) => fs.readFileSync(path.join(process.cwd(), p), 'utf8')
  const admin = read('src/pages/Admin.jsx')
  assert.ok(admin.includes('to={backToDashboard(spaceId, allPages)}'))
  assert.ok(!admin.includes('to="/"\n          title="Back to dashboard"'))
  assert.ok(read('src/pages/Dashboard.jsx').includes('rememberPage(spaceId, page.id)'))
})

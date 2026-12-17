import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { localeSchema, localize } from '@banlis/shared'
import { expect, it } from 'vitest'

it('defaults to Arabic RTL and supplies matching English LTR labels', () => {
  const ar = localize()
  const en = localize(localeSchema.parse('en'))
  expect(localeSchema.parse(undefined)).toBe('ar')
  expect(ar).toMatchObject({ locale: 'ar', direction: 'rtl' })
  expect(en).toMatchObject({ locale: 'en', direction: 'ltr' })
  expect(Object.keys(ar.strings).sort()).toEqual(Object.keys(en.strings).sort())
  for (const label of Object.values(ar.strings)) expect(label).toMatch(/\p{Script=Arabic}/u)
  for (const label of Object.values(en.strings)) expect(label).toMatch(/[a-z]/i)
})

it('keeps tracked text free of prohibited branding and dotenv values', () => {
  const root = new URL('../../../', import.meta.url)
  const files = execFileSync('git', ['ls-files', '-z'], { cwd: fileURLToPath(root), encoding: 'utf8' })
    .split('\0').filter(Boolean)
  expect(files).toContain('pnpm-lock.yaml')
  const prohibited = new RegExp(['Milind', 'Soni'].join('\\s+') + '|' + ['Ol', 'lama'].join(''), 'i')
  const violations: string[] = []
  for (const file of files) {
    const bytes = readFileSync(join(fileURLToPath(root), file))
    if (/(^|\/)\.env($|\.)/.test(file)) {
      if (!file.endsWith('.example') || bytes.toString().split(/\r?\n/).some(line =>
        /^\s*(?:export\s+)?\w+\s*=/.test(line) && !/^\s*(?:export\s+)?\w+\s*=\s*(?:''|"")?\s*(?:#.*)?$/.test(line)))
        violations.push(file)
    }
    if (!bytes.includes(0) && prohibited.test(bytes.toString())) violations.push(file)
  }
  expect(violations).toEqual([])
})

import { test, expect } from '@playwright/test'
import { safeHttpUrl } from '../src/lib/safeUrl'
import { normalizeUrl } from '../src/lib/url'

// URL protocol checks (security audit: CampaignLinks, N6, N7). Pure logic, no
// browser: the helper must let only absolute http(s) URLs reach an href.

test.describe('safeHttpUrl', () => {
  test('passes http and https URLs', () => {
    expect(safeHttpUrl('https://www.dndbeyond.com/characters/1')).toBe('https://www.dndbeyond.com/characters/1')
    expect(safeHttpUrl('http://example.com/a?b=1#c')).toBe('http://example.com/a?b=1#c')
    expect(safeHttpUrl('HTTPS://Example.com')).toBe('https://example.com/')
    expect(safeHttpUrl('  https://example.com/x  ')).toBe('https://example.com/x')
  })

  test('rejects script and data protocols', () => {
    for (const bad of [
      'javascript:alert(1)',
      'JaVaScRiPt:alert(1)',
      ' JaVaScRiPt:alert(1)',
      '\tjavascript:alert(1)',
      '\u0001javascript:alert(1)',
      '\u0000javascript:alert(1)',
      'java\tscript:alert(1)',
      'java\nscript:alert(1)',
      'java\rscript:alert(1)',
      'javascript\u0000:alert(1)',
      'vbscript:msgbox(1)',
      'data:text/html,<script>alert(1)</script>',
      'DATA:text/html;base64,PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg==',
      'blob:https://example.com/1234',
      'file:///etc/passwd',
      'ftp://example.com/file',
      'mailto:someone@example.com',
      'tel:+15555550100',
    ]) {
      expect(safeHttpUrl(bad), JSON.stringify(bad)).toBeNull()
    }
  })

  test('rejects relative, empty, and malformed input', () => {
    for (const bad of ['', '   ', '/campaign/1', '#/campaign/1', '//example.com/x', 'example.com', 'https://', 'not a url']) {
      expect(safeHttpUrl(bad), JSON.stringify(bad)).toBeNull()
    }
  })

  test('rejects non-string input without throwing', () => {
    for (const bad of [null, undefined, 42, {}, ['https://example.com']]) {
      expect(safeHttpUrl(bad)).toBeNull()
    }
  })

  test('the returned href is the browser-resolved form, so tabs and newlines inside a host are removed', () => {
    expect(safeHttpUrl('https://exa\tmple.com/')).toBe('https://example.com/')
  })
})

test.describe('normalizeUrl', () => {
  test('adds https:// to a bare host and keeps http(s) input as typed', () => {
    expect(normalizeUrl('dndbeyond.com')).toBe('https://dndbeyond.com')
    expect(normalizeUrl(' https://example.com ')).toBe('https://example.com')
  })

  test('rejects other schemes, including obfuscated ones', () => {
    for (const bad of ['javascript:alert(1)', ' JaVaScRiPt:alert(1)', 'data:text/html,x', 'vbscript:x', '', '   ']) {
      expect(normalizeUrl(bad), JSON.stringify(bad)).toBeNull()
    }
  })

  test('never returns a value that fails the render-time check', () => {
    for (const raw of ['java\tscript:alert(1)', '\u0001javascript:alert(1)', 'exa mple.com', 'https://', 'a:b']) {
      const out = normalizeUrl(raw)
      if (out !== null) expect(safeHttpUrl(out), JSON.stringify(raw)).not.toBeNull()
    }
  })
})

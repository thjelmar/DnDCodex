import { test, expect } from '@playwright/test'
import { generateJoinCode } from '../src/lib/joinCode'

// New invite codes (T-297): long, readable, and from the secure random generator.

test('a new invite code has ten readable characters', () => {
  const codes = Array.from({ length: 500 }, generateJoinCode)
  for (const code of codes) expect(code).toMatch(/^[A-HJKMNP-Z2-9]{10}$/)
  expect(new Set(codes).size).toBe(codes.length)
})

test('a new invite code does not depend on Math.random', () => {
  const real = Math.random
  Math.random = () => 0
  try {
    expect(generateJoinCode()).not.toBe(generateJoinCode())
  } finally {
    Math.random = real
  }
})

import { describe, expect, it } from 'vitest'
import { normalizeSupabaseUrl, supabaseUrlShape } from './supabase-url'

describe('normalizeSupabaseUrl', () => {
  it('keeps a project URL as it is', () => {
    expect(normalizeSupabaseUrl('https://abc.supabase.co')).toBe('https://abc.supabase.co')
  })

  it('drops the REST path pasted from the dashboard — the live sign-in failure', () => {
    expect(normalizeSupabaseUrl('https://abc.supabase.co/rest/v1/')).toBe('https://abc.supabase.co')
    expect(normalizeSupabaseUrl('https://abc.supabase.co/rest/v1')).toBe('https://abc.supabase.co')
  })

  it('drops trailing slashes, other paths and whitespace', () => {
    expect(normalizeSupabaseUrl(' https://abc.supabase.co/ ')).toBe('https://abc.supabase.co')
    expect(normalizeSupabaseUrl('https://abc.supabase.co/auth/v1')).toBe('https://abc.supabase.co')
  })

  it('reads something unusable as not configured', () => {
    expect(normalizeSupabaseUrl('abc.supabase.co')).toBe('')
    expect(normalizeSupabaseUrl('ftp://abc.supabase.co')).toBe('')
    expect(normalizeSupabaseUrl(undefined)).toBe('')
  })
})

describe('supabaseUrlShape', () => {
  it('reports whether the value needed correcting, without revealing it', () => {
    expect(supabaseUrlShape(undefined)).toBe('unset')
    expect(supabaseUrlShape('https://abc.supabase.co')).toBe('ok')
    expect(supabaseUrlShape('https://abc.supabase.co/rest/v1/')).toBe('corrected')
    expect(supabaseUrlShape('not a url')).toBe('invalid')
  })
})

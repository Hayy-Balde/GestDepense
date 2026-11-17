import { describe, expect, it } from 'vitest'
import { passwordPolicyError } from './passwordPolicy'

describe('passwordPolicyError (miroir de la règle serveur)', () => {
  it('refuse les mots de passe trop courts', () => {
    expect(passwordPolicyError('Abc1!')).toMatch(/12 caractères/)
  })
  it('exige majuscule, minuscule, chiffre et symbole', () => {
    expect(passwordPolicyError('abcdefghijk1!')).toMatch(/majuscule/)
    expect(passwordPolicyError('Abcdefghijkl!')).toMatch(/chiffre/)
    expect(passwordPolicyError('Abcdefghijk12')).toMatch(/symbole/)
  })
  it('accepte un mot de passe conforme', () => {
    expect(passwordPolicyError('Correct-Horse-9')).toBeNull()
  })
})

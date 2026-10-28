import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { afterEach } from 'vitest'

// `globals: true` active `cleanup` automatiquement, mais le laisser explicite
// évite qu'un test oublie de démonter et que le DOM fuite vers le suivant.
afterEach(() => {
  cleanup()
})

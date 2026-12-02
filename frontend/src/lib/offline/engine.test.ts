import 'fake-indexeddb/auto'
import axios, { AxiosError, AxiosHeaders, type AxiosResponse, type InternalAxiosRequestConfig } from 'axios'
import { beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { discardWrite, flushQueue, installOffline, refreshQueue, retryWrite, setOfflineUser, warmCache } from './engine'
import { idbAll, idbDelete } from './idb'
import { useOfflineStore, type QueuedWrite } from './store'

/** API simulée : `reachable = false` reproduit une coupure réseau. */
const server = {
  reachable: true,
  handler: (() => ({ status: 200, data: {} })) as (config: InternalAxiosRequestConfig) => { status: number; data: unknown },
  requests: [] as InternalAxiosRequestConfig[],
}

function respond(config: InternalAxiosRequestConfig): Promise<AxiosResponse> {
  if (!server.reachable) {
    return Promise.reject(new AxiosError('Network Error', AxiosError.ERR_NETWORK, config))
  }
  server.requests.push(config)
  const { status, data } = server.handler(config)
  const response: AxiosResponse = { status, data, statusText: String(status), headers: new AxiosHeaders(), config, request: {} }
  if (status >= 400) {
    return Promise.reject(new AxiosError(`HTTP ${status}`, AxiosError.ERR_BAD_REQUEST, config, {}, response))
  }
  return Promise.resolve(response)
}

const api = axios.create({ baseURL: 'https://api.test/api/v1', adapter: respond })

beforeAll(() => {
  installOffline(api, { pingUrl: '' })
})

beforeEach(async () => {
  for (const w of await idbAll<QueuedWrite>('queue')) await idbDelete('queue', w.id)
  localStorage.setItem('auth_token', 'jeton')
  setOfflineUser('u1')
  server.reachable = true
  server.requests = []
  server.handler = () => ({ status: 200, data: {} })
  useOfflineStore.setState({ online: true, queue: [], authRequired: false })
  await refreshQueue()
})

const header = (config: InternalAxiosRequestConfig, name: string) => AxiosHeaders.from(config.headers).get(name)
/** Écritures reçues par l'API (le préchargement du cache ajoute des GET). */
const writes = () => server.requests.filter((r) => r.method !== 'get')
const lastWrite = () => writes()[writes().length - 1]!

describe('lecture hors ligne', () => {
  it('renvoie la dernière copie quand le réseau tombe', async () => {
    server.handler = () => ({ status: 200, data: { data: [{ id: 'e1', title: 'Pain' }] } })
    await api.get('/expenses', { params: { month: 12, year: 2026 } })
    await new Promise((r) => setTimeout(r, 20))

    server.reachable = false
    const res = await api.get('/expenses', { params: { year: 2026, month: 12 } })

    expect(res.data).toEqual({ data: [{ id: 'e1', title: 'Pain' }] })
    expect(res.headers['x-fintrack-offline']).toBe('cache')
    expect(useOfflineStore.getState().online).toBe(false)
  })

  it('précharge les listes des formulaires sans visite préalable', async () => {
    server.handler = (config) => ({ status: 200, data: { data: [{ id: `${config.url}-1` }] } })
    await warmCache(true)
    await new Promise((r) => setTimeout(r, 20))

    server.reachable = false
    const res = await api.get('/caisses')
    expect(res.data).toEqual({ data: [{ id: '/caisses-1' }] })
  })

  it('échoue normalement sans copie locale', async () => {
    server.reachable = false
    await expect(api.get('/jamais-vu')).rejects.toMatchObject({ code: AxiosError.ERR_NETWORK })
  })
})

describe('saisie hors ligne puis synchronisation', () => {
  it('met la dépense en attente puis la rejoue avec la même clé', async () => {
    server.reachable = false
    const res = await api.post('/expenses', { title: 'Taxi', amount: 12 })

    expect(res.status).toBe(202)
    expect(res.data.offline).toBe(true)
    const [queued] = useOfflineStore.getState().queue
    expect(queued?.label).toBe('Nouvelle dépense « Taxi · 12 »')

    server.reachable = true
    server.handler = () => ({ status: 201, data: { message: 'ok' } })
    await flushQueue()

    expect(writes()).toHaveLength(1)
    expect(header(writes()[0]!, 'Idempotency-Key')).toBe(queued?.idempotencyKey)
    expect(useOfflineStore.getState().queue).toHaveLength(0)
  })

  it('rejoue dans l’ordre de saisie et s’arrête si le réseau retombe', async () => {
    server.reachable = false
    await api.post('/expenses', { title: 'A', amount: 1 })
    await new Promise((r) => setTimeout(r, 5))
    await api.post('/incomes', { source: 'B', amount: 2 })

    await flushQueue() // toujours hors ligne : rien ne part, rien n'est perdu
    expect(useOfflineStore.getState().queue.map((w) => w.status)).toEqual(['pending', 'pending'])

    server.reachable = true
    server.handler = () => ({ status: 201, data: {} })
    await flushQueue()
    expect(writes().map((r) => r.url)).toEqual(['/expenses', '/incomes'])
  })

  it('garde une écriture refusée (422) et la renvoie corrigée avec une nouvelle clé', async () => {
    server.reachable = false
    await api.post('/expenses', { title: 'Courses', amount: 0 })
    const firstKey = useOfflineStore.getState().queue[0]!.idempotencyKey

    server.reachable = true
    server.handler = () => ({ status: 422, data: { message: 'Montant invalide.', errors: { amount: ['Le montant doit être positif.'] } } })
    await flushQueue()

    const [rejected] = useOfflineStore.getState().queue
    expect(rejected?.status).toBe('rejected')
    expect(rejected?.error?.errors?.amount).toEqual(['Le montant doit être positif.'])

    server.handler = () => ({ status: 201, data: {} })
    await retryWrite(rejected!.id, { data: { title: 'Courses', amount: 15 } })

    const last = lastWrite()
    expect(JSON.parse(last.data as string)).toEqual({ title: 'Courses', amount: 15 })
    expect(header(last, 'Idempotency-Key')).not.toBe(firstKey)
    expect(useOfflineStore.getState().queue).toHaveLength(0)
  })

  it('envoie la version vue et laisse choisir en cas de conflit (409)', async () => {
    server.handler = () => ({ status: 200, data: { data: [{ id: 'e7', title: 'Loyer', updated_at: '2026-12-01T10:00:00.000000Z' }] } })
    await api.get('/expenses')
    await new Promise((r) => setTimeout(r, 20))

    server.reachable = false
    await api.put('/expenses/e7', { title: 'Loyer décembre' })

    server.reachable = true
    server.handler = () => ({ status: 409, data: { message: 'Modifiée ailleurs.', code: 'conflict', current: { id: 'e7' } } })
    await flushQueue()

    expect(header(lastWrite(), 'X-Expected-Updated-At')).toBe('2026-12-01T10:00:00.000000Z')
    const [conflict] = useOfflineStore.getState().queue
    expect(conflict?.error?.code).toBe('conflict')

    // « Écraser » : la vérification de version est levée.
    server.handler = () => ({ status: 200, data: {} })
    await retryWrite(conflict!.id, { force: true })
    expect(header(lastWrite(), 'X-Expected-Updated-At')).toBeUndefined()
    expect(useOfflineStore.getState().queue).toHaveLength(0)
  })

  it('conserve la file si la session a expiré (401)', async () => {
    server.reachable = false
    await api.post('/expenses', { title: 'Bus', amount: 2 })

    server.reachable = true
    server.handler = () => ({ status: 401, data: { message: 'Unauthenticated.' } })
    await flushQueue()

    expect(useOfflineStore.getState().authRequired).toBe(true)
    expect(useOfflineStore.getState().queue[0]?.status).toBe('pending')
  })

  it('réessaie plus tard après une erreur serveur (5xx) avec la même clé', async () => {
    server.reachable = false
    await api.post('/expenses', { title: 'Café', amount: 3 })
    const key = useOfflineStore.getState().queue[0]!.idempotencyKey

    server.reachable = true
    server.handler = () => ({ status: 503, data: { message: 'Maintenance' } })
    await flushQueue()
    expect(useOfflineStore.getState().queue[0]?.status).toBe('pending')

    server.handler = () => ({ status: 201, data: {} })
    await flushQueue()
    expect(header(lastWrite(), 'Idempotency-Key')).toBe(key)
  })

  it('permet d’abandonner une opération', async () => {
    server.reachable = false
    await api.post('/expenses', { title: 'X', amount: 1 })
    await discardWrite(useOfflineStore.getState().queue[0]!.id)
    expect(useOfflineStore.getState().queue).toHaveLength(0)
  })
})

describe('actions non disponibles hors ligne', () => {
  it('refuse un virement sans réseau avec un message clair', async () => {
    server.reachable = false
    await expect(api.post('/accounts/a1/transfer', { amount: 10 })).rejects.toMatchObject({
      response: { status: 503, data: { code: 'offline' } },
    })
    expect(useOfflineStore.getState().queue).toHaveLength(0)
  })

  it('sépare les files de deux comptes sur le même appareil', async () => {
    server.reachable = false
    await api.post('/expenses', { title: 'Compte 1', amount: 1 })
    setOfflineUser('u2')
    await refreshQueue()
    expect(useOfflineStore.getState().queue).toHaveLength(0)
  })
})

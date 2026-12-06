import 'fake-indexeddb/auto'
import axios, { AxiosError, AxiosHeaders, type AxiosResponse, type InternalAxiosRequestConfig } from 'axios'
import { beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { discardWrite, flushQueue, installOffline, isLocalHost, refreshQueue, retryWrite, setOfflineUser, syncAll, warmCache } from './engine'
import { idbAll, idbDelete, idbDeletePrefix } from './idb'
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
  await idbDeletePrefix('cache', '')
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
    server.handler = () => ({ status: 200, data: { summary: 'déc.' } })
    await api.get('/dashboard', { params: { month: 12, year: 2026 } })
    await new Promise((r) => setTimeout(r, 20))

    server.reachable = false
    const res = await api.get('/dashboard', { params: { year: 2026, month: 12 } })

    expect(res.data).toEqual({ summary: 'déc.' })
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

  it('affiche la dernière copie quand l’API refuse pour quota (429), sans passer hors ligne', async () => {
    server.handler = () => ({ status: 200, data: { summary: 'déc.' } })
    await api.get('/dashboard', { params: { month: 12, year: 2026 } })
    await new Promise((r) => setTimeout(r, 20))

    server.handler = () => ({ status: 429, data: { message: 'Too Many Attempts.' } })
    const res = await api.get('/dashboard', { params: { month: 12, year: 2026 } })

    expect(res.data).toEqual({ summary: 'déc.' })
    expect(useOfflineStore.getState().online).toBe(true)
  })

  it('arrête le préchargement dès le premier refus pour quota (429)', async () => {
    server.handler = () => ({ status: 429, data: {} })
    await warmCache(true)
    // 4 requêtes en parallèle au plus : chacune s'arrête à son premier 429.
    expect(server.requests.length).toBeLessThanOrEqual(4)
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
  it('refuse un changement de mot de passe sans réseau avec un message clair', async () => {
    server.reachable = false
    await expect(api.put('/auth/password', { password: 'x' })).rejects.toMatchObject({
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

describe('utilisation complète hors ligne', () => {
  /** API simulée avec des données : comptes, catégories et 12 mois de dépenses. */
  const seed = (config: InternalAxiosRequestConfig) => {
    const url = config.url ?? ''
    if (url === '/accounts') return { status: 200, data: [{ id: 'a1', name: 'Banque', balance: '1000.00', currency_code: 'GNF' }] }
    if (url === '/categories') return { status: 200, data: [{ id: 'c1', name: 'Transport', type: 'expense' }] }
    if (url === '/expenses') {
      return {
        status: 200,
        data: {
          data: [
            { id: 'e1', title: 'Pain', amount: '5.00', date: '2026-12-01', category_id: 'c1', updated_at: '2026-12-01T08:00:00Z' },
            { id: 'e2', title: 'Loyer', amount: '300.00', date: '2026-11-03', category_id: 'c1', updated_at: '2026-11-03T08:00:00Z' },
          ],
          current_page: 1,
          last_page: 1,
        },
      }
    }
    return { status: 200, data: [] }
  }

  async function downloadThenCut() {
    server.handler = seed
    await syncAll(true)
    server.reachable = false
    useOfflineStore.setState({ online: false })
  }

  it('télécharge tout à la connexion, y compris les mois jamais ouverts', async () => {
    await downloadThenCut()
    const nov = await api.get('/expenses', { params: { month: 11, year: 2026, page: 1 } })
    expect(nov.data.data.map((e: { id: string }) => e.id)).toEqual(['e2'])
    expect(nov.data.total).toBe(1)
    expect(useOfflineStore.getState().downloadedAt).not.toBeNull()
  })

  it('montre la saisie hors ligne dans la liste et ajuste le solde du compte', async () => {
    await downloadThenCut()
    await api.post('/expenses', { title: 'Taxi', amount: 50, date: '2026-12-02', account_id: 'a1', category_id: 'c1', currency_code: 'GNF' })

    const list = await api.get('/expenses', { params: { month: 12, year: 2026, page: 1 } })
    expect(list.data.data.map((e: { title: string }) => e.title)).toEqual(['Taxi', 'Pain'])
    expect(list.data.data[0]._offline).toBe(true)
    expect(list.data.data[0].category).toMatchObject({ name: 'Transport' })

    const accounts = await api.get('/accounts')
    expect(accounts.data[0].balance).toBe('950.00')
  })

  it('accepte hors ligne les opérations sur les comptes, épargnes et dettes', async () => {
    await downloadThenCut()
    await api.post('/accounts/a1/apport', { amount: 200 })
    await api.post('/debts', { name: 'Prêt Awa', amount: 100 })
    expect(useOfflineStore.getState().queue.map((w) => w.label)).toEqual([
      'Apport sur un compte « 200 »',
      'Nouvelle dette « Prêt Awa · 100 »',
    ])
    const accounts = await api.get('/accounts')
    expect(accounts.data[0].balance).toBe('1200.00')
  })

  it('remplace l’identifiant provisoire d’un compte créé hors ligne à l’envoi', async () => {
    await downloadThenCut()
    const created = await api.post('/accounts', { name: 'Mobile money', balance: 0 })
    const tempId = created.data.account.id as string
    expect(tempId.startsWith('offline-')).toBe(true)
    await api.post('/expenses', { title: 'Crédit', amount: 10, account_id: tempId })
    await api.post(`/accounts/${tempId}/apport`, { amount: 30 })

    server.reachable = true
    server.handler = (config) =>
      config.url === '/accounts' && config.method === 'post'
        ? { status: 201, data: { account: { id: 'a-real' } } }
        : { status: 201, data: {} }
    await flushQueue()

    const sent = writes()
    expect(sent.map((r) => r.url)).toEqual(['/accounts', '/expenses', '/accounts/a-real/apport'])
    expect(JSON.parse(sent[1]!.data as string).account_id).toBe('a-real')
  })

  it('corrige ou annule une création encore en attente sans l’envoyer deux fois', async () => {
    await downloadThenCut()
    const created = await api.post('/expenses', { title: 'Café', amount: 2, date: '2026-12-02' })
    const tempId = created.data.expense.id as string

    await api.put(`/expenses/${tempId}`, { title: 'Café', amount: 3, date: '2026-12-02' })
    let queue = useOfflineStore.getState().queue
    expect(queue).toHaveLength(1)
    expect(queue[0]!.data).toMatchObject({ amount: 3 })

    await api.delete(`/expenses/${tempId}`)
    queue = useOfflineStore.getState().queue
    expect(queue).toHaveLength(0)
  })

  it('efface les données locales à la déconnexion', async () => {
    await downloadThenCut()
    const { clearOfflineCache } = await import('./engine')
    await clearOfflineCache('u1')
    await expect(api.get('/expenses', { params: { month: 11, year: 2026 } })).rejects.toBeTruthy()
  })
})

describe('API locale', () => {
  it('reconnaît les hôtes joignables sans réseau', () => {
    expect(isLocalHost('http://api.fintrack.test/up')).toBe(true)
    expect(isLocalHost('http://localhost:12000/up')).toBe(true)
    expect(isLocalHost('http://127.0.0.1:12000/up')).toBe(true)
    expect(isLocalHost('http://[::1]:12000/up')).toBe(true)
    expect(isLocalHost('https://gestdepense-api.onrender.com/up')).toBe(false)
    expect(isLocalHost('')).toBe(false)
  })
})

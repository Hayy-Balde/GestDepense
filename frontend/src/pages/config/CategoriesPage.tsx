import { createElement, useCallback, useEffect, useMemo, useState } from 'react'
import { Plus, Pencil, Trash2, Loader2, RotateCcw, Tags, TrendingDown, TrendingUp } from 'lucide-react'
import { api } from '../../services/api'
import { useConfigStore } from '../../stores/configStore'
import { useToastStore, getApiErrorMessage } from '../../stores/toastStore'
import { ICON_MAP, resolveIcon } from '../../lib/iconMap'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/card'
import { Button } from '../../components/ui/button'
import { Input } from '../../components/ui/input'
import { Label } from '../../components/ui/label'
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from '../../components/ui/dialog'

type CategoryType = 'expense' | 'income'

interface Category {
  id: string
  name: string
  type: CategoryType
  icon: string | null
  color: string | null
  slug: string | null
  sort_order: number
  expenses_count?: number
  incomes_count?: number
}

const ICON_CHOICES = [
  'utensils', 'car', 'home', 'heart', 'graduation-cap', 'gamepad-2', 'shopping-bag', 'receipt',
  'users', 'briefcase', 'laptop', 'gift', 'trending-up', 'building-2', 'plane', 'smartphone',
  'credit-card', 'piggy-bank', 'wallet', 'hand-coins', 'box', 'tags', 'more-horizontal',
].filter((key) => key in ICON_MAP)

const COLOR_CHOICES = ['#F97316', '#3B82F6', '#8B5CF6', '#EF4444', '#06B6D4', '#EC4899', '#A855F7', '#F59E0B', '#10B981', '#16A34A', '#4F46E5', '#6B7280']

const SECTIONS: { type: CategoryType; title: string; description: string; icon: typeof TrendingDown }[] = [
  { type: 'expense', title: 'Dépenses', description: 'Classez vos sorties d’argent.', icon: TrendingDown },
  { type: 'income', title: 'Revenus', description: 'Classez vos entrées d’argent.', icon: TrendingUp },
]

const usageOf = (c: Category) => (c.expenses_count ?? 0) + (c.incomes_count ?? 0)

interface FormState { id?: string; name: string; type: CategoryType; icon: string; color: string }

export default function CategoriesPage() {
  const [categories, setCategories] = useState<Category[]>([])
  const [loading, setLoading] = useState(true)
  const [form, setForm] = useState<FormState | null>(null)
  const [formError, setFormError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [toDelete, setToDelete] = useState<Category | null>(null)
  const [reassignTo, setReassignTo] = useState('')
  const [deleting, setDeleting] = useState(false)
  const [restoring, setRestoring] = useState(false)
  const refreshConfig = useConfigStore((s) => s.refresh)
  const { success, error: toastError } = useToastStore()

  const load = useCallback(() => {
    return api.get<Category[]>('/categories')
      .then((res) => setCategories(Array.isArray(res.data) ? res.data : []))
      .catch((err) => toastError(getApiErrorMessage(err, 'Impossible de charger les catégories.')))
      .finally(() => setLoading(false))
  }, [toastError])

  useEffect(() => {
    load()
  }, [load])

  const byType = useMemo(() => ({
    expense: categories.filter((c) => c.type === 'expense'),
    income: categories.filter((c) => c.type === 'income'),
  }), [categories])

  const afterChange = async (message: string) => {
    success(message)
    await Promise.all([load(), refreshConfig()])
  }

  const openCreate = (type: CategoryType) => {
    setFormError(null)
    setForm({ name: '', type, icon: 'tags', color: COLOR_CHOICES[0] ?? '#6B7280' })
  }

  const openEdit = (c: Category) => {
    setFormError(null)
    setForm({ id: c.id, name: c.name, type: c.type, icon: c.icon || 'tags', color: c.color || '#6B7280' })
  }

  const submit = async () => {
    if (!form) return
    if (!form.name.trim()) {
      setFormError('Le nom est obligatoire.')
      return
    }
    setSaving(true)
    setFormError(null)
    try {
      const payload = { name: form.name.trim(), icon: form.icon, color: form.color }
      if (form.id) {
        await api.put(`/categories/${form.id}`, payload)
      } else {
        await api.post('/categories', { ...payload, type: form.type })
      }
      setForm(null)
      await afterChange(form.id ? 'Catégorie modifiée.' : 'Catégorie créée.')
    } catch (err) {
      setFormError(getApiErrorMessage(err, 'Enregistrement impossible.'))
    } finally {
      setSaving(false)
    }
  }

  const askDelete = (c: Category) => {
    setReassignTo('')
    setToDelete(c)
  }

  const confirmDelete = async () => {
    if (!toDelete) return
    setDeleting(true)
    try {
      await api.delete(`/categories/${toDelete.id}`, { data: reassignTo ? { reassign_to: reassignTo } : {} })
      setToDelete(null)
      await afterChange('Catégorie supprimée.')
    } catch (err) {
      toastError(getApiErrorMessage(err, 'Suppression impossible.'))
    } finally {
      setDeleting(false)
    }
  }

  const restoreDefaults = async () => {
    setRestoring(true)
    try {
      const res = await api.post<{ created: number }>('/categories/restore-defaults')
      const created = res.data?.created ?? 0
      await afterChange(created > 0 ? `${created} catégorie(s) par défaut restaurée(s).` : 'Toutes les catégories par défaut sont déjà présentes.')
    } catch (err) {
      toastError(getApiErrorMessage(err, 'Restauration impossible.'))
    } finally {
      setRestoring(false)
    }
  }

  const deleteUsage = toDelete ? usageOf(toDelete) : 0
  const reassignOptions = toDelete ? byType[toDelete.type].filter((c) => c.id !== toDelete.id) : []

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 pb-4 border-b border-[var(--border)]">
        <div>
          <div className="flex items-center gap-2">
            <div className="p-1.5 rounded-lg bg-indigo-500/10 text-indigo-500">
              <Tags className="w-5 h-5" aria-hidden="true" />
            </div>
            <h1 className="text-2xl font-extrabold tracking-tight text-[var(--foreground)]">Catégories</h1>
          </div>
          <p className="text-sm text-[var(--muted-foreground)] mt-1">
            Vos catégories sont personnelles : renommez-les, supprimez-les ou créez les vôtres.
          </p>
        </div>
        <Button variant="secondary" onClick={restoreDefaults} disabled={restoring} className="cursor-pointer">
          {restoring ? <Loader2 className="w-4 h-4 mr-1.5 animate-spin" /> : <RotateCcw className="w-4 h-4 mr-1.5" />}
          Restaurer les catégories par défaut
        </Button>
      </div>

      {loading ? (
        <div className="flex justify-center py-16"><Loader2 className="w-6 h-6 animate-spin text-[var(--muted-foreground)]" /></div>
      ) : (
        <div className="grid gap-6 lg:grid-cols-2">
          {SECTIONS.map((section) => (
            <Card key={section.type}>
              <CardHeader className="flex flex-row items-start justify-between gap-3 space-y-0">
                <div>
                  <CardTitle className="flex items-center gap-2 text-base">
                    <section.icon className="w-4 h-4" aria-hidden="true" />
                    {section.title}
                    <span className="text-xs font-normal text-[var(--muted-foreground)]">({byType[section.type].length})</span>
                  </CardTitle>
                  <CardDescription>{section.description}</CardDescription>
                </div>
                <Button size="sm" onClick={() => openCreate(section.type)} className="cursor-pointer shrink-0">
                  <Plus className="w-4 h-4 mr-1" /> Ajouter
                </Button>
              </CardHeader>
              <CardContent>
                {byType[section.type].length === 0 ? (
                  <p className="text-sm text-[var(--muted-foreground)] py-6 text-center">
                    Aucune catégorie. Ajoutez-en une ou restaurez les catégories par défaut.
                  </p>
                ) : (
                  <ul className="divide-y divide-[var(--border)]">
                    {byType[section.type].map((c) => (
                      <li key={c.id} className="flex items-center gap-3 py-2.5">
                        <span
                          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg"
                          style={{ backgroundColor: `${c.color || '#6B7280'}22`, color: c.color || '#6B7280' }}
                        >
                          {createElement(resolveIcon(c.icon), { className: 'w-4 h-4', 'aria-hidden': true })}
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-medium text-[var(--foreground)]">{c.name}</p>
                          <p className="text-xs text-[var(--muted-foreground)]">
                            {usageOf(c) === 0 ? 'Aucune opération' : `${usageOf(c)} opération(s)`}
                          </p>
                        </div>
                        <Button variant="ghost" size="icon" onClick={() => openEdit(c)} aria-label={`Modifier ${c.name}`} className="cursor-pointer h-10 w-10">
                          <Pencil className="w-4 h-4" />
                        </Button>
                        <Button variant="ghost" size="icon" onClick={() => askDelete(c)} aria-label={`Supprimer ${c.name}`} className="cursor-pointer h-10 w-10 text-red-500 hover:text-red-600">
                          <Trash2 className="w-4 h-4" />
                        </Button>
                      </li>
                    ))}
                  </ul>
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {/* Création / modification */}
      <Dialog open={!!form} onOpenChange={(open) => !open && setForm(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{form?.id ? 'Modifier la catégorie' : `Nouvelle catégorie de ${form?.type === 'income' ? 'revenus' : 'dépenses'}`}</DialogTitle>
            <DialogDescription>Le nom doit être unique parmi vos catégories du même type.</DialogDescription>
          </DialogHeader>
          {form && (
            <div className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="category-name">Nom</Label>
                <Input
                  id="category-name"
                  value={form.name}
                  maxLength={255}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="Ex : Restaurants"
                  aria-invalid={!!formError}
                  aria-describedby={formError ? 'category-error' : undefined}
                />
                {formError && <p id="category-error" role="alert" className="text-sm text-red-500">{formError}</p>}
              </div>
              <fieldset className="space-y-1.5">
                <legend className="text-sm font-medium">Icône</legend>
                <div className="grid grid-cols-8 gap-1.5">
                  {ICON_CHOICES.map((key) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setForm({ ...form, icon: key })}
                      aria-label={key}
                      aria-pressed={form.icon === key}
                      className={`flex h-10 w-full items-center justify-center rounded-lg border transition-colors cursor-pointer ${form.icon === key ? 'border-indigo-500 bg-indigo-500/10 text-indigo-500' : 'border-[var(--border)] text-[var(--muted-foreground)] hover:bg-[var(--accent)]'}`}
                    >
                      {createElement(resolveIcon(key), { className: 'w-4 h-4', 'aria-hidden': true })}
                    </button>
                  ))}
                </div>
              </fieldset>
              <fieldset className="space-y-1.5">
                <legend className="text-sm font-medium">Couleur</legend>
                <div className="flex flex-wrap gap-2">
                  {COLOR_CHOICES.map((color) => (
                    <button
                      key={color}
                      type="button"
                      onClick={() => setForm({ ...form, color })}
                      aria-label={`Couleur ${color}`}
                      aria-pressed={form.color === color}
                      className={`h-9 w-9 rounded-full border-2 cursor-pointer ${form.color === color ? 'border-[var(--foreground)]' : 'border-transparent'}`}
                      style={{ backgroundColor: color }}
                    />
                  ))}
                </div>
              </fieldset>
            </div>
          )}
          <DialogFooter className="gap-2 pt-2">
            <Button variant="secondary" onClick={() => setForm(null)} disabled={saving}>Annuler</Button>
            <Button onClick={submit} disabled={saving}>
              {saving && <Loader2 className="w-4 h-4 mr-1.5 animate-spin" />}
              Enregistrer
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Suppression (avec réaffectation si la catégorie est utilisée) */}
      <Dialog open={!!toDelete} onOpenChange={(open) => !open && setToDelete(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Supprimer « {toDelete?.name} » ?</DialogTitle>
            <DialogDescription>
              {deleteUsage === 0
                ? 'Cette catégorie n’est utilisée par aucune opération.'
                : `Elle est utilisée par ${deleteUsage} opération(s). Choisissez la catégorie qui les recevra (les budgets suivront).`}
            </DialogDescription>
          </DialogHeader>
          {deleteUsage > 0 && (
            <div className="space-y-1.5">
              <Label htmlFor="reassign-to">Déplacer les opérations vers</Label>
              <select
                id="reassign-to"
                value={reassignTo}
                onChange={(e) => setReassignTo(e.target.value)}
                className="flex h-10 w-full rounded-md border border-[var(--border)] bg-[var(--background)] px-3 text-sm"
              >
                <option value="">— Choisir —</option>
                {reassignOptions.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
              {reassignOptions.length === 0 && (
                <p className="text-sm text-amber-600">Créez d’abord une autre catégorie de ce type.</p>
              )}
            </div>
          )}
          <DialogFooter className="gap-2 pt-2">
            <Button variant="secondary" onClick={() => setToDelete(null)} disabled={deleting}>Annuler</Button>
            <Button
              variant="danger"
              onClick={confirmDelete}
              disabled={deleting || (deleteUsage > 0 && !reassignTo)}
            >
              {deleting && <Loader2 className="w-4 h-4 mr-1.5 animate-spin" />}
              Supprimer
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

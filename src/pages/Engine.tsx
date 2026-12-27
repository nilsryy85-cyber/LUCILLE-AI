import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { API_URL } from '../lib/api'

type Provider = { name: string; enabled: boolean; priority: number; paid: boolean; monthly_budget: number; has_key: boolean }
type Model = { id: number; provider: string; model: string; tier: 'eco' | 'fort'; price_in: number; price_out: number; enabled: boolean }
type State = { provider: string; open_until: string | null; last_error: string | null; limits: Record<string, string> | null }
type Event = { id: number; at: string; from_provider: string; to_provider: string | null; reason: string }
type Settings = { daily_limit: number; per_minute: number; alert_percent: number; cache: boolean; switch_on: string[]; routes: Record<string, string> }
type Line = { provider: string; model: string; task: string; who: string; calls: number; tokens: number; cost: number }
type Data = { providers: Provider[]; models: Model[]; states: State[]; events: Event[]; settings: Settings; report: Line[] }

const NAMES: Record<string, string> = { gemini: 'Google Gemini', workersai: 'Cloudflare (intégré)', groq: 'Groq', openai: 'OpenAI', anthropic: 'Anthropic Claude' }
const TASKS: Record<string, string> = { simple: 'Question courte', cours: 'Explication de cours', devoir: 'Dissertation et devoirs', jurisprudence: 'Arrêts et jurisprudence', fiche: 'Fiches', quiz: 'Quiz' }
const REASONS: Record<string, string> = { rate: 'quota atteint', down: 'panne', auth: 'clé ou modèle refusé', timeout: 'délai dépassé' }
const dollars = (n: number) => `${Number(n).toFixed(Number(n) < 1 ? 4 : 2)} $`

async function server(body: object) {
  const { data } = await supabase.auth.getSession()
  const response = await fetch(`${API_URL}/admin`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${data.session?.access_token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  const result = await response.json()
  if (!response.ok) throw new Error(result.error)
  return result
}

export default function Engine() {
  const [data, setData] = useState<Data | null>(null)
  const [keys, setKeys] = useState<Record<string, string>>({})
  const [message, setMessage] = useState('')
  const [added, setAdded] = useState({ provider: 'gemini', model: '', tier: 'eco' })

  async function load() {
    const [providers, models, states, events, settings, report] = await Promise.all([
      supabase.from('ai_providers').select('name, enabled, priority, paid, monthly_budget, has_key').order('priority'),
      supabase.from('ai_models').select('*').order('provider').order('tier'),
      supabase.from('ai_state').select('*'),
      supabase.from('ai_events').select('*').order('at', { ascending: false }).limit(20),
      supabase.from('ai_settings').select('value').single(),
      supabase.rpc('ai_report'),
    ])
    const failed = [providers, models, states, events, settings, report].find((r) => r.error)
    if (failed?.error) return setMessage(failed.error.message)
    setData({
      providers: providers.data as Provider[],
      models: models.data as Model[],
      states: states.data as State[],
      events: events.data as Event[],
      settings: (settings.data as { value: Settings }).value,
      report: (report.data ?? []) as Line[],
    })
  }

  useEffect(() => {
    load()
  }, [])

  /** Exécute une action, affiche l'erreur éventuelle, puis relit les réglages. */
  async function act(action: PromiseLike<{ error: { message: string } | null }>) {
    const { error } = await action
    setMessage(error ? error.message : 'Enregistré.')
    await load()
  }

  const provider = (name: string, change: Partial<Provider>) => act(supabase.from('ai_providers').update(change).eq('name', name))
  const model = (id: number, change: Partial<Model>) => act(supabase.from('ai_models').update(change).eq('id', id))
  const settings = (change: Partial<Settings>) => act(supabase.from('ai_settings').update({ value: { ...data!.settings, ...change } }).eq('id', true))

  async function call(body: object, success: string) {
    setMessage('Un instant…')
    try {
      await server(body)
      setMessage(success)
    } catch (e) {
      setMessage((e as Error).message)
    }
    await load()
  }

  const number = (label: string, value: number, save: (n: number) => void) => (
    <label className="label">
      {label}
      <input key={value} className="field" type="number" inputMode="decimal" min={0} step="any" defaultValue={value}
        onBlur={(e) => e.target.value !== '' && Number(e.target.value) !== Number(value) && save(Number(e.target.value))} />
    </label>
  )

  if (!data) return <div className="scroll"><p className="hint">{message || 'Chargement…'}</p></div>

  const total = (by: 'provider' | 'model' | 'who' | 'task') => {
    const sums = new Map<string, { calls: number; cost: number }>()
    for (const line of data.report) {
      const s = sums.get(line[by]) ?? { calls: 0, cost: 0 }
      sums.set(line[by], { calls: s.calls + line.calls, cost: s.cost + Number(line.cost) })
    }
    return [...sums]
  }

  return (
    <div className="scroll">
      {message && <p role="status" className="hint">{message}</p>}

      <div className="card glass">
        <h2 className="title">Fournisseurs</h2>
        <p className="hint">Le numéro 1 est essayé en premier ; les suivants prennent le relais. Les conversations envoyées à une offre gratuite peuvent être utilisées par le fournisseur.</p>
        {data.providers.map((p) => {
          const state = data.states.find((s) => s.provider === p.name)
          const paused = state?.open_until && Date.parse(state.open_until) > Date.now()
          const spent = data.report.filter((l) => l.provider === p.name).reduce((n, l) => n + Number(l.cost), 0)
          return (
            <details key={p.name} className="rows">
              <summary>
                {NAMES[p.name]} · {!p.enabled ? 'désactivé' : p.name !== 'workersai' && !p.has_key ? 'clé manquante' : paused ? 'en pause' : p.paid && p.monthly_budget <= 0 ? 'plafond à fixer' : 'actif'}
              </summary>
              <label className="check">
                <input type="checkbox" checked={p.enabled} onChange={(e) => provider(p.name, { enabled: e.target.checked })} />
                Activé
              </label>
              {number('Ordre de priorité', p.priority, (n) => provider(p.name, { priority: Math.round(n) }))}
              {p.paid && number('Plafond de dépense par mois (dollars)', p.monthly_budget, (n) => provider(p.name, { monthly_budget: n }))}
              {p.paid && p.monthly_budget > 0 && (
                <p className={spent >= (p.monthly_budget * data.settings.alert_percent) / 100 ? 'error' : 'hint'}>
                  Dépensé ce mois : {dollars(spent)} sur {dollars(p.monthly_budget)}
                </p>
              )}
              {p.name !== 'workersai' && (
                <>
                  <input className="field" type="password" autoComplete="off" aria-label={`Clé API ${NAMES[p.name]}`}
                    placeholder={p.has_key ? 'Remplacer la clé enregistrée' : 'Coller la clé API'} value={keys[p.name] ?? ''}
                    onChange={(e) => setKeys({ ...keys, [p.name]: e.target.value })} />
                  <button type="button" className="btn" disabled={!keys[p.name]}
                    onClick={() => call({ action: 'key', provider: p.name, key: keys[p.name] }, 'Clé enregistrée.').then(() => setKeys({ ...keys, [p.name]: '' }))}>
                    Enregistrer la clé
                  </button>
                  {p.has_key && (
                    <button type="button" className="link" onClick={() => window.confirm('Retirer cette clé ?') && call({ action: 'key', provider: p.name, key: '' }, 'Clé retirée.')}>
                      Retirer la clé
                    </button>
                  )}
                </>
              )}
              <button type="button" className="btn" onClick={() => call({ action: 'test', provider: p.name }, `${NAMES[p.name]} répond.`)}>Tester la connexion</button>
              {state?.last_error && <p className="hint">Dernière erreur : {state.last_error}</p>}
              {paused && (
                <button type="button" className="link" onClick={() => act(supabase.from('ai_state').delete().eq('provider', p.name))}>
                  En pause jusqu’à {new Date(state!.open_until!).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })} : remettre en service
                </button>
              )}
              {state?.limits && <p className="preview">{Object.entries(state.limits).map(([k, v]) => `${k} : ${v}`).join('\n')}</p>}
            </details>
          )
        })}
      </div>

      <div className="card glass">
        <h2 className="title">Modèles</h2>
        <p className="hint">« Économique » pour le courant, « Fort » pour les devoirs. Prix en dollars par million de tokens : à vérifier chez le fournisseur.</p>
        {data.models.map((m) => (
          <details key={m.id} className="rows">
            <summary>{NAMES[m.provider]} · {m.tier === 'eco' ? 'Économique' : 'Fort'}{m.enabled ? '' : ' · coupé'}</summary>
            <label className="label">
              Identifiant du modèle
              <input key={m.model} className="field" defaultValue={m.model}
                onBlur={(e) => e.target.value.trim() && e.target.value !== m.model && model(m.id, { model: e.target.value.trim() })} />
            </label>
            {number('Prix en entrée', m.price_in, (n) => model(m.id, { price_in: n }))}
            {number('Prix en sortie', m.price_out, (n) => model(m.id, { price_out: n }))}
            <label className="check">
              <input type="checkbox" checked={m.enabled} onChange={(e) => model(m.id, { enabled: e.target.checked })} />
              Autorisé
            </label>
          </details>
        ))}
        <select className="field" aria-label="Fournisseur du nouveau modèle" value={added.provider} onChange={(e) => setAdded({ ...added, provider: e.target.value })}>
          {data.providers.map((p) => <option key={p.name} value={p.name}>{NAMES[p.name]}</option>)}
        </select>
        <select className="field" aria-label="Catégorie" value={added.tier} onChange={(e) => setAdded({ ...added, tier: e.target.value })}>
          <option value="eco">Économique</option>
          <option value="fort">Fort</option>
        </select>
        <input className="field" aria-label="Identifiant" placeholder="Identifiant d’un nouveau modèle" value={added.model} onChange={(e) => setAdded({ ...added, model: e.target.value })} />
        <button type="button" className="btn" disabled={!added.model.trim()}
          onClick={() => act(supabase.from('ai_models').insert({ ...added, model: added.model.trim() })).then(() => setAdded({ ...added, model: '' }))}>
          Ajouter le modèle
        </button>
      </div>

      <div className="card glass">
        <h2 className="title">Règles</h2>
        {Object.entries(TASKS).map(([task, label]) => (
          <label key={task} className="label">
            {label}
            <select className="field" value={data.settings.routes[task]} onChange={(e) => settings({ routes: { ...data.settings.routes, [task]: e.target.value } })}>
              <option value="eco">Modèle économique</option>
              <option value="fort">Modèle fort</option>
            </select>
          </label>
        ))}
        {number('Crédits par étudiant et par jour', data.settings.daily_limit, (n) => settings({ daily_limit: Math.round(n) }))}
        {number('Demandes par minute et par étudiant', data.settings.per_minute, (n) => settings({ per_minute: Math.round(n) }))}
        {number('Alerte à partir de (% du plafond)', data.settings.alert_percent, (n) => settings({ alert_percent: n }))}
        <label className="check">
          <input type="checkbox" checked={data.settings.cache} onChange={(e) => settings({ cache: e.target.checked })} />
          Réutiliser les réponses aux mêmes questions de cours
        </label>
        <p className="hint">Passer au fournisseur suivant en cas de :</p>
        {Object.entries(REASONS).map(([reason, label]) => (
          <label key={reason} className="check">
            <input type="checkbox" checked={data.settings.switch_on.includes(reason)}
              onChange={(e) => settings({ switch_on: e.target.checked ? [...data.settings.switch_on, reason] : data.settings.switch_on.filter((r) => r !== reason) })} />
            {label}
          </label>
        ))}
      </div>

      <div className="card glass">
        <h2 className="title">Consommation du mois</h2>
        {data.report.length === 0 && <p className="hint">Aucun appel pour le moment.</p>}
        {(['provider', 'model', 'who', 'task'] as const).map((by) => data.report.length > 0 && (
          <details key={by} className="rows">
            <summary>{{ provider: 'Par fournisseur', model: 'Par modèle', who: 'Par utilisateur', task: 'Par fonctionnalité' }[by]}</summary>
            {total(by).map(([name, s]) => (
              <p key={name} className="entry"><span>{NAMES[name] ?? TASKS[name] ?? name}</span><span>{s.calls} appels · {dollars(s.cost)}</span></p>
            ))}
          </details>
        ))}
      </div>

      <div className="card glass">
        <h2 className="title">Basculements</h2>
        {data.events.length === 0 && <p className="hint">Aucun incident.</p>}
        {data.events.map((e) => (
          <p key={e.id} className="hint">
            {new Date(e.at).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })} · {NAMES[e.from_provider]} : {REASONS[e.reason] ?? e.reason}
            {e.to_provider ? `, relais par ${NAMES[e.to_provider]}` : ', sans relais'}
          </p>
        ))}
      </div>
    </div>
  )
}

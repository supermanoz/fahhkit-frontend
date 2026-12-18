/* eslint-disable react/prop-types -- no prop-types dependency in this project */
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Navigate } from 'react-router-dom'
import { canManageEvents, resolveFileUrl } from '../api/client'
import {
  cancelRaidEvent,
  createBoss,
  findBosses,
  findStaffEvents,
  getEventDetail,
  getRaidRewardsAdmin,
  saveRaidEvent,
  setEventStatus,
  setRaidRewards,
  updateBoss,
  uploadBossPortrait,
  updateRaidEvent,
} from '../api/raidAdmin'
import { getRaidTop } from '../api/raid'
import { findHeroes, getStoreCatalog } from '../api/store'
import { useCurrentUser } from '../hooks/useCurrentUser'
import Navbar from '../components/Navbar'
import Footer from '../components/Footer'
import RaidChip from '../components/raid/RaidChip'
import BossArt from '../components/raid/BossArt'
import RaidLore from '../components/raid/RaidLore'
import { cleanTagline } from '../utils/raidState'
import {
  AVG_DAMAGE_PER_RUN,
  MIN_CONTRIBUTION_MAX,
  REWARD_TYPES,
  REWARD_TYPE_LABEL,
  CANCEL_CONFIRM_TEXT,
  blankGroup,
  blankReward,
  blankRewardsForm,
  buildRewardsPayload,
  canCancelRaid,
  cancelNeedsTypedName,
  isRaidCancelled,
  isRaidDefeated,
  typedNameMatches,
  fightersNeeded,
  previewRaid,
  raidAdminErrorMessage,
  raidChecklist,
  rewardsFormFrom,
  rewardsLocked,
  suggestTargetScore,
  validatePortraitFile,
  targetScoreWarning,
  validateRewards,
} from '../utils/raidAdmin'
import './CreateEventPage.css'
import '../components/raid/raid.css'
import './RaidManagerPage.css'

const toLocal = (v) => (v ? String(v).slice(0, 16) : '')
const BLANK_BOSS = {
  name: '',
  tagline: '',
  lore: '',
  portraitUrl: '',
  heroId: '',
  active: true,
}
const BLANK_RAID = {
  name: '',
  description: '',
  venue: '',
  date: '',
  entryFee: '0',
  capacity: '',
  registrationDeadline: '',
  targetScore: '',
  bossId: '',
}

function Notice({ note }) {
  if (!note) return null
  return <div className={`banner ${note.kind}`}>{note.message}</div>
}

// ---- 1. Boss ---------------------------------------------------------------
function BossSection({ bosses, heroes, onChanged, onNote }) {
  const [editingId, setEditingId] = useState('')
  const [form, setForm] = useState(BLANK_BOSS)
  const [file, setFile] = useState(null)
  const [fileError, setFileError] = useState('')
  const [localPreview, setLocalPreview] = useState(null)
  const [step, setStep] = useState('') // '' | 'saving' | 'uploading'
  const busy = step !== ''
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }))

  // Preview of the picked file; the object URL is released when it changes.
  useEffect(() => {
    if (!file) {
      setLocalPreview(null)
      return undefined
    }
    const url = URL.createObjectURL(file)
    setLocalPreview(url)
    return () => URL.revokeObjectURL(url)
  }, [file])

  function resetPicked() {
    setFile(null)
    setFileError('')
  }
  function pick(id) {
    setEditingId(id)
    resetPicked()
    const b = bosses.find((x) => x.id === id)
    setForm(
      b
        ? {
            name: b.name || '',
            tagline: b.tagline || '',
            lore: b.lore || '',
            portraitUrl: b.portraitUrl || '',
            heroId: b.heroId || '',
            active: b.active !== false,
          }
        : BLANK_BOSS
    )
  }
  function onFile(e) {
    const f = e.target.files?.[0] || null
    e.target.value = ''
    if (!f) return
    const problem = validatePortraitFile(f)
    setFileError(problem || '')
    setFile(problem ? null : f)
  }
  const picked = bosses.find((x) => x.id === editingId)
  // What the saved boss shows now: the stored key or a full URL, both resolved.
  const shownUrl = localPreview || resolveFileUrl(form.portraitUrl.trim())

  async function submit(e) {
    e.preventDefault()
    if (!form.name.trim())
      return onNote({ kind: 'error', message: 'The boss needs a name.' })
    setStep('saving')
    let bossId = editingId
    try {
      // The portrait URL is sent only when the "advanced" field was changed
      // (an empty string would overwrite the stored picture on the server).
      const urlChanged =
        form.portraitUrl.trim() !== (picked?.portraitUrl || '').trim()
      const body = {
        name: form.name.trim(),
        tagline: form.tagline,
        lore: form.lore,
        portraitUrl:
          urlChanged && form.portraitUrl.trim()
            ? form.portraitUrl.trim()
            : undefined,
        heroId: form.heroId || null,
      }
      if (editingId) {
        await updateBoss({ bossId: editingId, ...body, active: form.active })
      } else {
        // The boss exists first, then the photo goes to it.
        const created = await createBoss(body)
        bossId = created?.id || ''
      }
    } catch (err) {
      setStep('')
      return onNote({ kind: 'error', message: raidAdminErrorMessage(err) })
    }
    try {
      if (file) {
        if (!bossId) throw new Error('no id')
        setStep('uploading')
        await uploadBossPortrait(bossId, file)
      }
      onNote({
        kind: 'success',
        message: editingId
          ? 'Boss saved.'
          : file
            ? 'Boss created with its photo.'
            : 'Boss created.',
      })
      resetPicked()
      if (!editingId) {
        setForm(BLANK_BOSS)
      }
      await onChanged()
    } catch (err) {
      // The boss itself is saved: stay on it so "Change photo" can retry.
      await onChanged().catch(() => {})
      if (bossId) setEditingId(bossId)
      onNote({
        kind: 'error',
        message: `The boss was saved, but the photo did not upload. ${raidAdminErrorMessage(err)}`,
      })
    } finally {
      setStep('')
    }
  }
  return (
    <section className="glass-card rm-section" aria-labelledby="rm-boss">
      <h2 id="rm-boss">1 · Boss</h2>
      <p className="rm-sub">Create a boss or pick one to edit.</p>
      <div className="rm-row">
        <select
          aria-label="Existing bosses"
          value={editingId}
          onChange={(e) => pick(e.target.value)}
        >
          <option value="">+ New boss</option>
          {bosses.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name}
              {b.active === false ? ' · Inactive' : ''}
            </option>
          ))}
        </select>
        {picked?.active === false && (
          <span className="rm-badge" data-testid="boss-inactive-badge">
            Inactive
          </span>
        )}
      </div>
      <form onSubmit={submit} noValidate>
        <div className="grid">
          <div className="field">
            <label htmlFor="boss-name">Name</label>
            <input id="boss-name" value={form.name} onChange={set('name')} />
          </div>
          <div className="field">
            <label htmlFor="boss-tagline">Tagline</label>
            <input
              id="boss-tagline"
              value={form.tagline}
              onChange={set('tagline')}
            />
          </div>
          <div className="field full">
            <label htmlFor="boss-lore">Lore</label>
            <textarea
              id="boss-lore"
              rows={3}
              value={form.lore}
              onChange={set('lore')}
            />
          </div>
          <div className="field">
            <label htmlFor="boss-photo">
              {form.portraitUrl || file ? 'Change photo' : 'Photo'}
            </label>
            <input
              id="boss-photo"
              type="file"
              accept="image/png,image/webp,image/jpeg"
              disabled={busy}
              onChange={onFile}
            />
            <p className="rm-hint">PNG, WebP or JPG, up to 3 MB.</p>
            {fileError && (
              <p className="rm-warn" role="alert">
                {fileError}
              </p>
            )}
            {file && (
              <p className="rm-hint">
                {file.name} - uploads when you save.{' '}
                <button type="button" className="rm-link" onClick={resetPicked}>
                  Remove
                </button>
              </p>
            )}
            <details className="rm-advanced">
              <summary>Advanced: paste image URL</summary>
              <input
                id="boss-portrait"
                aria-label="Portrait URL"
                type="url"
                disabled={busy}
                value={form.portraitUrl}
                onChange={set('portraitUrl')}
              />
            </details>
          </div>
          <div className="field">
            <label>Preview</label>
            {shownUrl ? (
              <img
                className="rm-boss-preview"
                alt="Boss portrait preview"
                src={shownUrl}
              />
            ) : (
              <p className="rm-hint">No portrait yet.</p>
            )}
          </div>
          <div className="field">
            <label htmlFor="boss-hero">
              Hero <span className="opt">(optional)</span>
            </label>
            <select id="boss-hero" value={form.heroId} onChange={set('heroId')}>
              <option value="">None</option>
              {heroes.map((h) => (
                <option key={h.id} value={h.id}>
                  {h.name}
                </option>
              ))}
            </select>
          </div>
          {editingId && (
            <div className="field">
              <label className="rm-check">
                <input
                  type="checkbox"
                  checked={form.active}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, active: e.target.checked }))
                  }
                />
                Active
              </label>
            </div>
          )}
        </div>
        <button type="submit" className="btn btn-primary" disabled={busy}>
          {step === 'uploading'
            ? 'Uploading photo...'
            : step === 'saving'
              ? 'Saving...'
              : editingId
                ? 'Save boss'
                : 'Create boss'}
        </button>
      </form>
    </section>
  )
}

// ---- 2. Raid event -----------------------------------------------------------
function RaidSection({
  events,
  eventId,
  onSelect,
  form,
  setForm,
  bosses,
  onSave,
  busy,
  defeated,
}) {
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }))
  const warn = targetScoreWarning(form.targetScore)
  const [fighters, setFighters] = useState('')
  return (
    <section className="glass-card rm-section" aria-labelledby="rm-raid">
      <h2 id="rm-raid">2 · Raid</h2>
      <p className="rm-sub">
        The RAID event. Link the boss and set the boss HP.
      </p>
      <div className="rm-row">
        <select
          aria-label="Existing raids"
          value={eventId}
          onChange={(e) => onSelect(e.target.value)}
        >
          <option value="">+ New raid</option>
          {events.map((ev) => (
            <option key={ev.id} value={ev.id}>
              {ev.name} · {ev.status}
            </option>
          ))}
        </select>
      </div>
      <div className="grid">
        <div className="field full">
          <label htmlFor="raid-name">Name</label>
          <input id="raid-name" value={form.name} onChange={set('name')} />
        </div>
        <div className="field full">
          <label htmlFor="raid-desc">Description</label>
          <textarea
            id="raid-desc"
            rows={2}
            value={form.description}
            onChange={set('description')}
          />
        </div>
        <div className="field">
          <label htmlFor="raid-venue">Venue</label>
          <input id="raid-venue" value={form.venue} onChange={set('venue')} />
        </div>
        <div className="field">
          <label htmlFor="raid-date">Ends (date &amp; time)</label>
          <input
            id="raid-date"
            type="datetime-local"
            value={form.date}
            onChange={set('date')}
          />
        </div>
        <div className="field">
          <label htmlFor="raid-deadline">Registration deadline</label>
          <input
            id="raid-deadline"
            type="datetime-local"
            value={form.registrationDeadline}
            onChange={set('registrationDeadline')}
          />
        </div>
        <div className="field">
          <label htmlFor="raid-fee">Entry fee</label>
          <input
            id="raid-fee"
            type="number"
            min="0"
            step="0.01"
            value={form.entryFee}
            onChange={set('entryFee')}
          />
        </div>
        <div className="field">
          <label htmlFor="raid-capacity">Capacity</label>
          <input
            id="raid-capacity"
            type="number"
            min="0"
            value={form.capacity}
            onChange={set('capacity')}
          />
        </div>
        <div className="field">
          <label htmlFor="raid-boss">Boss</label>
          <select id="raid-boss" value={form.bossId} onChange={set('bossId')}>
            <option value="">Choose a boss</option>
            {bosses.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
                {b.active === false ? ' (inactive)' : ''}
              </option>
            ))}
          </select>
        </div>
        <div className="field full">
          <label htmlFor="raid-target">Boss HP (targetScore)</label>
          <input
            id="raid-target"
            type="number"
            min="1"
            step="any"
            value={form.targetScore}
            onChange={set('targetScore')}
          />
          <p className="rm-hint">
            Each player can attack once a day, for at most 40 damage (about{' '}
            {AVG_DAMAGE_PER_RUN} on average). So one day of attacks is about
            fighters × {AVG_DAMAGE_PER_RUN} (200 fighters = 5,000); a raid that
            runs several days can be bigger.
            {fightersNeeded(form.targetScore)
              ? ` This one needs about ${fightersNeeded(form.targetScore).toLocaleString()} fighters.`
              : ''}
          </p>
          <div className="rm-row">
            <input
              aria-label="Expected fighters"
              type="number"
              min="1"
              placeholder="Expected fighters"
              value={fighters}
              onChange={(e) => setFighters(e.target.value)}
            />
            <button
              type="button"
              className="btn"
              disabled={!suggestTargetScore(fighters)}
              onClick={() =>
                setForm((f) => ({
                  ...f,
                  targetScore: String(suggestTargetScore(fighters)),
                }))
              }
            >
              Use fighters × {AVG_DAMAGE_PER_RUN}
            </button>
          </div>
          {warn && (
            <p className="rm-warn" role="alert">
              {warn}
            </p>
          )}
        </div>
      </div>
      <button
        type="button"
        className="btn btn-primary"
        disabled={busy || defeated}
        onClick={onSave}
      >
        {busy ? 'Saving...' : eventId ? 'Save raid' : 'Create raid'}
      </button>
      {defeated && (
        <p className="rm-hint">
          The boss is defeated, so this raid can no longer be changed.
        </p>
      )}
    </section>
  )
}

// ---- 3. Rewards ---------------------------------------------------------------
function RewardRow({
  r,
  onChange,
  onRemove,
  heroes,
  items,
  inGroup,
  readOnly,
}) {
  const set = (k, v) => onChange({ ...r, [k]: v })
  const money = r.rewardType === 'XP' || r.rewardType === 'FAHHCOIN'
  return (
    <div className="rm-reward">
      <div className="field">
        <label>Type</label>
        <select
          disabled={readOnly}
          value={r.rewardType}
          onChange={(e) => set('rewardType', e.target.value)}
        >
          {REWARD_TYPES.map((t) => (
            <option key={t} value={t}>
              {REWARD_TYPE_LABEL[t]}
            </option>
          ))}
        </select>
      </div>
      <div className="field">
        {money && (
          <>
            <label>Amount</label>
            <input
              disabled={readOnly}
              type="number"
              min="1"
              value={r.amount}
              onChange={(e) => set('amount', e.target.value)}
            />
          </>
        )}
        {r.rewardType === 'STORE_ITEM' && (
          <>
            <label>Store item</label>
            <select
              disabled={readOnly}
              value={r.storeItemId}
              onChange={(e) => set('storeItemId', e.target.value)}
            >
              <option value="">Choose…</option>
              {items.map((i) => (
                <option key={i.id} value={i.id}>
                  {i.name}
                </option>
              ))}
            </select>
          </>
        )}
        {r.rewardType === 'HERO' && (
          <>
            <label>Hero</label>
            <select
              disabled={readOnly}
              value={r.heroId}
              onChange={(e) => set('heroId', e.target.value)}
            >
              <option value="">Choose…</option>
              {heroes.map((h) => (
                <option key={h.id} value={h.id}>
                  {h.name}
                </option>
              ))}
            </select>
          </>
        )}
      </div>
      <div className="field">
        <label>Damage needed (0-{MIN_CONTRIBUTION_MAX})</label>
        <input
          disabled={readOnly}
          type="number"
          min="0"
          max={MIN_CONTRIBUTION_MAX}
          value={r.minContributionScore}
          onChange={(e) => set('minContributionScore', e.target.value)}
        />
      </div>
      <span />
      {inGroup ? (
        <label className="rm-check">
          <input
            disabled={readOnly}
            type="checkbox"
            checked={r.isDefault}
            onChange={(e) => set('isDefault', e.target.checked)}
          />
          Default
        </label>
      ) : (
        <span />
      )}
      {!readOnly && (
        <button
          type="button"
          className="btn"
          onClick={onRemove}
          aria-label="Remove reward"
        >
          ×
        </button>
      )}
    </div>
  )
}

function RewardsSection({
  eventId,
  locked,
  heroes,
  items,
  form,
  setForm,
  onSave,
  busy,
  errors,
}) {
  const readOnly = locked
  const upd = (patch) => setForm((f) => ({ ...f, ...patch }))
  const setGroup = (gi, g) =>
    upd({ choiceGroups: form.choiceGroups.map((x, i) => (i === gi ? g : x)) })
  return (
    <section className="glass-card rm-section" aria-labelledby="rm-rewards">
      <h2 id="rm-rewards">3 · Rewards</h2>
      {!eventId && (
        <p className="rm-sub">Save the raid first, then set its rewards.</p>
      )}
      {locked && (
        <p className="banner info">
          The boss is defeated: rewards are locked and shown read-only.
        </p>
      )}
      {eventId && (
        <>
          <p className="rm-sub">
            Paid automatically to every fighter who dealt at least the damage
            needed.
          </p>
          {form.rewards.map((r, i) => (
            <RewardRow
              key={i}
              r={r}
              heroes={heroes}
              items={items}
              readOnly={readOnly}
              onChange={(n) =>
                upd({ rewards: form.rewards.map((x, j) => (j === i ? n : x)) })
              }
              onRemove={() =>
                upd({ rewards: form.rewards.filter((_, j) => j !== i) })
              }
            />
          ))}
          {!readOnly && (
            <button
              type="button"
              className="btn"
              onClick={() => upd({ rewards: [...form.rewards, blankReward()] })}
            >
              + Reward
            </button>
          )}

          <h3>Choice groups</h3>
          <p className="rm-sub">
            Players pick up to “max picks” from each group.
          </p>
          {form.choiceGroups.map((g, gi) => (
            <div className="rm-group" key={gi}>
              <div className="rm-row">
                <input
                  aria-label={`Group ${gi + 1} label`}
                  placeholder="Label"
                  disabled={readOnly}
                  value={g.label}
                  onChange={(e) =>
                    setGroup(gi, { ...g, label: e.target.value })
                  }
                />
                <label className="rm-check">
                  Max picks
                  <input
                    type="number"
                    min="1"
                    disabled={readOnly}
                    value={g.maxPicks}
                    onChange={(e) =>
                      setGroup(gi, { ...g, maxPicks: e.target.value })
                    }
                  />
                </label>
                {!readOnly && (
                  <button
                    type="button"
                    className="btn"
                    onClick={() =>
                      upd({
                        choiceGroups: form.choiceGroups.filter(
                          (_, j) => j !== gi
                        ),
                      })
                    }
                  >
                    Remove group
                  </button>
                )}
              </div>
              {g.options.map((o, oi) => (
                <RewardRow
                  key={oi}
                  r={o}
                  inGroup
                  heroes={heroes}
                  items={items}
                  readOnly={readOnly}
                  onChange={(n) =>
                    setGroup(gi, {
                      ...g,
                      options: g.options.map((x, j) => (j === oi ? n : x)),
                    })
                  }
                  onRemove={() =>
                    setGroup(gi, {
                      ...g,
                      options: g.options.filter((_, j) => j !== oi),
                    })
                  }
                />
              ))}
              {!readOnly && (
                <button
                  type="button"
                  className="btn"
                  onClick={() =>
                    setGroup(gi, {
                      ...g,
                      options: [...g.options, blankReward()],
                    })
                  }
                >
                  + Option
                </button>
              )}
            </div>
          ))}
          {!readOnly && (
            <button
              type="button"
              className="btn"
              onClick={() =>
                upd({ choiceGroups: [...form.choiceGroups, blankGroup()] })
              }
            >
              + Choice group
            </button>
          )}

          <div className="field" style={{ marginTop: 16 }}>
            <label htmlFor="claim-window">
              Claim window (hours) <span className="opt">(optional)</span>
            </label>
            <input
              id="claim-window"
              type="number"
              min="1"
              disabled={readOnly}
              value={form.claimWindowHours}
              onChange={(e) => upd({ claimWindowHours: e.target.value })}
            />
            <p className="rm-hint">
              With a claim window, every group needs 1 to max-picks default
              options: what a player gets if they never choose.
            </p>
          </div>

          {errors.length > 0 && (
            <ul className="rm-errors" role="alert">
              {errors.map((e, i) => (
                <li key={i}>{e.message}</li>
              ))}
            </ul>
          )}
          {!readOnly && (
            <button
              type="button"
              className="btn btn-primary"
              disabled={busy}
              onClick={onSave}
            >
              {busy ? 'Saving...' : 'Save rewards'}
            </button>
          )}
        </>
      )}
    </section>
  )
}

// ---- 4. Preview ------------------------------------------------------------------
function PreviewSection({ raid }) {
  const hp = Math.round(raid.targetScore)
  return (
    <section className="glass-card rm-section" aria-labelledby="rm-preview">
      <h2 id="rm-preview">4 · Preview</h2>
      <p className="rm-sub">
        How players will see it (the real chip, and the raid screen header).
      </p>
      <div className="rm-previews">
        <div className="rm-phone" data-testid="rm-chip-preview">
          <RaidChip raid={raid} now={Date.now()} onOpen={() => {}} />
        </div>
        <div className="rm-phone" data-testid="rm-screen-preview">
          <div className="raid-screen">
            <header className="raid-hero">
              <BossArt
                boss={raid.boss}
                className="raid-hero-art"
                alt={raid.boss.name}
              />
              <h1 className="raid-name">{raid.boss.name}</h1>
              {cleanTagline(raid.boss.tagline) && (
                <p className="raid-tagline">
                  &ldquo;{cleanTagline(raid.boss.tagline)}&rdquo;
                </p>
              )}
            </header>
            <div className="raid-body">
              <RaidLore lore={raid.boss.lore} description={raid.description} />
              <section className="raid-hp">
                <div className="raid-hp-row">
                  <span className="raid-hp-label">BOSS HP</span>
                  <span className="raid-hp-num">
                    {hp.toLocaleString()} / {hp.toLocaleString()}
                  </span>
                </div>
                <div className="raid-hp-bar">
                  <div
                    className="raid-hp-fill"
                    style={{ transform: 'scaleX(1)' }}
                  />
                </div>
              </section>
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}

// ---- 5. Publish -------------------------------------------------------------------
function PublishSection({ eventId, status, checklist, busy, onToggle }) {
  const published = status === 'PUBLISHED'
  return (
    <section className="glass-card rm-section" aria-labelledby="rm-publish">
      <h2 id="rm-publish">5 · Switch</h2>
      <p className="rm-sub">
        Status: <b>{status || 'not saved yet'}</b>
      </p>
      <ul className="rm-checklist" aria-label="Publish checklist">
        {checklist.items.map((i) => (
          <li
            key={i.key}
            className={i.ok ? 'is-ok' : 'is-no'}
            data-testid={`check-${i.key}`}
          >
            <span aria-hidden="true">{i.ok ? '✓' : '✗'}</span>
            <span>
              {i.label}
              {!i.ok && <span className="rm-hint"> — {i.hint}</span>}
            </span>
          </li>
        ))}
      </ul>
      <button
        type="button"
        className="btn btn-primary"
        disabled={
          busy ||
          !eventId ||
          status === 'CANCELLED' ||
          (!published && !checklist.allGreen)
        }
        onClick={onToggle}
      >
        {published ? 'Unpublish' : 'Publish'}
      </button>
    </section>
  )
}

// ---- cancel -------------------------------------------------------------------------
function CancelSection({ event, busy, onConfirm }) {
  const [open, setOpen] = useState(false)
  const [checking, setChecking] = useState(false)
  const [typedRequired, setTypedRequired] = useState(false)
  const [typed, setTyped] = useState('')
  // Closes whenever another raid is picked.
  useEffect(() => {
    setOpen(false)
    setTyped('')
  }, [event?.id])
  if (isRaidCancelled(event)) {
    return (
      <section className="glass-card rm-section" aria-labelledby="rm-cancel">
        <h2 id="rm-cancel">Cancel</h2>
        <span className="rm-badge" data-testid="raid-cancelled-badge">
          Cancelled
        </span>
      </section>
    )
  }
  if (!canCancelRaid(event)) {
    // The section always shows, so it can be found; the button only when it applies.
    return (
      <section className="glass-card rm-section" aria-labelledby="rm-cancel">
        <h2 id="rm-cancel">Cancel</h2>
        <p className="rm-sub" data-testid="cancel-note">
          {!event
            ? 'Pick a raid in section 2 to cancel it.'
            : isRaidDefeated(event)
              ? "A defeated raid can't be cancelled."
              : `A ${String(event.status || '').toLowerCase()} raid can't be cancelled.`}
        </p>
      </section>
    )
  }

  async function start() {
    setChecking(true)
    let fighters = Number(event.currentScore) > 0
    if (!fighters && event.status === 'PUBLISHED') {
      // A fresh look at the leaderboard; if it cannot be read, play safe.
      try {
        const top = await getRaidTop(event.id, 1)
        fighters = Array.isArray(top) && top.length > 0
      } catch {
        fighters = true
      }
    }
    setTypedRequired(cancelNeedsTypedName(event, fighters))
    setTyped('')
    setChecking(false)
    setOpen(true)
  }
  const canConfirm = !typedRequired || typedNameMatches(typed, event.name)
  return (
    <section className="glass-card rm-section" aria-labelledby="rm-cancel">
      <h2 id="rm-cancel">Cancel</h2>
      {!open ? (
        <button
          type="button"
          className="btn rm-danger"
          disabled={busy || checking}
          onClick={start}
        >
          {checking ? 'Checking...' : 'Cancel raid'}
        </button>
      ) : (
        <div
          role="alertdialog"
          aria-label="Cancel this raid"
          data-testid="cancel-dialog"
        >
          <p>{CANCEL_CONFIRM_TEXT}</p>
          {typedRequired && (
            <div className="field">
              <label htmlFor="cancel-name">
                This raid already has fighters. Type its name (
                <b>{event.name}</b>) to confirm.
              </label>
              <input
                id="cancel-name"
                value={typed}
                onChange={(e) => setTyped(e.target.value)}
                autoComplete="off"
              />
            </div>
          )}
          <div className="rm-row">
            <button
              type="button"
              className="btn rm-danger"
              disabled={busy || !canConfirm}
              onClick={() => onConfirm()}
            >
              {busy ? 'Cancelling...' : 'Yes, cancel raid'}
            </button>
            <button
              type="button"
              className="btn"
              disabled={busy}
              onClick={() => setOpen(false)}
            >
              Keep raid
            </button>
          </div>
        </div>
      )}
    </section>
  )
}

// ---- 6. Live ------------------------------------------------------------------------
function LiveSection({ event, top }) {
  if (!event || event.status !== 'PUBLISHED') return null
  const cur = Number(event.currentScore) || 0
  const tgt = Number(event.targetScore) || 0
  return (
    <section className="glass-card rm-section" aria-labelledby="rm-live">
      <h2 id="rm-live">6 · Live</h2>
      <div className="rm-live">
        <div className="rm-stat">
          <b>{Math.round(cur).toLocaleString()}</b>damage dealt
        </div>
        <div className="rm-stat">
          <b>{Math.round(tgt).toLocaleString()}</b>boss HP
          {tgt > 0 && ` · ${Math.min(100, Math.round((cur / tgt) * 100))}%`}
        </div>
        <div className="rm-stat">
          <b>{event.raidDefeatedAt ? 'Defeated' : 'Alive'}</b>
          {event.raidDefeatedAt
            ? new Date(event.raidDefeatedAt).toLocaleString()
            : 'boss'}
        </div>
      </div>
      <h3>Top 10</h3>
      {top == null ? (
        <p className="rm-hint">Loading…</p>
      ) : top.length === 0 ? (
        <p className="rm-hint">No one has fought yet.</p>
      ) : (
        <ol>
          {top.map((f, i) => (
            <li key={f.userId || i}>
              {f.name} — {Number(f.damage).toFixed(1)}
            </li>
          ))}
        </ol>
      )}
    </section>
  )
}

// ---- page -------------------------------------------------------------------------------
export default function RaidManagerPage() {
  const { user, loading: userLoading } = useCurrentUser()
  const allowed = canManageEvents(user)
  const [bosses, setBosses] = useState([])
  const [heroes, setHeroes] = useState([])
  const [items, setItems] = useState([])
  const [events, setEvents] = useState([])
  const [eventId, setEventId] = useState('')
  const [event, setEvent] = useState(null)
  const [form, setForm] = useState(BLANK_RAID)
  const [rewardsForm, setRewardsForm] = useState(blankRewardsForm())
  const [savedRewards, setSavedRewards] = useState(null)
  const [rewardErrors, setRewardErrors] = useState([])
  const [top, setTop] = useState(null)
  const [note, setNote] = useState(null)
  const [busy, setBusy] = useState('')

  const loadBosses = useCallback(async () => {
    const page = await findBosses()
    setBosses(page?.content || [])
  }, [])
  const loadEvents = useCallback(async () => {
    const page = await findStaffEvents()
    setEvents((page?.content || []).filter((e) => e.type === 'RAID'))
  }, [])

  useEffect(() => {
    if (userLoading || !allowed) return
    Promise.allSettled([
      loadBosses(),
      loadEvents(),
      findHeroes(1, 200).then((p) => setHeroes(p?.content || [])),
      getStoreCatalog().then((p) => setItems(p?.content || [])),
    ]).then((results) => {
      if (results.some((r) => r.status === 'rejected')) {
        setNote({
          kind: 'error',
          message: 'Some lists could not be loaded. Refresh to try again.',
        })
      }
    })
  }, [userLoading, allowed, loadBosses, loadEvents])

  const selectEvent = useCallback(async (id) => {
    setEventId(id)
    setNote(null)
    setRewardErrors([])
    setTop(null)
    if (!id) {
      setEvent(null)
      setForm(BLANK_RAID)
      setRewardsForm(blankRewardsForm())
      setSavedRewards(null)
      return
    }
    try {
      const [ev, rw] = await Promise.all([
        getEventDetail(id),
        getRaidRewardsAdmin(id).catch(() => null),
      ])
      setEvent(ev)
      setForm({
        name: ev.name || '',
        description: ev.description || '',
        venue: ev.venue || '',
        date: toLocal(ev.date),
        entryFee: String(ev.entryFee ?? '0'),
        capacity: ev.capacity == null ? '' : String(ev.capacity),
        registrationDeadline: toLocal(ev.registrationDeadline),
        targetScore: ev.targetScore == null ? '' : String(ev.targetScore),
        bossId: ev.bossId || ev.boss?.id || '',
      })
      setSavedRewards(rw)
      setRewardsForm(rw ? rewardsFormFrom(rw) : blankRewardsForm())
      if (ev.status === 'PUBLISHED')
        getRaidTop(id, 10)
          .then(setTop)
          .catch(() => setTop([]))
    } catch (err) {
      setNote({
        kind: 'error',
        message: raidAdminErrorMessage(err, 'Could not load this raid.'),
      })
    }
  }, [])

  const boss = useMemo(
    () => bosses.find((b) => b.id === form.bossId) || null,
    [bosses, form.bossId]
  )
  const checklist = useMemo(
    () => raidChecklist({ form, boss, rewards: savedRewards }),
    [form, boss, savedRewards]
  )
  const defeated = rewardsLocked(event)

  if (userLoading) {
    return (
      <div className="create-event-page">
        <Navbar />
        <div className="create-event-wrap">
          <p>Loading...</p>
        </div>
        <Footer />
      </div>
    )
  }
  if (!allowed) return <Navigate to="/events" replace />

  async function saveRaid() {
    setNote(null)
    if (!form.name.trim() || !form.date) {
      return setNote({
        kind: 'error',
        message: 'A raid needs a name and an end date.',
      })
    }
    if (!(Number(form.targetScore) > 0)) {
      return setNote({
        kind: 'error',
        message: 'A raid needs a targetScore (the boss HP) above 0.',
      })
    }
    setBusy('raid')
    try {
      const fields = {
        eventId,
        name: form.name.trim(),
        description: form.description,
        venue: form.venue,
        date: form.date,
        entryFee: form.entryFee === '' ? null : Number(form.entryFee),
        capacity: form.capacity === '' ? null : Number(form.capacity),
        registrationDeadline: form.registrationDeadline || null,
        type: 'RAID',
        targetScore: Number(form.targetScore),
        bossId: form.bossId || null,
      }
      let id = eventId
      if (!id) {
        const create = { ...fields }
        delete create.eventId
        delete create.bossId
        const created = await saveRaidEvent({ ...create, status: 'DRAFT' })
        id = created?.id || created?.eventId || ''
        if (id && form.bossId) {
          await updateRaidEvent({ ...fields, eventId: id })
        }
      } else {
        await updateRaidEvent(fields)
      }
      await loadEvents()
      setNote({ kind: 'success', message: 'Raid saved.' })
      if (id) await selectEvent(id)
      else
        setNote({
          kind: 'success',
          message: 'Raid created. Pick it in the list to continue.',
        })
    } catch (err) {
      setNote({ kind: 'error', message: raidAdminErrorMessage(err) })
    } finally {
      setBusy('')
    }
  }

  async function saveRewards() {
    setNote(null)
    const check = validateRewards(rewardsForm)
    setRewardErrors(check.errors)
    if (!check.ok) return
    setBusy('rewards')
    try {
      await setRaidRewards(eventId, buildRewardsPayload(rewardsForm))
      const rw = await getRaidRewardsAdmin(eventId).catch(() => null)
      setSavedRewards(rw)
      setNote({ kind: 'success', message: 'Rewards saved.' })
    } catch (err) {
      setNote({ kind: 'error', message: raidAdminErrorMessage(err) })
    } finally {
      setBusy('')
    }
  }

  async function cancelRaid() {
    setBusy('cancel')
    try {
      await cancelRaidEvent(eventId)
      setNote({ kind: 'success', message: 'Raid cancelled.' })
      await loadEvents()
      await selectEvent(eventId)
    } catch (err) {
      setNote({ kind: 'error', message: raidAdminErrorMessage(err) })
    } finally {
      setBusy('')
    }
  }

  async function togglePublish() {
    const publishing = event?.status !== 'PUBLISHED'
    if (publishing) {
      if (!checklist.allGreen) return
      const ok = window.confirm(
        'Publish this raid? The rewards cannot change once the boss is defeated.'
      )
      if (!ok) return
    } else if (
      !window.confirm('Unpublish this raid? Players will no longer see it.')
    ) {
      return
    }
    setBusy('status')
    try {
      await setEventStatus(eventId, publishing ? 'PUBLISHED' : 'DRAFT')
      setNote({
        kind: 'success',
        message: publishing ? 'Raid published.' : 'Raid unpublished.',
      })
      await loadEvents()
      await selectEvent(eventId)
    } catch (err) {
      setNote({ kind: 'error', message: raidAdminErrorMessage(err) })
    } finally {
      setBusy('')
    }
  }

  return (
    <div className="create-event-page">
      <Navbar />
      <div className="create-event-wrap rm-wrap">
        <div className="create-event-inner">
          <header className="create-event-header">
            <h1>Raid Manager</h1>
            <p>Boss, raid, rewards and the publish switch.</p>
          </header>
          <Notice note={note} />
          <BossSection
            bosses={bosses}
            heroes={heroes}
            onChanged={loadBosses}
            onNote={setNote}
          />
          <RaidSection
            events={events}
            eventId={eventId}
            onSelect={selectEvent}
            form={form}
            setForm={setForm}
            bosses={bosses}
            onSave={saveRaid}
            busy={busy === 'raid'}
            defeated={defeated}
          />
          <RewardsSection
            eventId={eventId}
            locked={defeated}
            heroes={heroes}
            items={items}
            form={rewardsForm}
            setForm={setRewardsForm}
            onSave={saveRewards}
            busy={busy === 'rewards'}
            errors={rewardErrors}
          />
          <PreviewSection raid={previewRaid(form, boss, event)} />
          <PublishSection
            eventId={eventId}
            status={event?.status}
            checklist={checklist}
            busy={busy === 'status'}
            onToggle={togglePublish}
          />
          <CancelSection
            event={event}
            busy={busy === 'cancel'}
            onConfirm={cancelRaid}
          />
          <LiveSection event={event} top={top} />
        </div>
      </div>
      <Footer />
    </div>
  )
}

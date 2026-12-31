import { useCallback, useEffect, useRef, useState } from 'react'
import type { Speaker } from '../types/conference'
import { useReducedMotion } from '../hooks/useReducedMotion'
import { SpotlightCard } from './SpotlightCard'
import './keynote-speakers.css'

export function SpeakerCarousel({ speakers, kind }: { speakers: Speaker[]; kind: 'keynote' | 'invited' }) {
  const titleId = `${kind}-detail-name`
  const [selected, setSelected] = useState<Speaker | null>(null)
  const [hovered, setHovered] = useState(false)
  const [focused, setFocused] = useState(false)
  const track = useRef<HTMLDivElement>(null)
  const animationFrame = useRef<number | null>(null)
  const dialog = useRef<HTMLDialogElement>(null)
  const reducedMotion = useReducedMotion()

  const stopScrolling = useCallback(() => {
    if (animationFrame.current !== null) cancelAnimationFrame(animationFrame.current)
    animationFrame.current = null
    if (track.current) track.current.style.scrollSnapType = ''
  }, [])

  useEffect(() => stopScrolling, [stopScrolling])

  const advance = useCallback((direction: number) => {
    const grid = track.current
    const card = grid?.firstElementChild
    if (!grid || !card) return
    stopScrolling()
    const step = card.getBoundingClientRect().width + parseFloat(getComputedStyle(grid).columnGap)
    const end = grid.scrollWidth - grid.clientWidth
    const left = direction > 0 && grid.scrollLeft >= end - 2 ? 0
      : direction < 0 && grid.scrollLeft <= 2 ? end
      : Math.max(0, Math.min(end, (Math.round(grid.scrollLeft / step) + direction) * step))
    if (reducedMotion) {
      grid.scrollTo({ left, behavior: 'instant' })
      return
    }
    const start = grid.scrollLeft
    const startedAt = performance.now()
    // Disable snapping during the animation so it does not fight each frame.
    grid.style.scrollSnapType = 'none'
    const tick = (now: number) => {
      const progress = Math.min((now - startedAt) / 500, 1)
      const eased = progress * progress * (3 - 2 * progress)
      grid.scrollLeft = start + (left - start) * eased
      if (progress < 1) animationFrame.current = requestAnimationFrame(tick)
      else stopScrolling()
    }
    animationFrame.current = requestAnimationFrame(tick)
  }, [reducedMotion, stopScrolling])

  useEffect(() => {
    if (hovered || focused || selected || reducedMotion) return
    const timer = window.setInterval(() => {
      if (!document.hidden) advance(1)
    }, 2500)
    return () => window.clearInterval(timer)
  }, [advance, hovered, focused, selected, reducedMotion])

  useEffect(() => {
    if (!selected) return
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { document.body.style.overflow = overflow }
  }, [selected])

  const showDetails = (speaker: Speaker) => {
    setSelected(speaker)
    dialog.current?.showModal()
  }

  return (
    <div className="keynote-speakers" onMouseEnter={() => setHovered(true)} onMouseLeave={() => setHovered(false)}
      onPointerDown={() => setFocused(false)}
      onFocus={event => setFocused(event.target.matches(':focus-visible'))} onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false) }}>
      <div ref={track} className="keynote-speaker-grid" aria-label={`Confirmed ${kind} speakers`} tabIndex={0}
        onPointerDown={stopScrolling} onWheel={stopScrolling} onKeyDown={stopScrolling}>
        {speakers.map((speaker) => (
          <SpotlightCard className="keynote-speaker-card" key={speaker.name}>
            <img className="keynote-speaker-photo" src={`${import.meta.env.BASE_URL}${speaker.portrait}`} alt={speaker.name} loading="lazy" />
            <h3>{speaker.name}</h3>
            <p className="keynote-speaker-affiliation">{speaker.affiliation}</p>
            <p className="keynote-speaker-topic">{speaker.topic}</p>
            <button className="keynote-speaker-details" type="button" aria-label={`View details for ${speaker.name}`} onClick={() => showDetails(speaker)}>
              {speaker.abstract ? 'Abstract & biography' : 'Biography'} <span aria-hidden="true">↗</span>
            </button>
          </SpotlightCard>
        ))}
      </div>
      <div className="keynote-speaker-controls" aria-label={`${kind} carousel controls`}>
        <button type="button" aria-label={`Previous ${kind} speaker`} onClick={() => advance(-1)}>←</button>
        <button type="button" aria-label={`Next ${kind} speaker`} onClick={() => advance(1)}>→</button>
      </div>
      <dialog ref={dialog} className="keynote-speaker-dialog" aria-labelledby={titleId} onClose={() => setSelected(null)}>
        <form method="dialog" className="keynote-dialog-controls">
          <button type="submit" className="pill-action-link">Close <span aria-hidden="true">×</span></button>
        </form>
        {selected && <div className="keynote-dialog-content">
          <div className="keynote-dialog-header">
            <img src={`${import.meta.env.BASE_URL}${selected.portrait}`} alt={selected.name} />
            <div>
              <p className="card-label">{kind.toUpperCase()} SPEAKER</p>
              <h2 id={titleId}>{selected.name}</h2>
              <p>{selected.affiliation}</p>
            </div>
          </div>
          <h3>{selected.topic}</h3>
          {selected.abstract ? <section aria-label="Abstract">
            <h4>Abstract</h4>
            {selected.abstract.map((paragraph, index) => <p key={index}>{paragraph}</p>)}
          </section> : <p>The lecture title and abstract will be announced later.</p>}
          <section aria-label="Biography">
            <h4>Biography</h4>
            {selected.biography?.map((paragraph, index) => <p key={index}>{paragraph}</p>)}
          </section>
        </div>}
      </dialog>
    </div>
  )
}

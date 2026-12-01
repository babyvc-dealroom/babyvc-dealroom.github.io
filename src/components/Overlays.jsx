import { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence, animate } from 'framer-motion';
import { useLang } from '../lib/i18n.jsx';
import { celebrate, sfx } from '../lib/fx.js';
import { ROUNDS } from '../content/public.js';
import TermSheet from './TermSheet.jsx';
import Icon from './Icon.jsx';
import { SCORING } from '../engine/scoring.js';
import { AutoTerms } from './Coach.jsx';

const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), select, textarea, [tabindex]:not([tabindex="-1"])';

// Modal dialog: Escape closes, Tab stays inside, focus goes back where it was on close.
export function Overlay({ open, onClose, children, label, wide }) {
  const box = useRef(null), close = useRef(onClose); close.current = onClose;
  useEffect(() => {
    if (!open) return;
    const back = document.activeElement;
    const t = setTimeout(() => { const f = box.current?.querySelector(FOCUSABLE); (f || box.current)?.focus({ preventScroll: true }); }, 60);
    const k = e => {
      if (e.key === 'Escape') close.current?.();
      if (e.key !== 'Tab' || !box.current) return;
      const els = [...box.current.querySelectorAll(FOCUSABLE)]; if (!els.length) return;
      const first = els[0], last = els[els.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    };
    addEventListener('keydown', k);
    return () => { clearTimeout(t); removeEventListener('keydown', k); back?.focus?.({ preventScroll: true }); };
  }, [open]);
  return (
    <AnimatePresence>
      {open && (
        <motion.div className="overlay" role="dialog" aria-modal="true" aria-label={label} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={e => e.target === e.currentTarget && onClose?.()}>
          <motion.div ref={box} tabIndex={-1} className={'overlay-box' + (wide ? ' wide' : '')} initial={{ y: 40, scale: 0.96 }} animate={{ y: 0, scale: 1 }} exit={{ y: 20, opacity: 0 }} transition={{ type: 'spring', stiffness: 300, damping: 26 }}>
            {children}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

// The envelope arrives sealed, the flap opens and the card slides out.
export function EnvelopeOverlay({ env, onClose }) {
  const { L, lx } = useLang();
  const [opened, setOpened] = useState(false);
  useEffect(() => { if (env) { setOpened(false); sfx.envelope(); const t = setTimeout(() => setOpened(true), 700); return () => clearTimeout(t); } }, [env]);
  const body = env && lx(env.payload.body);
  const keyName = env && (env.payload.key === 'spare' ? L('Busta di riserva', 'Spare envelope') : L('Busta ', 'Envelope ') + env.payload.key);
  return (
    <Overlay open={!!env} onClose={onClose} label={keyName}>
      {env && (
        <div className="env-scene">
          <div className={'envelope' + (opened ? ' open' : '')}>
            <div className="env-back" />
            <motion.div className="env-letter" initial={{ y: 40 }} animate={opened ? { y: -150 } : { y: 40 }} transition={{ type: 'spring', stiffness: 120, damping: 16, delay: 0.25 }}>
              <span className="env-key">{keyName}</span>
              <h3>{body.title}</h3>
              <p><AutoTerms text={body.text} /></p>
            </motion.div>
            <div className="env-front" />
            <div className="env-flap" />
          </div>
          <button type="button" className="btn primary" onClick={onClose}>{L('Letta, torniamo al tavolo', 'Read it, back to the table')}</button>
        </div>
      )}
    </Overlay>
  );
}

// Signing ceremony: the accepted term sheet gets two signatures and a stamp, then confetti.
export function SignedOverlay({ deal, names, onClose, children }) {
  const { L } = useLang();
  useEffect(() => { if (!deal) return; const t1 = setTimeout(sfx.sign, 2300), t2 = setTimeout(celebrate, 2450); return () => { clearTimeout(t1); clearTimeout(t2); }; }, [deal]);
  return (
    <Overlay open={!!deal} onClose={onClose} label={L('Deal firmato', 'Deal signed')} wide>
      {deal && (
        <div className="signed">
          <motion.div initial={{ rotate: -3, y: 60, opacity: 0 }} animate={{ rotate: 0, y: 0, opacity: 1 }} transition={{ type: 'spring', stiffness: 160, damping: 18 }}>
            <TermSheet round={deal.round} terms={deal.terms} extra={deal.extra} from="startup" fromName={names[0]} toName={names[1]} status="accepted" signing />
          </motion.div>
          <motion.h2 initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 2.6 }}>{L('Deal firmato. Quello che avete firmato resta firmato.', 'Deal signed. What you signed stays signed.')}</motion.h2>
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 2.9 }}>{children}</motion.div>
        </div>
      )}
    </Overlay>
  );
}

function CountUp({ to, delay = 0 }) {
  const { num } = useLang();
  const [v, setV] = useState(0);
  useEffect(() => { const c = animate(0, to, { duration: 1.4, delay, ease: 'easeOut', onUpdate: setV }); return () => c.stop(); }, [to, delay]);
  return <>{num(v, 1)}</>;
}

// Score reveal: only the totals (the breakdown stays with the judges). data: { round, sides: [{ role, name, total, mine }] }
export function ScoreOverlay({ data, onClose }) {
  const { L, lx } = useLang();
  useEffect(() => { if (data) { const t = setTimeout(sfx.score, 1500); const t2 = setTimeout(() => data.sides.some(x => x.mine !== false && x.total >= 60) && celebrate(), 1600); return () => { clearTimeout(t); clearTimeout(t2); }; } }, [data]);
  if (!data) return <Overlay open={false} />;
  const one = data.sides.length === 1;
  return (
    <Overlay open onClose={onClose} label={L('Punteggio', 'Score')}>
      <div className="score-reveal" style={{ '--rc': ROUNDS[data.round].color }}>
        <div className="sr-round"><Icon name={ROUNDS[data.round].icon} /> {lx(ROUNDS[data.round].name)}: {one ? L('il vostro punteggio', 'your score') : L('il punteggio del tavolo', 'the table\'s score')}</div>
        <div className={'sr-sides' + (one ? ' one' : '')}>
          {data.sides.map((x, i) => (
            <div key={x.role} className={'sr-side ' + x.role}>
              {!one && <span><Icon name={x.role === 'startup' ? 'bulb' : 'briefcase'} /> {x.name}</span>}
              <div className="sr-total"><CountUp to={x.total} delay={i * 0.3} /><small>/ {SCORING.max}</small></div>
            </div>
          ))}
        </div>
        <p className="hint">{L('Il dettaglio lo commenta il game master al debrief.', 'The game master goes through the details at the debrief.')}</p>
        <button type="button" className="btn primary" onClick={onClose}>{L('Vai alla classifica', 'See the leaderboard')}</button>
      </div>
    </Overlay>
  );
}

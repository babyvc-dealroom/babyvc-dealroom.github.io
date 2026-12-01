import { useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { useLang } from '../lib/i18n.jsx';
import { api } from '../lib/api/index.js';
import { scoreRound, hasExtra, SCORING } from '../engine/scoring.js';
import { LEVER_SHAPES } from '../engine/model.js';
import { ROUNDS } from '../content/public.js';
import { tableResults } from '../lib/useGame.js';
import { burst } from '../lib/fx.js';
import LeverInput from './LeverInput.jsx';
import Icon from './Icon.jsx';
import ConfirmButton from './ConfirmButton.jsx';
import { errText } from '../lib/net.js';
import { isPaper } from '../lib/phases.js';

const TRADES = [[10, ['Ogni concessione scambiata, più uno scambio creativo', 'Every concession traded, plus one creative trade']], [6, ['Ogni concessione scambiata', 'Every concession traded']], [2, ['Una concessione gratuita', 'One free concession']], [0, ['Più concessioni gratuite', 'Several free concessions']]];

// Facilitator's scoring form (Part C). In a paper game the facilitator copies terms, additional terms and votes
// from the signing sheet; in an app game they are prefilled. Only the two totals are shown, never the per-lever split.
export default function ScoreForm({ snap, table, round, sc }) {
  const T = useLang(); const { L, lx, num } = T;
  const g = snap.game;
  const all = tableResults(snap, table);
  const row = all[round];
  const vote = s => snap.votes.find(v => v.table_no === table && v.round === round && v.from_role === s)?.value;
  const init = () => ({
    outcome: row?.outcome || 'signed', terms: { ...(row?.terms || {}) }, extra: row?.extra || '', bonus: { f: 0, i: 0, ...(row?.bonus || {}) },
    trades: { f: 6, i: 6, ...(row?.trades || {}) }, facts: { f: 0, i: 0, ...(row?.facts || {}) }, breach: { f: false, i: false, ...(row?.breach || {}) },
    rel: { f: row?.rel?.f ?? vote('investor') ?? '', i: row?.rel?.i ?? vote('startup') ?? '' },
  });
  const [d, setD] = useState(init);
  const [msg, setMsg] = useState(''); const [busy, setBusy] = useState(false);
  const key = `${table}-${round}-${row?.updated_at || ''}-${row?.status || ''}`;
  useEffect(() => { setD(init()); setMsg(''); }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  // Votes may arrive after the form opened.
  useEffect(() => { setD(x => ({ ...x, rel: { f: x.rel.f === '' ? vote('investor') ?? '' : x.rel.f, i: x.rel.i === '' ? vote('startup') ?? '' : x.rel.i } })); }, [snap.votes]); // eslint-disable-line react-hooks/exhaustive-deps

  const prev = { 1: all[1], 2: all[2] };
  const cards = sc.scoring(round);
  const score = useMemo(() => scoreRound(round, d, prev, cards, sc.refs), [d, round, all[1], all[2], cards, sc.refs]); // eslint-disable-line react-hooks/exhaustive-deps
  const filled = cards.length > 0 && score.levers.every(x => x.filled);
  const set = (path, v) => setD(x => { const n = JSON.parse(JSON.stringify(x)); const [a, b] = path.split('.'); if (b) n[a][b] = v; else n[a] = v; return n; });
  const teams = snap.teams.filter(t => t.table_no === table);
  const paper = isPaper(g);
  const withExtra = hasExtra({ outcome: d.outcome, extra: d.extra });
  const nameOf = r => teams.find(t => t.role === r)?.name;

  const save = async () => {
    if (d.outcome === 'signed' && !filled) { setMsg(L('Compila tutte e 3 le leve prima di salvare un deal firmato.', 'Fill in all 3 levers before saving a signed deal.')); return; }
    setBusy(true);
    try {
      const result = { f: score.f, i: score.i };
      const extra = d.outcome === 'signed' ? d.extra.trim() : '';
      const bonus = extra ? { f: +d.bonus.f || 0, i: +d.bonus.i || 0 } : {};
      await api.saveResult({ game_id: g.id, table_no: table, round, outcome: d.outcome, terms: d.terms, extra: extra || null, bonus, trades: d.trades, rel: d.rel, facts: d.facts, breach: d.breach, result, status: 'scored', offer_id: row?.offer_id || null });
      await api.postEvent({ game_id: g.id, table_no: table, round, kind: 'scored', audience: 'all', payload: result });
      setMsg(paper ? L('Salvato. Le squadre vedono il punteggio al debrief; la classifica si aggiorna.', 'Saved. The squads see their score at the debrief; the leaderboard updates.') : L('Salvato. Le squadre vedono il punteggio e la classifica si aggiorna.', 'Saved. The squads see their score and the leaderboard updates.')); burst(0.75, 0.8);
    } catch (x) { setMsg(L('Non salvato. ', 'Not saved. ') + errText(x, L)); }
    setBusy(false);
  };

  const Side = ({ s, role }) => {
    const x = score[s];
    return (
      <div className={'side-score ' + role}>
        <div className="ss-h"><Icon name={role === 'startup' ? 'bulb' : 'briefcase'} /> {nameOf(role)}</div>
        <motion.div className="ss-total" key={x.total.toFixed(1)} initial={{ scale: 1.2 }} animate={{ scale: 1 }}>{num(x.total, 1)}<small>/{SCORING.max}</small></motion.div>
        {x.breach && <p className="hint"><Icon name="alert" /> {L('Valore conquistato a zero: firmato oltre il walk-away.', 'Claim value set to zero: signed beyond the walk-away.')}</p>}
        {withExtra && <div className="field"><span>{L('Bonus dei giudici sulle clausole aggiuntive', 'Judges\' bonus on the additional terms')}</span>
          <div className="seg small">{[[5, '+5'], [0, '0'], [-5, '-5']].map(([v, t]) => <button key={v} type="button" aria-pressed={(+d.bonus[s] || 0) === v} onClick={() => set('bonus.' + s, v)}>{t}</button>)}</div></div>}
        <label className="field"><span>{L('Scambi', 'Trades')}</span><select value={d.trades[s]} onChange={e => set('trades.' + s, +e.target.value)}>{TRADES.map(([p, t]) => <option key={p} value={p}>{p}: {L(...t)}</option>)}</select></label>
        <div className="row2">
          <label className="field"><span>{L('Voto relazione ricevuto', 'Relationship vote received')}</span><input type="number" min="0" max="10" value={d.rel[s]} onChange={e => set('rel.' + s, e.target.value)} placeholder="0-10" /></label>
          <label className="field"><span>{L('Fatti inventati', 'Invented facts')}</span><input type="number" min="0" value={d.facts[s]} onChange={e => set('facts.' + s, e.target.value)} /></label>
        </div>
        <label className="chk"><input type="checkbox" checked={!!d.breach[s]} onChange={e => set('breach.' + s, e.target.checked)} /> {L('Ha firmato oltre il walk-away della sua carta (gli altri casi li rileva la pagina)', 'Signed beyond the walk-away on its card (other cases are detected)')}</label>
      </div>
    );
  };

  return (
    <div className="scoreform" style={{ '--rc': ROUNDS[round].color }}>
      {!cards.length && <p className="walkwarn"><Icon name="alert" /> {L('Griglie di punteggio non caricate: controlla che il pacchetto riservato sia nel database (supabase/seed_content.sql).', 'Scoring cards not loaded: check that the confidential pack is in the database (supabase/seed_content.sql).')}</p>}
      <div className="seg">{[['signed', L('Firmato', 'Signed')], ['argued', L('No deal argomentato', 'Well-argued no deal')], ['none', L('No deal', 'No deal')]].map(([v, t]) => <button key={v} type="button" aria-pressed={d.outcome === v} onClick={() => set('outcome', v)}>{t}</button>)}</div>
      {row?.offer_id ? <p className="hint"><Icon name="check" /> {L('Leve precompilate dal term sheet firmato al tavolo.', 'Levers prefilled from the term sheet signed at the table.')}</p>
        : paper && <p className="hint"><Icon name="pen" /> {L('Copia dal foglio firme i 3 termini, le clausole aggiuntive e i due voti.', 'Copy the 3 terms, the additional terms and the two votes from the signing sheet.')}</p>}
      <div className="sf-levers">
        {LEVER_SHAPES[round].map((s, i) => {
          return (
            <div key={s.key} className="sf-lever">
              <LeverInput idx={i} round={round} shape={s} value={d.terms[s.key]} onChange={v => set('terms.' + s.key, v)} check={d.terms[s.key + 'Check']} onCheck={c => set('terms.' + s.key + 'Check', c)} />
            </div>
          );
        })}
      </div>
      {d.outcome === 'signed' && <label className="field extra-field"><span>{L('Clausole aggiuntive (dal foglio firme; vuoto se non ce ne sono)', 'Additional terms (from the signing sheet; empty if none)')}</span>
        <textarea value={d.extra} onChange={e => set('extra', e.target.value)} maxLength={500} rows={2} /></label>}
      <div className="sf-sides"><Side s="f" role="startup" /><Side s="i" role="investor" /></div>
      <div className="row">
        <button type="button" className="btn primary big" onClick={save} disabled={busy}><Icon name="check" /> {row?.status === 'scored' ? L('Aggiorna il punteggio', 'Update the score') : paper ? L('Salva', 'Save') : L('Salva e mostra il punteggio', 'Save and reveal the score')}</button>
        {row && <ConfirmButton onConfirm={() => api.deleteResult(g.id, table, round)}>{L('Cancella risultato', 'Delete result')}</ConfirmButton>}
      </div>
      {msg && <p className="msg">{msg}</p>}
      <p className="hint">{lx(ROUNDS[round].name)}: {L('chiusura 20, conquistato 3×15, creato 3×5, scambi 10, relazione 10, bonus dei giudici ±5 solo con clausole aggiuntive, -10 per ogni fatto inventato. Massimo 105.', 'close 20, claim 3×15, create 3×5, trades 10, relationship 10, judges\' bonus ±5 only with additional terms, -10 per invented fact. Maximum 105.')}</p>
    </div>
  );
}

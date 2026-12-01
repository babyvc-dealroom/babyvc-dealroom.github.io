import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { useLang } from '../lib/i18n.jsx';
import { useNewItems, tableResults } from '../lib/useGame.js';
import { useScenario } from '../lib/useScenario.js';
import { OPENING } from '../engine/model.js';
import { STORY } from '../content/public.js';
import { isPaper } from '../lib/phases.js';
import Journey from '../components/Journey.jsx';
import Leaderboard from '../components/Leaderboard.jsx';
import LearnHub, { ConceptOverlay, QuizOverlay } from '../components/Learn.jsx';
import { ScoreOverlay } from '../components/Overlays.jsx';
import { tourSeen } from '../components/Spotlight.jsx';
import Icon from '../components/Icon.jsx';

const onceKey = (...a) => 'bvc-once-' + a.join('-');
const firstTime = k => { try { if (localStorage.getItem(k)) return false; localStorage.setItem(k, '1'); return true; } catch { return false; } };
const tableKey = id => 'bvc-watch-table-' + id;

// A player's phone in a paper game: the squads negotiate at the table and sign the signing sheet.
// The phone shows the Journey of the chosen table (with free play), Learn and the two leagues.
// It never sees offers, cards or envelopes, and every table's results arrive at the debrief.
// preview: the game master or a facilitator who entered with the code only sees exactly what a phone sees:
// the results and sweet spots they may already know are hidden until the round is over, as for players.
export default function Watch({ snap: full, preview }) {
  const { L, lx } = useLang();
  const nav = useNavigate();
  const g = full.game;
  const over = r => r < g.round || (r === g.round && ['debrief', 'exit', 'ended'].includes(g.phase));
  const snap = useMemo(() => (preview ? { ...full, results: (full.results || []).filter(r => over(r.round)), me: { ...full.me, role: 'viewer' } } : full), [full, preview]); // eslint-disable-line react-hooks/exhaustive-deps
  const [sp] = useSearchParams();
  const [table, setTableState] = useState(() => {
    const q = +sp.get('t');
    let saved = 0; try { saved = +localStorage.getItem(tableKey(g.id)); } catch { /* ignore */ }
    const t = q || saved;
    return t >= 1 && t <= g.n_tables ? t : null;
  });
  const setTable = t => { setTableState(t); try { localStorage.setItem(tableKey(g.id), String(t)); } catch { /* ignore */ } };
  useEffect(() => { if (table) try { localStorage.setItem(tableKey(g.id), String(table)); } catch { /* ignore */ } }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const [tab, setTab] = useState('journey');
  const scAll = useScenario(full);
  const sc = useMemo(() => {
    if (!preview) return scAll;
    const refs = {}, revealed = {};
    for (const r of [1, 2, 3]) { revealed[r] = scAll.revealed[r] && over(r); refs[r] = revealed[r] ? scAll.refs[r] : { ...OPENING[r] }; }
    return { ...scAll, refs, revealed };
  }, [scAll, preview, g.round, g.phase]); // eslint-disable-line react-hooks/exhaustive-deps
  const [score, setScore] = useState(null);
  const [concept, setConcept] = useState(null);
  const [quiz, setQuiz] = useState(null);
  const teams = snap.teams.filter(t => t.table_no === table);
  const nameOf = r => teams.find(t => t.role === r)?.name;
  const results = useMemo(() => tableResults(snap, table), [snap, table]);

  // Concept of the round at the brief, quiz at the debrief: once per phone and round.
  useEffect(() => {
    const me = snap.me.user_id;
    if (g.phase === 'brief' && firstTime(onceKey('concept', g.id, me, g.round))) {
      if (tourSeen('viewer')) setTimeout(() => setConcept(g.round), 3400);
      else { const on = () => { removeEventListener('bvc-tour-end', on); setConcept(g.round); }; addEventListener('bvc-tour-end', on); }
    }
    if (g.phase === 'debrief' && firstTime(onceKey('quiz', g.id, me, g.round))) setTimeout(() => setQuiz(g.round), 2500);
  }, [g.phase, g.round]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (['exit', 'ended'].includes(g.phase)) setTab('journey'); else if (g.phase === 'debrief') setTab('board'); }, [g.phase]);

  // The table's score arrives with the debrief, when every table's results become visible.
  const scored = useMemo(() => Object.values(results).filter(r => r.status === 'scored' && r.result).map(r => ({ ...r, key: r.round + '-' + r.updated_at })), [results]);
  useNewItems(scored, useCallback(r => setScore({ round: r.round, sides: [
    { role: 'startup', name: nameOf('startup'), total: r.result.f?.total || 0 },
    { role: 'investor', name: nameOf('investor'), total: r.result.i?.total || 0 }] }), [table, snap.teams])); // eslint-disable-line react-hooks/exhaustive-deps

  const banner = preview && (
    <div className="preview-banner" role="status">
      <Icon name="screen" /> <span>{L('Anteprima: così vede la partita il telefono di un giocatore. Sei entrato con il solo codice da un dispositivo dello staff.', 'Preview: this is what a player\'s phone sees. You entered with the code only from a staff device.')}</span>
      <button type="button" className="btn small" onClick={() => nav('/g/' + g.id)}>{full.me.role === 'admin' ? L('Torna alla sala di controllo', 'Back to the control room') : L('Torna ai tuoi tavoli', 'Back to your tables')}</button>
    </div>
  );
  const picker = (
    <div className="table-pick" role="radiogroup" aria-label={L('Il tuo tavolo', 'Your table')}>
      {Array.from({ length: g.n_tables }, (_, k) => k + 1).map(t => (
        <button key={t} type="button" role="radio" aria-checked={table === t} className={'tp' + (table === t ? ' on' : '')} onClick={() => setTable(t)}>
          <b>{t}</b><small>{snap.teams.find(x => x.table_no === t && x.role === 'startup')?.name} vs {snap.teams.find(x => x.table_no === t && x.role === 'investor')?.name}</small>
        </button>
      ))}
    </div>
  );

  if (!table || g.phase === 'lobby') return (
    <div className="lobby watch-lobby">
      {banner}
      <motion.div className="lobby-card" initial={{ scale: 0.95, opacity: 0 }} animate={{ scale: 1, opacity: 1 }}>
        <h2>{table ? L(`Sei al tavolo ${table}`, `You are at table ${table}`) : L('A che tavolo sei?', 'Which table are you at?')}</h2>
        <p className="hint">{L('Il numero è sul tavolo o sul foglio firme. Puoi cambiarlo quando vuoi.', 'The number is on the table or the signing sheet. You can change it any time.')}</p>
        {picker}
        {!isPaper(g) && <p className="hint warn"><Icon name="key" /> {L('Questa partita si gioca anche dal telefono: per mandare offerte e firmare entra con il PIN della tua squadra.', 'This game is also played from the phone: to send offers and sign, join with your squad PIN.')}</p>}
        {g.phase === 'lobby' && table && <div className="waiting"><span className="spark" /> {L('In attesa che il game master apra il primo round…', 'Waiting for the game master to open the first round…')}</div>}
      </motion.div>
      <p className="lede">{lx(STORY)}</p>
    </div>
  );

  const tabs = [['journey', 'route', 'Journey'], ['learn', 'bulb', L('Impara', 'Learn')], ['board', 'trophy', L('Classifica', 'Leaderboard')]];
  return (
    <div className="play watch">
      {banner}
      <div className="play-head">
        <span className="side-badge table"><Icon name="users" /> {L('Tavolo', 'Table')} {table}</span>
        <span className="vs"><b>{nameOf('startup')}</b> vs <b>{nameOf('investor')}</b></span>
        <button type="button" className="linkbtn" onClick={() => setTableState(null)}>{L('Cambia tavolo', 'Change table')}</button>
      </div>
      <p className="hint watch-note"><Icon name="pen" /> {L('Trattate al tavolo e firmate sul foglio firme: il facilitator inserisce i termini e i voti. Qui contate prima di firmare.', 'Negotiate at the table and sign the signing sheet: the facilitator enters the terms and votes. Here you count before you sign.')}</p>
      <nav className="tabs" role="tablist">{tabs.map(([id, ic, t]) => <button key={id} type="button" role="tab" data-tab={id} aria-selected={tab === id} onClick={() => setTab(id)}><Icon name={ic} /><span>{t}</span></button>)}</nav>
      {tab === 'journey' && <Journey results={results} nRounds={g.n_rounds} refs={sc.refs} revealed={sc.revealed} />}
      {tab === 'learn' && <LearnHub round={g.round} nRounds={g.n_rounds} />}
      {tab === 'board' && <Leaderboard snap={snap} highlight={teams.map(t => t.id)} />}
      <ConceptOverlay round={concept} onClose={() => setConcept(null)} onMore={() => { setConcept(null); setTab('learn'); }} />
      <QuizOverlay round={score ? null : quiz} onClose={() => setQuiz(null)} />
      <ScoreOverlay data={score} onClose={() => { setScore(null); setTab('board'); }} />   {/* the quiz waits for the score to be closed */}
    </div>
  );
}

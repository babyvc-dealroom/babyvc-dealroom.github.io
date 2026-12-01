import { useLang } from '../lib/i18n.jsx';
import { useCountdown } from '../lib/useGame.js';
import { PHASE_LABEL, briefStep, BRIEF_STEP } from '../lib/phases.js';

// The phase name; during the brief it follows the handout: «Read» for the first 4 of 7 minutes, then «Plan».
export default function PhaseName({ game }) {
  const { L } = useLang();
  const step = briefStep(game, useCountdown(game.phase_ends_at));
  return <>{step ? L(...BRIEF_STEP[step]) : L(...PHASE_LABEL[game.phase])}</>;
}

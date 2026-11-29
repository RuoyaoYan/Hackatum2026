import type { Evaluation } from './model.mts';

const signed = (points: number) => (points >= 0 ? `+${points}` : `${points}`);

/** Plain-language account of one decision, built only from the trace the model returned. */
export function explain({ decision, trace }: Evaluation): string[] {
  const verdict = decision.kind === 'warning' ? `WARN (${decision.mode}) -> offers ${decision.choices.join(' / ')}` : 'QUIET';
  const lines = [`${verdict}; predicted intent "${decision.predictedIntent}", score ${trace.score}, reason ${decision.reasons.join(', ')}`];
  if (trace.fixedRule) {
    lines.push(`  fixed rule decided: ${trace.fixedRule} (learned weights are not consulted)`);
    return lines;
  }
  for (const term of trace.terms) lines.push(`  ${signed(term.points)}  ${term.label}`);
  if (!trace.terms.length) lines.push('   0  no supporting facts in this observation');
  lines.push(`  ${signed(trace.routinePoints)}  verified routine here (${trace.routineUses} intended use${trace.routineUses === 1 ? '' : 's'}, counted up to 4)`);
  lines.push(`  ${signed(trace.correction)}  owner's explicit right/wrong answers (bounded to +-2)`);
  lines.push(`  evidence rule: ${trace.evidenceNote} -> ${trace.evidenceOk ? 'met' : 'NOT met'}`);
  lines.push(`  score ${trace.score} vs warning threshold ${trace.threshold}`);
  if (trace.learnedQuiet) lines.push('  owner said "wrong" twice in this context, so the model stays quiet until a new routine appears');
  if (trace.suppressed) lines.push(`  suppressed: ${trace.suppressed}`);
  return lines;
}

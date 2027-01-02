import { ArrowRight, HelpCircle } from 'lucide-react';
import { GAIN_LESSONS } from '../lib/education';
export const LESSON_SKETCH_PATHS = ['M5 48L32 45L52 10L76 55L101 29L127 38L155 35', 'M5 48L30 48L56 44L82 40L108 37L133 35L155 35', 'M5 51L30 15L54 44L78 30L102 37L128 34L155 35'];
export function ConceptSketch({ index, term }: { index: number; term: string }) {
  return <div className={`concept-sketch sketch-${index}`}><svg viewBox="0 0 160 65" role="img" aria-label={`Concept sketch for ${term}; illustrative, not live data`}><path d="M0 35H160" stroke="#9aaec8" strokeDasharray="4 4"/><path d={LESSON_SKETCH_PATHS[index] ?? LESSON_SKETCH_PATHS[0]} fill="none" stroke="currentColor" strokeWidth="2.5"/></svg><small>Concept sketch · not live data</small></div>;
}
export function LearningCards({ onTry }: { onTry: (challenge: number) => void }) {
  return <section className="pid-learning-section"><div className="section-intro"><span className="learning-kicker">MEET THE THREE HELPERS</span><h2>There’s a little science in every wobble.</h2><p>Engineers call these three ideas PID control. They work together.</p></div><div className="pid-learning-cards">{GAIN_LESSONS.map((g,i) => <article className={`panel lesson-card lesson-${i}`} key={g.key}><span className="lesson-letter">{g.key[1].toUpperCase()}</span><span className="engineering-term">{g.term}</span><h3>{g.title}</h3><p>{g.short} {g.detail.split('. ')[0]}.</p><ConceptSketch index={i} term={g.term}/><details className="inline-help"><summary><HelpCircle size={13}/>What’s happening here?</summary><p>{g.detail}</p></details><button className="text-button" onClick={() => onTry(g.experiment)}>Try a related challenge<ArrowRight size={14}/></button></article>)}</div></section>;
}

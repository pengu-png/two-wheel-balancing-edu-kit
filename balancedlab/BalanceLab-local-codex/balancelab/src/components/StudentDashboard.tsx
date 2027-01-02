import { useState, type ReactNode } from 'react';
import { ArrowRight, BookOpen, Circle, Compass, FlaskConical, Hand, HelpCircle, Play, RotateCcw, ShieldCheck, Square, Waves } from 'lucide-react';
import type { GainRanges, LearningMode, PID, Session, Telemetry } from '../lib/types';
import { GAIN_LESSONS, studentStatus, wobble } from '../lib/education';
import { StudentControls } from './StudentControls';
import { GraphExplorer } from './GraphExplorer';
import { ConceptSketch, LearningCards } from './LearningCards';
import { CHALLENGES, MiniChallenges } from './MiniChallenges';
import { StudentResults } from './StudentResults';
import { Walkthrough } from './Walkthrough';

export type StudentModel = {
  learningMode: LearningMode;
  page: string;
  mode: string;
  data: Telemetry | null;
  valid: boolean;
  history: Telemetry[];
  draft: PID;
  applied: PID | null;
  ranges: GainRanges;
  setDraft: (value: PID) => void;
  apply: () => Promise<unknown>;
  push: () => Promise<unknown>;
  onEmergency: () => Promise<unknown>;
  lockedTrial: boolean;
  recording: boolean;
  elapsed: number;
  busy: boolean;
  onRecord: () => void;
  twin: ReactNode;
  compactTwin: ReactNode;
  challengeTwin: ReactNode;
  controlPanel: ReactNode;
  sessions: Session[];
  lastTrial?: Session | null;
  challenge: number;
  setChallenge: (index: number) => void;
  onChallenge: (index: number, prediction: string) => Promise<void>;
  navigate: (page: string) => void;
  onSwitchMode: (mode: LearningMode) => void;
};

const GUIDED_QUESTIONS: Record<keyof PID, string> = {
  kp: 'What does Kp change?',
  ki: 'What does Ki change?',
  kd: 'What does Kd change?',
};

const PREDICTIONS: Record<keyof PID, string[]> = {
  kp: [
    'It will push back harder and may swing more.',
    'It will return near upright slower.',
    'It will stop moving completely.',
    'I am not sure yet. Let’s find out!',
  ],
  ki: [
    'It will slowly pull away any lasting lean.',
    'It will react instantly to a push.',
    'It will change very little in this simulator.',
    'I am not sure yet. Let’s find out!',
  ],
  kd: [
    'It will cross the target fewer times.',
    'It will lean further after a push.',
    'It will become faster and more bouncy.',
    'I am not sure yet. Let’s find out!',
  ],
};

export function StudentDashboard({ model: m }: { model: StudentModel }) {
  const [tour, setTour] = useState(false);
  const [lessonIndex, setLessonIndex] = useState(0);
  const [learnPrediction, setLearnPrediction] = useState('');
  const status = studentStatus(m.data, m.valid);
  const wobbleLevel = m.valid ? wobble(m.history) : { label: 'Unavailable', value: null };
  const lesson = GAIN_LESSONS[lessonIndex];
  const otherKeys = GAIN_LESSONS.map(g => g.key).filter(k => k !== lesson.key);
  const needsVisibleControls = m.mode === 'LIVE' || !!m.data?.fixture_phase || m.data?.state !== 'BALANCING';

  const allControls = (
    <StudentControls
      draft={m.draft}
      applied={m.applied}
      ranges={m.ranges}
      setDraft={m.setDraft}
      apply={m.apply}
      disabled={!m.valid || m.recording || m.busy}
      learn={m.learningMode === 'Learn'}
    />
  );

  function closeTour() {
    setTour(false);
    try { localStorage.setItem('balancelab.tour.dismissed', 'yes'); } catch { /* Optional preference. */ }
  }

  function tryChallenge(index: number) {
    m.setChallenge(index);
    m.navigate('Experiment Lab');
  }

  function selectLesson(next: number) {
    setLessonIndex(next);
    setLearnPrediction('');
  }

  const safetyPanelSection = needsVisibleControls
    ? m.controlPanel
    : (
      <details className="play-controls-disclosure">
        <summary>
          <ShieldCheck size={15} />
          <span>Robot power &amp; reset controls</span>
        </summary>
        <div className="play-controls-body">{m.controlPanel}</div>
      </details>
    );

  return (
    <div className="student-experience">
      {m.page === 'Overview' && m.learningMode === 'Play' && (
        <>
          <div className="view-intro compact">
            <div>
              <h1>Play</h1>
              <p>Tweak a setting, give the robot a push, and watch it recover.</p>
            </div>
            <button className="text-button intro-tour-link" onClick={() => setTour(true)}>
              <HelpCircle size={15} />Quick tour
            </button>
          </div>

          <div className="play-workbench">
            <div className="stack">
              <section id="robot-playground" className="playground-wrapper">
                {m.twin}
                <div className={`robot-friendly-feedback ${status.tone}`} role="status">
                  <span className="feedback-indicator" />
                  <span>{status.message}</span>
                  <details>
                    <summary aria-label="How is robot status decided?"><HelpCircle size={15} /></summary>
                    <p>Balancing means error within ±2° and motion within ±3°/s. Recovering means the measured angle is moving toward the target. Missing or stale data never counts as balancing.</p>
                  </details>
                </div>
                <div className="play-wobble-row">
                  <span className="wobble-label">
                    Wobble
                    <details className="wobble-help">
                      <summary aria-label="How is wobble measured?"><HelpCircle size={12} /></summary>
                      <p>Standard deviation of angle error over the last 3 seconds. Low: below 0.5°. Moderate: 0.5–2°. High: 2° or more. Needs 1 second and 10 samples.</p>
                    </details>
                  </span>
                  <strong>{wobbleLevel.label}</strong>
                  <small>{wobbleLevel.value == null ? 'Collecting samples…' : `${wobbleLevel.value.toFixed(2)}° recent variation`}</small>
                </div>
                <div className="playground-actions">
                  <button
                    className="button push-button"
                    disabled={m.mode !== 'SIMULATION' || !m.valid || m.data?.state !== 'BALANCING' || m.busy || m.lockedTrial}
                    onClick={() => void m.push()}
                  >
                    <Hand size={20} />
                    <span>
                      Give the robot a push!
                      <small>Simulation-only nudge</small>
                    </span>
                    <ArrowRight size={17} />
                  </button>
                  <button
                    className={`button secondary record-try ${m.recording ? 'recording' : ''}`}
                    disabled={!m.recording && !m.valid}
                    onClick={m.onRecord}
                  >
                    {m.recording ? <Square size={15} /> : <Circle size={15} />}
                    {m.recording ? `Stop · ${m.elapsed.toFixed(0)}s` : 'Record a try'}
                  </button>
                </div>
                {m.mode !== 'SIMULATION' && (
                  <p className="live-push-note">Pushes are Simulation only. Use the robot controls on the right for live hardware.</p>
                )}
              </section>

              <GraphExplorer key="play-graph" history={m.history} mode={m.mode} valid={m.valid} openInitially={false} label="See the response graph" />

              <div className="next-step-strip">
                <span className="next-step-icon"><BookOpen size={18} /></span>
                <div>
                  <strong>Curious why that changed the wobble?</strong>
                  <span>Walk through one setting at a time with a prediction and live graph.</span>
                </div>
                <button className="button secondary" onClick={() => m.onSwitchMode('Learn')}>
                  Open Learn<ArrowRight size={15} />
                </button>
              </div>
            </div>

            <div className="stack">
              {allControls}
              {safetyPanelSection}
            </div>
          </div>
        </>
      )}

      {m.page === 'Overview' && m.learningMode === 'Learn' && (
        <>
          <div className="learn-header">
            <div>
              <span className="learning-kicker">GUIDED LESSON · 0{lessonIndex + 1} OF 0{GAIN_LESSONS.length}</span>
              <h1>{GUIDED_QUESTIONS[lesson.key]}</h1>
              <p>{lesson.short}</p>
            </div>
            <div className="lesson-tabs" role="tablist" aria-label="Choose a guided lesson">
              {GAIN_LESSONS.map((g, i) => (
                <button
                  key={g.key}
                  role="tab"
                  aria-selected={lessonIndex === i}
                  className={lessonIndex === i ? 'selected' : ''}
                  onClick={() => selectLesson(i)}
                >
                  <span className={`lesson-pill-letter pill-${i}`}>{g.key.toUpperCase()}</span>
                  <span>
                    <strong>{g.label}</strong>
                    <small>{g.term}</small>
                  </span>
                </button>
              ))}
            </div>
          </div>

          <div className="learn-workbench">
            <section className="panel learn-worksheet" aria-label="Guided investigation">
              <div className="worksheet-step">
                <div className="step-heading">
                  <span className="step-number">1</span>
                  <div>
                    <h2>Make a prediction</h2>
                    <p>Before changing {lesson.key.toUpperCase()}, guess what will happen.</p>
                  </div>
                </div>
                <label className="sr-only" htmlFor="learn-prediction">Prediction for {lesson.term}</label>
                <select
                  id="learn-prediction"
                  className="learn-select"
                  value={learnPrediction}
                  onChange={e => setLearnPrediction(e.target.value)}
                  disabled={m.recording}
                >
                  <option value="">Choose a prediction (optional)</option>
                  {PREDICTIONS[lesson.key].map(opt => (
                    <option key={opt} value={opt}>{opt}</option>
                  ))}
                </select>
              </div>

              <div className="worksheet-step">
                <div className="step-heading">
                  <span className="step-number">2</span>
                  <div>
                    <h2>Change one thing: {lesson.term}</h2>
                    <p>Move the slider, apply your change, and watch the graph respond.</p>
                  </div>
                </div>
                <StudentControls
                  draft={m.draft}
                  applied={m.applied}
                  ranges={m.ranges}
                  setDraft={m.setDraft}
                  apply={m.apply}
                  disabled={!m.valid || m.recording || m.busy}
                  learn={true}
                  focusKey={lesson.key}
                  embedded
                />
                <details className="other-gains-disclosure">
                  <summary>Adjust the other two gains</summary>
                  <StudentControls
                    draft={m.draft}
                    applied={m.applied}
                    ranges={m.ranges}
                    setDraft={m.setDraft}
                    apply={m.apply}
                    disabled={!m.valid || m.recording || m.busy}
                    learn={true}
                    onlyKeys={otherKeys}
                    embedded
                  />
                </details>
                <div className="learn-run-row">
                  <button
                    className="button primary"
                    disabled={!m.valid || m.busy || !m.applied || m.recording || m.mode !== 'SIMULATION'}
                    onClick={() => void m.onChallenge(lesson.experiment, learnPrediction)}
                  >
                    {m.recording ? <span className="dot red pulse" /> : m.lastTrial ? <RotateCcw size={15} /> : <Play size={15} />}
                    {m.recording ? `Recording · ${Math.min(m.elapsed, 12).toFixed(1)} / 12s` : 'Run 12s test'}
                  </button>
                  <button className="button secondary" onClick={() => m.navigate('Experiment Lab')}>
                    All experiments
                  </button>
                </div>
                {m.mode !== 'SIMULATION' && (
                  <p className="live-push-note inline">
                    Guided 12-second push tests are Simulation only.{' '}
                    <button className="text-button inline-link" onClick={() => m.navigate('Settings')}>Open Settings</button>
                  </p>
                )}
              </div>

              <div className="worksheet-step">
                <div className="step-heading">
                  <span className="step-number">3</span>
                  <div>
                    <h2>Connect it to the graph</h2>
                    <p>{lesson.prompt}</p>
                  </div>
                </div>
                <ConceptSketch index={lessonIndex} term={lesson.term} />
                <p className="worksheet-detail">{lesson.detail}</p>
                <details className="reflection">
                  <summary>Reflection question</summary>
                  <p>{CHALLENGES[lesson.experiment].reflection}</p>
                </details>
              </div>
            </section>

            <div className="stack learn-evidence">
              <GraphExplorer key="learn-graph" history={m.history} mode={m.mode} valid={m.valid} alwaysOpen label="Live response graph" />

              <div className="learn-companion">
                {m.compactTwin}
                <div className="stack learn-companion-side">
                  {safetyPanelSection}
                  <div className="next-step-strip compact">
                    <div>
                      <strong>Next step</strong>
                      <span>Save two runs and compare them side by side in Results.</span>
                    </div>
                    <button className="text-button" onClick={() => m.navigate('Results & Comparison')}>
                      Open Results<ArrowRight size={14} />
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <details className="learn-overview-disclosure">
            <summary>
              <Compass size={16} />
              <span>Compare all three PID helpers (Kp, Ki, Kd)</span>
            </summary>
            <LearningCards onTry={tryChallenge} />
          </details>
        </>
      )}

      {m.page === 'Experiment Lab' && (
        <>
          <div className="view-intro">
            <div>
              <span className="learning-kicker">EXPERIMENTS</span>
              <h1>Test an idea with a 12-second challenge</h1>
              <p>Each simulation test resets, starts, and applies the same bounded push so runs are comparable.</p>
            </div>
          </div>
          <MiniChallenges
            index={m.challenge}
            setIndex={m.setChallenge}
            onStart={m.onChallenge}
            recording={m.recording}
            elapsed={m.elapsed}
            disabled={!m.valid || m.busy || !m.applied}
            mode={m.mode}
            twin={m.challengeTwin}
            controls={allControls}
            history={m.history}
            valid={m.valid}
            lastTrial={m.lastTrial}
            onCompare={() => m.navigate('Results & Comparison')}
            onSettings={() => m.navigate('Settings')}
          />
        </>
      )}

      {m.page === 'Results & Comparison' && (
        <>
          <div className="view-intro">
            <div>
              <span className="learning-kicker">RESULTS</span>
              <h1>Compare your recordings</h1>
              <p>Pick two runs to inspect the curves, target crossings, and biggest lean side by side.</p>
            </div>
          </div>
          <StudentResults sessions={m.sessions} onNew={() => m.navigate('Experiment Lab')} />
        </>
      )}

      <div className="student-learning-footer">
        <span><Waves size={15} />Play first. Ask why. Compare evidence.</span>
        <button className="text-button" onClick={() => setTour(true)}>
          <HelpCircle size={14} />Replay tour
        </button>
      </div>
      {tour && <Walkthrough onClose={closeTour} onEmergency={m.mode === 'LIVE' ? m.onEmergency : undefined} />}
    </div>
  );
}

import { useCallback, useRef, useState } from 'react';
import FlowerCanvas, { DURATION } from './components/FlowerCanvas.jsx';
import { TOTAL_SENTENCES } from './geometry/petalCoordinates.js';
import languageData from './data/languageData.json';
import './App.css';

const PHASES = [
  { id: 'bud', label: 'bud', start: 0.0, jump: 0.2 },
  { id: 'stem', label: 'stem', start: 2.0, jump: 2.4 },
  { id: 'bloom', label: 'bloom', start: 4.2, jump: 5.5 },
  { id: 'quote', label: 'quote', start: 20.5, jump: 21.2 },
];

function formatTime(sec) {
  const s = Math.max(0, Math.min(DURATION, Math.floor(sec)));
  const mm = String(Math.floor(s / 60)).padStart(2, '0');
  const ss = String(s % 60).padStart(2, '0');
  return `${mm}:${ss}`;
}

export default function App() {
  const timelineRef = useRef(0);
  const [time, setTime] = useState(0);
  const [isPlaying, setIsPlaying] = useState(true);
  const [userOrbiting, setUserOrbiting] = useState(false);

  const handleTimeUpdate = useCallback((t) => {
    setTime(t);
  }, []);

  const handleUserOrbitStart = useCallback(() => {
    setUserOrbiting(true);
  }, []);

  const jumpTo = (targetSec) => {
    timelineRef.current = targetSec;
    setTime(targetSec);
    setUserOrbiting(false);
    setIsPlaying(true);
  };

  const handleReplay = () => {
    jumpTo(0);
  };

  const handleScrub = (e) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const targetSec = ratio * DURATION;
    timelineRef.current = targetSec;
    setTime(targetSec);
  };

  const totalLangs = languageData.length;
  const sentenceProgress = 1 - Math.pow(1 - Math.min(1, (time + 0.65) / 10.85), 2.8);
  const currentSentences = Math.round(TOTAL_SENTENCES * sentenceProgress);
  const quoteOpacity = Math.max(0, Math.min(1, (time - 20.8) / 1.8));
  const progressPct = (time / DURATION) * 100;

  // Determine current active phase
  let activePhase = 'bud';
  for (const p of PHASES) {
    if (time >= p.start) activePhase = p.id;
  }

  return (
    <div className="stage">
      {/* Subtle top title strip matching Language_of_Love — React · Three.js */}
      <header className="top-bar">
        <div className="window-dots" aria-hidden="true">
          <span className="dot dot-red" />
          <span className="dot dot-yellow" />
          <span className="dot dot-green" />
        </div>
        <div className="top-title">Language_of_Love — React · Three.js</div>
        <div className="top-right">117 · 22,186</div>
      </header>

      {/* Top-left telemetry HUD */}
      <aside className="hud-stats">
        <div className="stat-block">
          <div className="stat-label">sentences</div>
          <div className="stat-value">
            <span className="stat-primary">{currentSentences.toLocaleString()}</span>
            <span className="stat-total"> / {TOTAL_SENTENCES.toLocaleString()}</span>
          </div>
        </div>
        <div className="stat-block">
          <div className="stat-label">languages</div>
          <div className="stat-value">
            <span className="stat-primary">{totalLangs}</span>
            <span className="stat-total"> / {totalLangs}</span>
          </div>
        </div>
      </aside>

      {/* Fullscreen WebGL Three.js Canvas */}
      <main className="canvas-wrap">
        <FlowerCanvas
          timelineRef={timelineRef}
          isPlaying={isPlaying}
          userOrbiting={userOrbiting}
          onUserOrbitStart={handleUserOrbitStart}
          onTimeUpdate={handleTimeUpdate}
        />
      </main>

      {/* Poetic closing quote */}
      <div
        className="quote-overlay"
        style={{
          opacity: quoteOpacity,
          transform: `translate(-50%, ${(1 - quoteOpacity) * 12}px)`,
        }}
      >
        <p>Love has no language,</p>
        <p>yet every language knows how to express it.</p>
      </div>

      {/* Bottom timeline & phase controls */}
      <footer className="bottom-bar">
        <div
          className="progress-track"
          onClick={handleScrub}
          role="slider"
          aria-label="Animation timeline"
          aria-valuemin={0}
          aria-valuemax={DURATION}
          aria-valuenow={Math.round(time)}
          tabIndex={0}
        >
          <div className="progress-fill" style={{ width: `${progressPct}%` }} />
        </div>

        <div className="controls-row">
          <nav className="phase-pills" aria-label="Animation phases">
            {PHASES.map((phase) => {
              const isActive = activePhase === phase.id;
              return (
                <button
                  key={phase.id}
                  type="button"
                  className={`phase-btn ${isActive ? 'active' : ''}`}
                  onClick={() => jumpTo(phase.jump)}
                >
                  <span className="phase-dot">•</span>
                  {phase.label}
                </button>
              );
            })}
          </nav>

          <div className="right-controls">
            {userOrbiting && (
              <button
                type="button"
                className="ctrl-btn accent"
                onClick={() => setUserOrbiting(false)}
              >
                auto-camera
              </button>
            )}
            <button
              type="button"
              className="ctrl-btn"
              onClick={() => {
                if (time >= DURATION && !isPlaying) {
                  handleReplay();
                } else {
                  setIsPlaying((p) => !p);
                }
              }}
            >
              {isPlaying ? (time >= DURATION ? 'orbiting' : 'pause') : 'play'}
            </button>
            <button type="button" className="ctrl-btn" onClick={handleReplay}>
              replay
            </button>
            <span className="time-readout">{formatTime(time)}</span>
          </div>
        </div>
      </footer>
    </div>
  );
}

import './impulse-shell.css';
import type { SimPhase } from '../contracts/sim';

export interface ImpulseSettings {
  music: number;
  sfx: number;
  shake: number;
  bloom: number;
  tutorialSeen: boolean;
}

const SETTINGS_KEY = 'impulse_skybreaker_settings_v1';

const DEFAULT_SETTINGS: ImpulseSettings = {
  music: 1,
  sfx: 1,
  shake: 1,
  bloom: 1,
  tutorialSeen: false,
};

export interface ImpulseShellHooks {
  onEnter: () => void;
  onNewPilot: () => void;
  onSettingsChange: (settings: ImpulseSettings) => void;
  onPauseForSettings: () => void;
}

export interface ImpulseShellSync {
  phase: SimPhase;
  paused: boolean;
  combo: number;
  score: number;
  bestScore: number;
  sorties: number;
  healthRatio: number;
  impulseCooldown: number;
  impulseMax: number;
  impulseActive: boolean;
}

type Screen = 'title' | 'tutorial' | 'settings' | 'flight' | 'hidden';

function clamp01(value: number, fallback: number): number {
  if (!Number.isFinite(value)) return fallback;
  return Math.max(0, Math.min(1, value));
}

function loadSettings(): ImpulseSettings {
  try {
    const raw = window.localStorage.getItem(SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<ImpulseSettings>;
    return {
      music: clamp01(Number(parsed.music), 1),
      sfx: clamp01(Number(parsed.sfx), 1),
      shake: clamp01(Number(parsed.shake), 1),
      bloom: clamp01(Number(parsed.bloom), 1),
      tutorialSeen: Boolean(parsed.tutorialSeen),
    };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

function saveSettings(settings: ImpulseSettings): void {
  try {
    window.localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Private mode or a full disk should not block play.
  }
}

export class ImpulseShell {
  private readonly root: HTMLElement;
  private readonly hooks: ImpulseShellHooks;
  private settings: ImpulseSettings;
  private screen: Screen = 'title';
  private returnScreen: Screen = 'title';
  private lastCombo = 1;

  constructor(hooks: ImpulseShellHooks) {
    this.hooks = hooks;
    this.settings = loadSettings();
    document.getElementById('impulse-boot')?.remove();
    const root = document.createElement('div');
    root.className = 'impulse-root';
    root.id = 'impulse-root';
    document.body.appendChild(root);
    this.root = root;
    this.render();
    this.hooks.onSettingsChange(this.settings);
  }

  getSettings(): ImpulseSettings {
    return { ...this.settings };
  }

  isBlockingInput(): boolean {
    return this.screen === 'title' || this.screen === 'tutorial' || this.screen === 'settings';
  }

  /** Title and first-run cards sit on the sunrise. In-flight settings leave the sortie visible. */
  showsCeremony(): boolean {
    if (this.screen === 'title' || this.screen === 'tutorial') return true;
    return this.screen === 'settings' && this.returnScreen !== 'flight';
  }

  confirmPrimary(): void {
    if (this.screen === 'tutorial') {
      this.setScreen('title');
      return;
    }
    if (this.screen === 'settings') {
      this.setScreen(this.returnScreen);
      return;
    }
    if (this.screen === 'title') {
      this.enterHangar();
    }
  }

  sync(state: ImpulseShellSync): void {
    if (this.screen === 'flight' || this.screen === 'hidden') {
      const playing = state.phase === 'playing' || state.phase === 'launching' || state.phase === 'dying';
      if (playing || state.phase === 'gameover') {
        if (this.screen !== 'flight') this.setScreen('flight');
        this.updateFlight(state);
      } else if (state.phase === 'hangar' && this.screen === 'flight') {
        this.setScreen('hidden');
      }
    }

    if (state.phase === 'playing' && state.combo > this.lastCombo && state.combo > 1) {
      this.popCombo(state.combo);
    }
    this.lastCombo = state.combo;
  }

  private enterHangar(): void {
    this.markTutorialSeen();
    this.setScreen('hidden');
    this.hooks.onEnter();
  }

  private markTutorialSeen(): void {
    if (this.settings.tutorialSeen) return;
    this.settings = { ...this.settings, tutorialSeen: true };
    saveSettings(this.settings);
  }

  private setScreen(screen: Screen): void {
    this.screen = screen;
    this.render();
  }

  private updateSetting<K extends keyof ImpulseSettings>(key: K, value: ImpulseSettings[K]): void {
    this.settings = { ...this.settings, [key]: value };
    saveSettings(this.settings);
    this.hooks.onSettingsChange(this.settings);
    const readout = this.root.querySelector(`[data-readout="${key}"]`);
    if (readout && typeof value === 'number') {
      readout.textContent = String(Math.round(value * 100));
    }
  }

  private updateFlight(state: ImpulseShellSync): void {
    const vignette = this.root.querySelector('.impulse-flight-vignette');
    vignette?.classList.toggle('is-critical', state.healthRatio > 0 && state.healthRatio < 0.34);
    const burst = this.root.querySelector('.impulse-burst');
    const fill = this.root.querySelector('.impulse-burst-fill') as HTMLElement | null;
    const label = this.root.querySelector('.impulse-burst-label');
    if (!burst || !fill || !label) return;
    const max = Math.max(1, state.impulseMax);
    const ready = state.impulseCooldown <= 0;
    const ratio = ready ? 1 : 1 - state.impulseCooldown / max;
    fill.style.transform = `scaleX(${Math.max(0, Math.min(1, ratio))})`;
    burst.classList.toggle('is-ready', ready || state.impulseActive);
    label.textContent = state.impulseActive ? 'BURST' : ready ? 'BURST READY' : 'BURST';
  }

  private popCombo(combo: number): void {
    const pop = this.root.querySelector('.impulse-combo-pop');
    if (!pop) return;
    pop.textContent = `x${combo}`;
    pop.classList.remove('is-on');
    void (pop as HTMLElement).offsetWidth;
    pop.classList.add('is-on');
  }

  private render(): void {
    this.root.dataset.screen = this.screen;
    if (this.screen === 'hidden') {
      this.root.innerHTML = '';
      return;
    }
    if (this.screen === 'flight') {
      this.root.innerHTML = `
        <div class="impulse-flight">
          <div class="impulse-flight-vignette"></div>
          <button type="button" class="impulse-btn impulse-gear" data-action="settings">SETTINGS</button>
          <div class="impulse-burst">
            <div class="impulse-burst-label">BURST READY</div>
            <div class="impulse-burst-track"><div class="impulse-burst-fill"></div></div>
          </div>
          <div class="impulse-combo-pop"></div>
        </div>`;
      this.bind();
      return;
    }

    const continueLabel = this.settings.tutorialSeen ? 'CONTINUE' : 'FIRST FLIGHT';
    this.root.innerHTML = `
      <div class="impulse-stars"></div>
      <div class="impulse-horizon"></div>
      <div class="impulse-craft" aria-hidden="true"></div>
      ${this.screen === 'title' ? this.titleMarkup(continueLabel) : ''}
      ${this.screen === 'tutorial' ? this.tutorialMarkup() : ''}
      ${this.screen === 'settings' ? this.settingsMarkup() : ''}`;
    this.bind();
  }

  private titleMarkup(primary: string): string {
    return `
      <div class="impulse-panel">
        <p class="impulse-kicker">NIGHT SORTIE</p>
        <h1 class="impulse-word">IMPULSE</h1>
        <p class="impulse-sub">SKYBREAKER</p>
        <p class="impulse-tag">Build a plane, break the horizon, and chain the combo before the sea pulls you under.</p>
        <div class="impulse-actions">
          <button type="button" class="impulse-btn impulse-btn-primary" data-action="enter">${primary}</button>
          <button type="button" class="impulse-btn" data-action="tutorial">HOW TO FLY</button>
          <button type="button" class="impulse-btn" data-action="settings">SETTINGS</button>
          <button type="button" class="impulse-btn" data-action="new">NEW PILOT</button>
        </div>
        <p class="impulse-credit">Remastered from <a href="https://github.com/krunked-fpv/krunked-skybreaker" target="_blank" rel="noreferrer">krunked-fpv/krunked-skybreaker</a></p>
      </div>`;
  }

  private tutorialMarkup(): string {
    return `
      <div class="impulse-card">
        <h2>HOW TO FLY</h2>
        <ol class="impulse-steps">
          <li><strong>01</strong><span><b>Thrust</b> with W or Up. <b>Turn</b> with A/D or the arrows. The nose leads; the tail whips when you cut thrust.</span></li>
          <li><strong>02</strong><span><b>Fire</b> with Z, J, or Space. Keep the combo alive by scoring before the meter drains.</span></li>
          <li><strong>03</strong><span><b>Impulse Burst</b> with Q, Shift, or a double-tap of thrust. It dashes and shrugs off hits for a heartbeat.</span></li>
          <li><strong>04</strong><span>On a phone, use the stick, FIRE, and a double-tap of BOOST. Pause is the top-right pill.</span></li>
        </ol>
        <div class="impulse-actions">
          <button type="button" class="impulse-btn impulse-btn-primary" data-action="enter">ENTER HANGAR</button>
          <button type="button" class="impulse-btn" data-action="back">BACK</button>
        </div>
      </div>`;
  }

  private settingsMarkup(): string {
    const row = (key: 'music' | 'sfx' | 'shake' | 'bloom', label: string): string => {
      const value = Math.round(this.settings[key] * 100);
      return `<label class="impulse-setting">${label}<input type="range" min="0" max="100" value="${value}" data-setting="${key}" /><span data-readout="${key}">${value}</span></label>`;
    };
    return `
      <div class="impulse-card">
        <h2>SETTINGS</h2>
        ${row('music', 'MUSIC')}
        ${row('sfx', 'SFX')}
        ${row('shake', 'SHAKE')}
        ${row('bloom', 'GLOW')}
        <p class="impulse-tag">Sorties, scores, and your hangar save in this browser.</p>
        <div class="impulse-actions">
          <button type="button" class="impulse-btn impulse-btn-primary" data-action="back">DONE</button>
        </div>
      </div>`;
  }

  private bind(): void {
    this.root.querySelectorAll('button[data-action]').forEach((node) => {
      node.addEventListener('click', () => {
        const action = (node as HTMLElement).dataset.action;
        if (action === 'enter') this.enterHangar();
        else if (action === 'tutorial') this.setScreen('tutorial');
        else if (action === 'settings') {
          this.returnScreen = this.screen === 'flight' ? 'flight' : 'title';
          if (this.screen === 'flight') this.hooks.onPauseForSettings();
          this.setScreen('settings');
        } else if (action === 'new') {
          if (window.confirm('Erase this pilot’s saved sorties and start over?')) {
            this.hooks.onNewPilot();
          }
        } else if (action === 'back') this.setScreen(this.returnScreen);
      });
    });
    this.root.querySelectorAll('input[data-setting]').forEach((node) => {
      node.addEventListener('input', () => {
        const input = node as HTMLInputElement;
        const key = input.dataset.setting as 'music' | 'sfx' | 'shake' | 'bloom';
        this.updateSetting(key, Number(input.value) / 100);
      });
    });
  }
}

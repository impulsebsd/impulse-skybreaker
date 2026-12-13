import { describe, expect, it } from 'vitest';
import type { InputState, PartIndex } from '../src/contracts/sim';
import { PALETTES, getPaletteById } from '../src/render/palettes';
import { sacredMeshStats } from '../src/render/sacred-stage';
import { POST_WATER_FRAG, OUTPASS_FRAG } from '../src/render/shaders';
import { ModRegistry, Simulation, createDefaultProfile } from '../src/sim';
import { createProceduralFallbackBundle } from '../src/vault';

const IDLE: InputState = { left: false, right: false, thrust: false, fire: false };
const gameData = createProceduralFallbackBundle().data;

function launchToPlaying(sim: Simulation) {
  const loadout = { weapon: 0 as PartIndex, body: 0 as PartIndex, engine: 0 as PartIndex };
  sim.launch(loadout, 'normal', 4242);
  let snap = sim.getSnapshot();
  let guard = 0;
  while (snap.phase === 'launching' && guard < 60) {
    snap = sim.step(IDLE);
    guard++;
  }
  expect(snap.phase).toBe('playing');
  return snap;
}

describe('Impulse Skybreaker features', () => {
  it('ships the Impulse palette and selects it for a new pilot', () => {
    const impulse = getPaletteById('impulse');
    expect(impulse.name).toBe('IMPULSE');
    expect(impulse.unlockMissionsRequired).toBe(0);
    expect(PALETTES.some((p) => p.id === 'impulse')).toBe(true);
    expect(createDefaultProfile().selectedPaletteId).toBe('impulse');
    expect(POST_WATER_FRAG).toContain('impulseFill');
    expect(OUTPASS_FRAG).toContain('impulseFinish');
    expect(OUTPASS_FRAG).toContain('fragColor = vec4(cta.rgb, 1.0);');
    const mesh = sacredMeshStats();
    expect(mesh.icosahedronEdges).toBe(30);
    expect(mesh.tetrahedronEdges).toBe(6);
  });

  it('dashes on burst, then ignores a hit during the burst window', () => {
    const burstSim = new Simulation(gameData, new ModRegistry());
    const coastSim = new Simulation(gameData, new ModRegistry());
    launchToPlaying(burstSim);
    launchToPlaying(coastSim);

    const burstSnap = burstSim.step({ ...IDLE, thrust: true, burst: true });
    const coastSnap = coastSim.step({ ...IDLE, thrust: true });
    const dvx = burstSnap.player.vx - coastSnap.player.vx;
    const dvy = burstSnap.player.vy - coastSnap.player.vy;
    expect(Math.hypot(dvx, dvy)).toBeGreaterThan(4);
    expect(burstSim.getImpulseStatus().cooldown).toBeGreaterThan(0);
    expect(burstSim.getImpulseStatus().active).toBe(true);

    const health = burstSim.getSnapshot().player.health;
    burstSim.damagePlayer(30);
    expect(burstSim.getSnapshot().player.health).toBe(health);

    for (let i = 0; i < 20; i++) burstSim.step(IDLE);
    expect(burstSim.getImpulseStatus().active).toBe(false);
    burstSim.damagePlayer(30);
    expect(burstSim.getSnapshot().player.health).toBeLessThan(health);
  });

  it('leaves an ordinary step unchanged when burst is omitted', () => {
    const a = new Simulation(gameData, new ModRegistry());
    const b = new Simulation(gameData, new ModRegistry());
    launchToPlaying(a);
    launchToPlaying(b);
    const left = a.step(IDLE);
    const right = b.step({ ...IDLE });
    expect(left.player.x).toBeCloseTo(right.player.x, 5);
    expect(left.player.y).toBeCloseTo(right.player.y, 5);
    expect(left.player.vx).toBeCloseTo(right.player.vx, 5);
    expect(left.score).toBe(right.score);
  });
});

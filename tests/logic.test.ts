import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generatePlan, weeksUntil, phasesFor, riegel } from '../src/lib/plan';
import { computeAdjustment, effectiveTargets, scoreWorkout } from '../src/lib/adapt';
import { createBackup, parseBackup } from '../src/lib/backup';
import { addDays, parseDutchDate, weekdayIndex, mondayOf } from '../src/lib/dates';
import { parseDuration, parseKm, formatPace } from '../src/lib/format';
import type { GoalInput, Workout, Goal } from '../src/lib/types';

const base: GoalInput = {
  name: 'Test',
  distanceKm: 10,
  raceDate: '2027-03-21', // zondag
  startDate: '2026-12-07', // maandag
  daysPerWeek: 4,
  level: 'gemiddeld',
  refDistanceKm: 5,
  refTimeSec: 27 * 60,
  weeklyKm: 15,
};

test('datums', () => {
  assert.equal(weekdayIndex('2026-12-07'), 0);
  assert.equal(weekdayIndex('2026-12-13'), 6);
  assert.equal(mondayOf('2026-12-10'), '2026-12-07');
  assert.equal(addDays('2027-03-27', 2), '2027-03-29'); // over zomertijd heen
  assert.equal(parseDutchDate('21-03-2027'), '2027-03-21');
  assert.equal(parseDutchDate('31-02-2027'), null);
});

test('invoer lezen', () => {
  assert.equal(parseDuration('25:30'), 1530);
  assert.equal(parseDuration('1:02:05'), 3725);
  assert.equal(parseDuration('25:75'), null);
  assert.equal(parseKm('21,1'), 21.1);
  assert.equal(parseKm('abc'), null);
  assert.equal(formatPace(332), '5:32');
});

test('schema voor 10 km heeft juiste opbouw', () => {
  const plan = generatePlan(base);
  assert.equal(plan.totalWeeks, weeksUntil(base.startDate, base.raceDate));
  const last = plan.workouts[plan.workouts.length - 1];
  assert.equal(last.type, 'wedstrijd');
  assert.equal(last.date, base.raceDate);
  // Nooit meer dan 4 loopdagen per week
  const perWeek = new Map<number, number>();
  plan.workouts.forEach((w) => perWeek.set(w.week, (perWeek.get(w.week) ?? 0) + 1));
  for (const n of perWeek.values()) assert.ok(n <= 4);
  // Weekvolume stijgt nooit meer dan ~10% (afronding meegerekend)
  const vol = new Map<number, number>();
  plan.workouts.filter((w) => w.type !== 'wedstrijd').forEach((w) => vol.set(w.week, (vol.get(w.week) ?? 0) + w.baseDistanceKm));
  const weeks = [...vol.keys()].sort((a, b) => a - b);
  let maxSoFar = vol.get(weeks[0])!;
  for (let i = 1; i < weeks.length; i++) {
    const v = vol.get(weeks[i])!;
    assert.ok(v <= maxSoFar * 1.1 + 2, `week ${weeks[i]}`);
    maxSoFar = Math.max(maxSoFar, v);
  }
  // Tempo's kloppen: rustig trager dan tempo, tempo trager dan interval
  assert.ok(plan.paces.rustig > plan.paces.tempo && plan.paces.tempo > plan.paces.interval);
});

test('alle doelafstanden en dagen werken, ook eigen afstand', () => {
  for (const d of [5, 10, 15, 21.1, 42.195, 7.3]) {
    for (const days of [3, 4, 5, 6]) {
      const plan = generatePlan({ ...base, distanceKm: d, daysPerWeek: days, raceDate: '2027-05-15' });
      assert.ok(plan.workouts.length > 10);
      assert.ok(plan.workouts.every((w) => w.baseDistanceKm > 0 && w.date >= base.startDate));
      assert.ok(plan.workouts.every((w) => w.date <= '2027-05-15'));
      const long = Math.max(...plan.workouts.filter((w) => w.type === 'lang').map((w) => w.baseDistanceKm));
      assert.ok(long <= 32);
    }
  }
});

test('start midden in de week slaat voorbije dagen over', () => {
  const plan = generatePlan({ ...base, startDate: '2026-12-10' });
  assert.ok(plan.workouts.every((w) => w.date >= '2026-12-10'));
});

test('te korte of foute periode geeft een fout', () => {
  assert.throws(() => generatePlan({ ...base, raceDate: '2026-12-12' }));
  assert.throws(() => generatePlan({ ...base, raceDate: '2026-12-01' }));
});

test('fases eindigen met afbouw', () => {
  const p = phasesFor(16, 42.195);
  assert.deepEqual(p.slice(-3), ['afbouw', 'afbouw', 'afbouw']);
  assert.equal(p[0], 'basis');
  assert.equal(phasesFor(3, 5).length, 3);
});

test('riegel', () => {
  assert.ok(Math.abs(riegel(1500, 5, 10) - 3127) < 5);
});

function mk(id: number, partial: Partial<Workout>): Workout {
  return {
    id,
    goalId: 1,
    date: addDays('2026-12-07', id),
    week: 1,
    phase: 'basis',
    type: 'rustig',
    title: 'x',
    description: '',
    baseDistanceKm: 8,
    basePace: 360,
    status: 'gepland',
    actualDistanceKm: null,
    actualTimeSec: null,
    effort: null,
    note: null,
    loggedTargetPace: null,
    loggedPlannedKm: null,
    loggedAt: null,
    ...partial,
  };
}

test('sneller lopen maakt tempo sneller', () => {
  const ws = [1, 2, 3].map((i) =>
    mk(i, { status: 'gedaan', actualDistanceKm: 8, actualTimeSec: 8 * 330, effort: 3, loggedTargetPace: 360, loggedPlannedKm: 8 })
  );
  ws.push(mk(10, {}));
  assert.equal(scoreWorkout(ws[0]), 1);
  const adj = computeAdjustment(ws, '2026-12-11');
  assert.ok(adj.paceFactor < 1);
  const t = effectiveTargets(ws[3], adj, '2026-12-11');
  assert.ok(t.pace! < 360);
  assert.equal(adj.messages[0].emoji, '🚀');
});

test('te zwaar maakt plan lichter', () => {
  const ws = [1, 2, 3].map((i) =>
    mk(i, { status: 'gedaan', actualDistanceKm: 5, actualTimeSec: 5 * 400, effort: 9, loggedTargetPace: 360, loggedPlannedKm: 8 })
  );
  ws.push(mk(10, {}));
  const adj = computeAdjustment(ws, '2026-12-11');
  assert.ok(adj.paceFactor > 1);
  assert.ok(adj.volumeFactor < 1);
  assert.ok(effectiveTargets(ws[3], adj, '2026-12-11').km < 8);
});

test('gemiste trainingen verlagen volume', () => {
  const ws = [mk(1, {}), mk(2, {}), mk(20, {})];
  const adj = computeAdjustment(ws, '2026-12-14');
  assert.ok(adj.volumeFactor < 1);
});

test('backup heen en terug', () => {
  const goal: Goal = { ...base, id: 1, active: true, createdAt: '2026-12-06T20:00:00Z' };
  const b = createBackup([goal], [mk(1, { status: 'gedaan', actualDistanceKm: 8, actualTimeSec: 2800, effort: 4, note: 'top' })]);
  const parsed = parseBackup(JSON.stringify(b));
  assert.equal(parsed.workouts[0].note, 'top');
  assert.throws(() => parseBackup('{"app":"iets anders"}'), /geen backup/);
  assert.throws(() => parseBackup('niet json'), /geen geldige/);
  const broken = JSON.parse(JSON.stringify(b));
  broken.workouts[0].date = 'gisteren';
  assert.throws(() => parseBackup(JSON.stringify(broken)), /beschadigd/);
});

test('zelf gekozen loopdagen worden gevolgd', async () => {
  const { weekdayIndex } = await import('../src/lib/dates');
  const { qualityDays, validateRunDays } = await import('../src/lib/plan');
  // ma, wo, za met lange duurloop op zaterdag
  const plan = generatePlan({ ...base, daysPerWeek: 3, runDays: [0, 2, 5], longRunDay: 5, raceDate: '2027-03-20' });
  const nonRace = plan.workouts.filter((w) => w.type !== 'wedstrijd');
  assert.ok(nonRace.every((w) => [0, 2, 5].includes(weekdayIndex(w.date))));
  assert.ok(plan.workouts.filter((w) => w.type === 'lang').every((w) => weekdayIndex(w.date) === 5));
  // zware trainingen niet vlak voor of na de lange duurloop
  assert.deepEqual(qualityDays([1, 3, 4, 6], 6), [1, 3]);
  assert.deepEqual(qualityDays([0, 1, 2, 3, 4, 6], 6), [1, 3]);
  assert.deepEqual(qualityDays([4, 5, 6], 5), [4]); // geen betere keuze mogelijk
  assert.equal(validateRunDays([1, 3], 3), 'Kies minstens 3 loopdagen.');
  assert.ok(validateRunDays([0, 1, 2, 3, 4, 5, 6], 6));
  assert.ok(validateRunDays([1, 3, 5], 6));
  assert.throws(() => generatePlan({ ...base, runDays: [1, 2], longRunDay: 2 }), /minstens 3/);
});

test('backup met loopdagen', () => {
  const goal: Goal = { ...base, runDays: [0, 2, 5], longRunDay: 5, id: 1, active: true, createdAt: 'x' };
  assert.deepEqual(parseBackup(JSON.stringify(createBackup([goal], []))).goals[0].runDays, [0, 2, 5]);
  const bad = createBackup([{ ...goal, runDays: [9] }], []);
  assert.throws(() => parseBackup(JSON.stringify(bad)), /beschadigd/);
});

test('automatische backups: namen en opruimen', async () => {
  const { autoBackupName, autoBackupMoment, namesToPrune, isAutoBackupName } = await import('../src/lib/autoBackup');
  const name = autoBackupName(new Date(2026, 11, 6, 20, 35, 7));
  assert.equal(name, 'loopmaatje-auto-2026-12-06_20-35-07.json');
  assert.deepEqual(autoBackupMoment(name), { date: '2026-12-06', time: '20:35' });
  assert.equal(isAutoBackupName('loopmaatje-backup-2026-12-06.json'), false);
  const names = Array.from({ length: 13 }, (_, i) => autoBackupName(new Date(2026, 11, 1 + i, 8, 0, 0)));
  const prune = namesToPrune([...names, 'iets-anders.json'], 10);
  assert.equal(prune.length, 3);
  assert.ok(prune.includes(names[0]) && prune.includes(names[2]) && !prune.includes(names[12]));
});

test('voorbereidingswedstrijd past plan aan en zet terug', async () => {
  const { planTuneUp, validateTuneUp, applyPatch, restore, tuneUpPace } = await import('../src/lib/tuneup');
  const plan = generatePlan(base); // 10 km op zo 21-03-2027, 4 dagen (di, do, vr, zo)
  let ws: Workout[] = plan.workouts.map((p, i) => mk(i + 1, { ...p, phase: p.phase, status: 'gepland' }));
  // zaterdag 27 feb: vrijdag ervoor wordt los, zondag (lange duurloop) wordt herstel
  const input = { name: 'Veldloop', date: '2027-02-27', distanceKm: 10 };
  assert.equal(validateTuneUp(ws, input, '2026-12-07'), null);
  assert.ok(validateTuneUp(ws, { ...input, date: '2027-03-18' }, '2026-12-07')); // te dicht bij doel
  assert.ok(validateTuneUp(ws, { ...input, distanceKm: 21.1 }, '2026-12-07')); // langer dan doel
  const tp = planTuneUp(ws, input);
  const fri = ws.find((w) => w.date === '2027-02-26')!;
  const sun = ws.find((w) => w.date === '2027-02-28')!;
  const pf = tp.patches.find((p) => p.id === fri.id)!;
  const ps = tp.patches.find((p) => p.id === sun.id)!;
  assert.equal(pf.title, 'Losse benen');
  assert.ok(pf.baseDistanceKm! <= 4);
  assert.equal(ps.title, 'Herstelloop');
  // verwacht tempo op 10 km = doeltempo (zelfde afstand)
  const race = ws.find((w) => w.type === 'wedstrijd')!;
  assert.ok(Math.abs(tp.workout.basePace! - race.basePace!) < 0.01);
  assert.ok(tuneUpPace(300, 10, 5) < 300); // korter = sneller
  // toepassen en terugzetten
  const changed = applyPatch(sun, ps, 999);
  assert.equal(changed.adjustedBy, 999);
  const back = restore(changed);
  assert.equal(back.type, sun.type);
  assert.equal(back.baseDistanceKm, sun.baseDistanceKm);
  assert.equal(back.original, null);
  // zelfde dag vervalt
  const sat = ws.find((w) => w.date === '2027-03-06');
  const tp2 = planTuneUp(ws, { name: '', date: '2027-02-25', distanceKm: 5 }); // donderdag = training
  const thu = ws.find((w) => w.date === '2027-02-25')!;
  assert.ok(tp2.patches.find((p) => p.id === thu.id)!.hide);
  assert.equal(tp2.workout.title, 'Voorbereidingswedstrijd');
  void sat;
});

test('resultaat voorbereidingswedstrijd stuurt tempo bij', () => {
  const tune = mk(50, {
    type: 'voorbereiding', basePace: 330, baseDistanceKm: 10, status: 'gedaan',
    actualDistanceKm: 10, actualTimeSec: 10 * 314, effort: 9, date: '2027-02-27',
  });
  const future = mk(60, { date: '2027-03-01', basePace: 400 });
  const adj = computeAdjustment([tune, future], '2027-02-28');
  assert.ok(Math.abs(adj.paceFactor - 314 / 330) < 0.002);
  assert.equal(adj.messages[0].emoji, '🏅');
  assert.ok(effectiveTargets(future, adj, '2027-02-28').pace! < 400);
});

test('verplaatsen en schrappen', async () => {
  const r = await import('../src/lib/reschedule');
  const w = mk(1, { date: '2026-12-08' }); // dinsdag
  const other = mk(2, { date: '2026-12-10' });
  const race = mk(3, { type: 'wedstrijd', date: '2026-12-20' });
  const all = [w, other, race];
  const sugg = r.moveSuggestions(w, '2026-12-07', '2026-12-20');
  assert.ok(!sugg.includes('2026-12-08') && sugg.includes('2026-12-09') && !sugg.includes('2026-12-20'));
  assert.equal(r.validateMove(w, '2026-12-06', '2026-12-07', '2026-12-20'), 'Kies een datum vanaf vandaag.');
  assert.ok(r.validateMove(w, '2026-12-21', '2026-12-07', '2026-12-20'));
  assert.equal(r.validateMove(w, '2026-12-09', '2026-12-07', '2026-12-20'), null);
  assert.equal(r.conflictOn(all, w, '2026-12-10')?.id, 2);
  assert.equal(r.canMove(race), false);
  assert.equal(r.canSkip(race), false);
  assert.deepEqual(r.skipRangeIds(all, '2026-12-07', '2026-12-31'), [1, 2]);
});

test('herstartweek na ziekte', () => {
  const ws = [
    mk(1, { date: '2026-12-08', status: 'geschrapt', skipReason: 'ziek' }),
    mk(2, { date: '2026-12-10', status: 'geschrapt', skipReason: 'ziek' }),
    mk(3, { date: '2026-12-12' }),
    mk(4, { date: '2026-12-22' }),
  ];
  const adj = computeAdjustment(ws, '2026-12-11');
  assert.deepEqual(adj.comeback, { from: '2026-12-10', until: '2026-12-17' });
  assert.ok(adj.volumeFactor === 1); // geschrapt telt niet als gemist
  assert.equal(effectiveTargets(ws[2], adj, '2026-12-11').km, 5.5); // 8 * 0.7 afgerond
  assert.equal(effectiveTargets(ws[3], adj, '2026-12-11').km, 8);
  assert.ok(adj.messages.some((m) => m.emoji === '🤒'));
  // één geschrapte dag met andere reden: geen herstartweek
  assert.equal(computeAdjustment([mk(1, { status: 'geschrapt', skipReason: 'andere' })], '2026-12-11').comeback, null);
});

// The thin mind of phase 01: a Director that sets one goal and one project, a Planner that holds one action at a
// time, the no-repeat rule, and safe mode. Everything it decides is written to the event log before it acts on it,
// and each record points at the one that caused it:
//   director_woke -> goal_set -> plan_set -> project_set -> step_set -> action_chosen -> action_result
// Safe-mode actions hang from safe_mode_entered instead, because no model chose them.
import { writeFileSync, renameSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { allNeeds, mood, SICK_OF_IT } from './feelings.js';
import { GOAL_EVENTS, goalsFrom, describeGoals, sameGoal } from './goals.js';
import { tallies, ownPlaces, describeOwn, describeStakes, losses, wokeAt, satStill, describeHome } from './own.js';
import { tally, cleanFinish, evaluateFinish, bareName, OF_A_DESIGN } from './finish.js';
import { blows, describeBlows } from './blows.js';
import { describeInVain, inVain } from './tries.js';
import { buildings, describeBuildings, tornDown, ownAmong, lostWords } from './buildings.js';
import { missing } from './instincts.js';
import { look, lookWords, lately, mistaken, EYE } from './looking.js';
import { describeDays, describeSore } from './stock.js';
import { placesByKind, describeKinds } from './kinds.js';
import { secondThought } from './second.js';
import { describeKnown, namedPlaces, diggings, isOwn, putItself, namesToKeep } from './places.js';
import { ASK, askProblem } from './ask.js';
import { SHARE, shareLine, shareProblem, toldIn, commons, describeCommons } from './commons.js';
import { describeFood } from './food.js';
import { craftOf, teachers } from './craft.js';
import { draw, DRAWING_SCHEMA } from './drawing.js';
import { DREAM_SCHEMA, dreamMessages, checkDream, dreamFrom, dreamDue, describeDream, cameTrue } from './dream.js';
import { otherKinds, withKinds, namesIn } from './materials.js';
import { STRATEGY_SCHEMA, strategyMessages, checkStrategy, strategyFrom, describeRoad, describeIfs } from './strategist.js';
import { gathersFirst, groundWords, roomWords, liftWords, checkParts, cleanParts, nextOpen, planFrom, describePlan, describeMeanwhile, describeSurvey, describeStores } from './plan.js';
import { NoRepeat } from './norepeat.js';
import { Deaths } from './deaths.js';
import { Possessions } from './possessions.js';
import { BodyGoneError } from './body_link.js';
import { ModelsUnavailableError } from './queue.js';
import { Memory } from './memory.js';
import { Sightings } from './sightings.js';
import { birthSeed, inWords, metIn } from './impressions.js';
import { catchUp, metBefore } from './remember.js';
import { NightShift, eventLine } from './nightshift.js';
import { Talker } from './talker.js';
import { DECIDE_SCHEMA, decideMessages, command } from './talk.js';
import { promises, outcome, openRequests, describePromise, promiseProblem } from './promises.js';
import { workNear } from './why.js';
import { CHOICE_SCHEMA, PLAN_SCHEMA, PLANNER_SCHEMA, MAX_THEN, choiceMessages, planMessages, plannerMessages, parseAnswer, hour, toolWords } from './prompts.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const EAT_BELOW = 14;
const PLAN_ROUNDS = 6; // a design is described, completed, measured and settled in a few exchanges
const REFLEX_WAIT_MS = 60_000;
const RECENT_MS = 60_000; // what the body felt this lately is told to the Planner
/** Ends of an action that nobody could have foreseen: what to do then is looked at afresh. */
const UNFORESEEN = new Set(['interrupted', 'stopped', 'died', 'body_gone', 'error']);
// Already an answer to danger: asking again in the middle would only cut it short.
/** What can succeed for ever without anything coming of it. */
const HOME_LOOK_MS = 30_000; const HOME_IN_SIGHT = 16; // how often it takes in what stands round its bed, and from how near
const CHANGES_NOTHING = new Set(['look_around', 'wait', 'go_to', 'dig', 'flee', 'defend', 'look_in', 'eat', 'search']);
/** Kept for a person or a replay; a decision is not made from it. */
const THOUGHT_MS = 600_000;   // what it has thought about twice it does not think about again so soon
const LOOKS_AFTER = 25;        // blocks added since it last looked at what it builds
const LOOK_EVERY_MS = 240_000;
const NOT_TOLD = new Set(['said', 'unsaid', 'person_near', 'person_left', 'creature_seen', 'dug_out', 'others_place_seen', 'home_seen', 'strategy_set', 'heartbeat', 'block_placed', 'choice_input', 'first_impressions', 'diary_written', 'diary_line_rejected', 'chapter_written', 'self_written', 'taste_change_rejected']);
const THEIRS = /(_bed|chest|barrel|_door|furnace|smoker|crafting_table|_sign|campfire)$/; const PASSING = /^(crafting_table|furnace)$/; // PASSING: put down for a moment to work at, by itself too
const HOLD_MS = 120_000;      // told to stop, it stands still this long, unless it is told to go on
const AWAY_MS = 600_000;      // somebody who was gone this long comes back, rather than round a corner
const DAY = 24000;
const STRONG = 0.5; // a first impression this strong is a discovery
const DISCOVERY_GAP_MS = 300_000;
const RESTING = new Set(['shelter', 'wait']);
const DARK = 12600; const EVENING = 11800; const MORNING = 23900; // ticks: dark enough for hostile creatures, a minute before that, and light again
const ANSWERS_DANGER = new Set(['defend', 'flee']);

/**
 * @param {{log:import('./log.js').EventLog, queue:any, body:import('./body_link.js').BodyLink,
 *          character:{name:string, sheet:string}, skills:object[], stateFile?:string|null,
 *          timing?:{plannerGapMs?:number, directorGapMs?:number, safeTickMs?:number, retryMs?:number}}} o
 */
export class Mind {
  constructor({ log, queue, body, character, skills = [], stateFile = null, timing = {}, botName = null, kin = [], nightSkips = false }) {
    Object.assign(this, { log, queue, body, character, skills, stateFile });
    this.timing = { plannerGapMs: 200, directorGapMs: 60_000, safeTickMs: 10_000, retryMs: 5000, alertGapMs: 8000, stallMs: 300_000, strategyMs: 240_000, prepareMs: 90_000, reachMs: 900_000, ...timing };
    this.norepeat = new NoRepeat(skills);
    this.possessions = new Possessions();
    this.deaths = new Deaths(); this.sightings = new Sightings();
    // A character without a birth seed is a test's; it has no first impressions to feel.
    this.memory = /Birth seed/.test(character?.sheet ?? '') ? new Memory({ log, seed: birthSeed(character.sheet), temper: character.temper }) : null;
    this.night = this.memory && new NightShift({ memory: this.memory, queue, character });
    this.talker = new Talker({ log, memory: this.memory, queue, character, botName, kin, say: (text, to) => this.body.say(text, to),
      now: () => this.#telling(), where: () => this.state.perception?.where ?? null, online: () => this.state.perception?.online ?? null, onRequest: (r) => this.#asked(r) });
    this.names = [character?.name, botName].filter(Boolean); this.kin = kin;
    this.bound = kin.filter((k) => character?.temper?.bound_to?.[k.called] > 0).map((k) => ({ ...k, strong: Math.min(1.7, character.temper.bound_to[k.called]) }));
    const share = nightSkips === true ? 100 : Number(nightSkips) || 101;
    this.nightRule = share > 100 ? null : share === 100 ? 'When everybody who is in this world lies in bed at the same time, the night is over within seconds, for all of them; one who stays up keeps the night going for everybody. Who means to sleep and who does not can only be known by asking in the chat.' : `When ${share} in a hundred of those who are in this world lie in bed at the same time (${share === 50 ? 'two of three or four' : 'counted upwards'}), the night is over within seconds, for all of them, also for one who works on.`;
    this.near = new Map(); // who is near now -> since when this visit lasts
    this.held = null; // {by, until}: told to stop
    this.peopleMet = new Map(); // name -> the Minecraft day it was last noted
    /** What the body felt lately: {at, kind, text}. */
    this.felt = [];
    /** Danger or hurt that came while an action was running, until the Planner has been asked about it. */
    this.alert = null;
    this.lastAlertAt = 0;
    this.next = null; // what the Planner chose instead, while the old action was still running
    this.then = null; // {project, day, from, list}: what the Planner wants done after the action it chose, if that works out
    this.prepared = null; // {after, project, day, answer}: what it has thought out for after the running action, while that runs
    this.turned = 0; // counts the moments that upset what was thought out beforehand
    this.acted = null; // the choice that was carried out last
    this.seen = null; // {at, p}: the look taken after the last action, good for a moment
    /** The reflex running now, and the last one that finished. A reflex is the body's, not a choice. */
    this.reflex = null;
    this.lastReflex = null;
    this.running = false;
    this.state = {
      mode: 'starting', goal: null, goals: [], mood: null, willing: null, plan: null, project: null, step: null, action: null, last_result: null,
      needs: null, perception: null, home: null, results: [], safe_since: null, director: null, updated_at: null,
    };
    this.wakeDirector = { why: 'it has just been born into this world and holds no goal yet', cause: null };
    this.lastDirectorAt = 0;
    this.lastDay = null;
    this.lastSleptDay = null;
    this.sleptSinceProject = false;
    /** The plan's design held against the world, as last measured from close enough. */
    this.survey = null;
    this.wakeup = null;
    this.#fresh();
  }

  // ---------------------------------------------------------------- lifecycle

  start() {
    this.restore();
    this.body.on('event', (kind, details, where) => this.onBodyEvent(kind, details, where));
    this.body.on('heartbeat', (h) => this.onHeartbeat(h));
    this.running = true;
    this.loop = this.#loop().catch((e) => { this.#record('mind_error', { message: String(e?.stack ?? e).slice(0, 2000) }); });
    return this;
  }

  /** Stops the loop. A model call may still be running; the loop is not waited for longer than a few seconds. */
  async stop(waitMs = 5000) {
    this.running = false;
    this.wakeup?.();
    await Promise.race([this.loop, sleep(waitMs)]);
  }

  /** After a restart, continue the same life: take the newest goal, project and home from the log. */
  restore() {
    if (this.memory) catchUp(this.memory);
    this.possessions.restore([...this.log.recent(2000, 'container_seen'), ...this.log.recent(200, 'loss_noticed')].sort((a, b) => a.id - b.id));
    this.sightings.restore([...this.log.recent(400, 'creature_seen'), ...this.log.recent(200, 'choice_input'), ...this.log.recent(400, 'action_result').filter((e) => e.details?.skill === 'search')].sort((a, b) => a.id - b.id));
    this.deaths.restore([...this.log.recent(12, 'death'), ...this.log.recent(12, 'death_place_visited'), ...this.log.recent(12, 'death_place_empty')].sort((a, b) => a.id - b.id));
    const last = (kind) => this.log.recent(1, kind)[0] ?? null;
    this.state.goals = goalsFrom(GOAL_EVENTS.flatMap((k) => this.log.recent(1000, k)).sort((a, b) => a.id - b.id));
    const goal = this.state.goals.current; this.state.goals = this.state.goals.open;
    const willing = last('willingness_set'); if (willing) this.state.willing = willing.details;
    const project = last('project_set');
    const ended = [last('project_finished'), last('project_failed')].filter(Boolean).map((e) => e.cause_id);
    const home = last('home_set');
    const slept = last('slept');
    this.homeSeen = last('home_seen')?.details ?? null;
    if (home) this.state.home = { x: home.details.x, y: home.details.y, z: home.details.z };
    if (slept?.mc_day != null) this.lastSleptDay = slept.mc_day;
    if (goal) { this.state.goal = goal; this.state.plan = this.#planOf(goal.id); }
    this.state.strategy = last('strategy_set')?.details ?? null; this.state.dream = last('dream_set')?.details ?? null; this.dreamTrue = (last('dream_reached')?.id ?? 0) > (last('dream_set')?.id ?? 0);
    if (goal && project && !ended.includes(project.id) && (project.details.goal_id ?? goal.id) === goal.id && project.id > goal.id) {
      this.state.project = { id: project.id, project: project.details.project, finish: project.details.finish, plan_id: project.details.plan_id, part: project.details.part, state: 'open' };
      // carry on with the project it had. A life from before there were plans has none: the Director makes one beside the work.
      this.wakeDirector = this.state.plan ? null : { why: 'it holds a goal, but there is no plan yet for how to reach it', cause: goal?.id ?? null, urgent: true };
      this.#record('mind_restored', { goal_id: goal?.id ?? null, project_id: project.id }, project.id);
    } else if (goal) {
      const goesOn = nextOpen(this.state.plan) >= 0 && last('project_failed')?.cause_id !== project?.id;
      this.wakeDirector = goesOn ? null : { why: 'the mind restarted and the last project had ended', cause: goal.id };
    }
    this.#save();
  }

  /** The newest plan made for a goal, with what is done of it, put together again from the log. */
  #planOf(goalId) {
    if (goalId == null) return null;
    if (this.state.plan?.goal_id === goalId) return this.state.plan;
    const set = this.log.recent(300, 'plan_set').filter((e) => e.details.goal_id === goalId).at(-1);
    return set ? planFrom(set, ['project_finished', 'plan_part_done', 'plan_kept'].flatMap((k) => this.log.recent(500, k)).filter((e) => e.id > set.id).sort((a, b) => a.id - b.id)) : null;
  }

  // ---------------------------------------------------------------- events

  onBodyEvent(kind, details, where) {
    if (kind === 'danger' || kind === 'damaged') this.#feel(kind, details);
    if (kind === 'death') {
      this.deaths.died(details, where); this.own = null;
      this.alert = null; this.next = null; this.#drop(); this.seen = null; this.felt = [];
      this.#wake(`${this.character.name} died${details?.message ? `: ${details.message}` : ''}`, this.#lastId('death'), true);
    } else if (kind === 'slept') {
      this.sleptSinceProject = true;
      if (where?.mc_day != null) this.lastSleptDay = where.mc_day;
      if (details?.bed) this.#bedIs(details.bed, this.#lastId('slept')); // at once: a night that is broken off was slept in it all the same
    } else if (kind === 'container_seen') {
      const loss = this.possessions.container({ mc_day: where?.mc_day ?? null, ...details });
      if (loss) { this.#record('loss_noticed', loss, this.#lastId('container_seen')); this.wakeup?.(); }
    } else if (kind === 'reflex_started') {
      this.reflex = { name: details?.reflex ?? null, since: Date.now() }; this.#drop(); this.seen = null;
    } else if (kind === 'reflex_finished') {
      this.reflex = null;
      this.lastReflex = { name: details?.reflex ?? null, said: String(details?.said ?? '').trim().slice(-300), at: Date.now() };
      this.wakeup?.();
    } else if (kind === 'heard') { this.norepeat.chestsChanged(); this.#heard(details); // a word may be about what lies there now
     
    } else if (kind === 'person_near') { this.#came(details.name);
    } else if (kind === 'person_left') { this.near.delete(details.name);
    } else if (kind === 'danger' || kind === 'damaged' || kind === 'received' || kind === 'thrown_near') {
      if (kind === 'danger') this.#remark(`A ${details.creature} has just come into sight, ${details.distance} blocks from you.`, this.#lastId('danger'));
      this.wakeup?.(); // the Planner may want to react sooner than its next turn
    }
  }

  onHeartbeat(h) {
    const day = h?.where?.mc_day;
    if (day == null) return;
    if (this.lastDay != null && day > this.lastDay) this.#write(day);
    if (this.lastDay != null && day > this.lastDay) this.#wake(`a new Minecraft day began (day ${day})`, null, false);
    this.lastDay = day;
    const t = h.where.mc_time; // What it works on may need daylight, and only the Director can turn to something else: asked once a night, shortly
    // before dark, so that the work for the night is there when the night is.
    if (t != null && t < MORNING && this.nightTold !== day && t >= EVENING) {
      this.nightTold = day;
      if (this.nightRule && t < DARK + 2400) for (const k of this.#kinHere()) this.#writeTo(k, this.#hasBed() ? `Evening comes, and beds can be slept in soon. ${this.nightRule} You may say a line about the night to ${k.called} in the chat, such as what you would like or a question, or leave reply empty.`
        : `Evening comes. You may say a line to ${k.called} in the chat about whatever is on your mind, or leave reply empty.`);
      if (t < MORNING - 2400) this.#wake(`${t >= DARK ? 'night has fallen' : 'evening has come'}: it is light again in ${Math.round((MORNING - t) / 1200)} minutes`, null, false);
    }
    if (this.wakeDirector && this.running && this.#resting() && !this.reflex && !this.state.safe_since && this.queue.state !== 'unavailable') this.#startDirector();
    this.#dreaming(day); this.#lookAhead();
    if (this.night && this.running && this.queue.state !== 'unavailable') this.night.tick(h.where);
    if (this.night && this.running && this.queue.state === 'available' && !this.lessonsRead) { this.lessonsRead = true; this.night.learnLessons().catch(() => {}); } // those of earlier days
  }

  // ---------------------------------------------------------------- the loop

  async #loop() {
    while (this.running) {
      try {
        if (!this.body.attached) { this.#mode('waiting_for_body'); await this.#waitFor('attached', 30_000); continue; }
        if (!this.skills?.length) { this.skills = await this.body.skills(); if (this.skills?.length) this.skills = [...this.skills, ASK, SHARE]; this.norepeat.setSkills(this.skills); continue; }
        if (this.held) { if (Date.now() < this.held.until) { this.#mode('told_to_stop'); await this.#pause(Math.min(5000, this.held.until - Date.now())); continue; } this.held = null; }
        if (this.queue.state === 'unavailable') { await this.#safeTick(); continue; }
        if (this.state.safe_since) this.#leaveSafeMode();
        this.#startDirector();
        if (this.state.project?.state !== 'open' && !this.wakeDirector && !this.directing && nextOpen(this.state.plan) >= 0) { await this.#nextPart(this.state.plan.id); continue; }
        if (this.state.project?.state !== 'open') { this.#mode(this.directing ? 'waiting_for_director' : 'idle'); await this.#pause(this.timing.retryMs); continue; }
        await this.#planAndAct();
        await this.#pause(this.timing.plannerGapMs);
      } catch (e) {
        if (e instanceof ModelsUnavailableError) continue; // safe mode on the next turn
        if (e instanceof BodyGoneError) continue;
        this.#record('mind_error', { message: String(e?.stack ?? e).slice(0, 2000) });
        await this.#pause(this.timing.retryMs);
      }
    }
  }

  // ---------------------------------------------------------------- Director

  /**
   * Starts the Director when something woke it. It thinks beside the Planner, as the plan's layers do: a large model
   * may take minutes, and the body keeps working on the open project meanwhile. Only with no open project does it wait.
   */
  #startDirector() {
    const trigger = this.wakeDirector;
    if (!trigger || this.directing || !(trigger.urgent || Date.now() - this.lastDirectorAt >= this.timing.directorGapMs || this.state.project?.state !== 'open')) return;
    const now = () => `${this.state.project?.id} ${this.state.plan?.meanwhile?.what ?? ''}`; const before = now();
    this.directing = this.#direct().catch((e) => {
      this.wakeDirector ??= trigger; // ask again later
      if (!(e instanceof ModelsUnavailableError) && !(e instanceof BodyGoneError)) this.#record('mind_error', { where: 'director', message: String(e?.stack ?? e).slice(0, 2000) });
    }).finally(() => {
      this.directing = null; this.state.director_thinking = false; this.#save(); this.wakeup?.();
      // it sits still, and there is something else to do now: the Planner says whether to go on sitting
      if (this.#resting() && this.state.project?.state === 'open' && now() !== before) { this.alert = { kind: 'project', at: Date.now() }; this.alerted?.(); }
    });
  }

  /** The work it chose for the night is done and the night is not: the Director is asked for more, once for each piece of work. */
  #nightWorkDone(p) {
    const t = p.where?.mc_time; const m = this.state.plan?.meanwhile;
    if (!m || t == null || t < EVENING || t > MORNING - 1800 || this.nightWorkTold === m || this.wakeDirector || this.directing) return;
    const now = evaluateFinish(m.finish, p, this.#known(null));
    if (!now.done) return;
    this.nightWorkTold = m;
    this.#wake(`the work chosen for when the project has to wait is done (${now.evidence}), and it is light again only in ${Math.round((MORNING - t) / 1200)} minutes`, this.state.last_result?.id ?? null, false);
  }

  /** Whether it only sits still now. That can last a whole night, so the Director is not kept waiting for the end of it. */
  #resting() { return !!this.state.action && RESTING.has(this.state.action.skill); }

  /** What whoever decides or plans is told: who it is, how things stand, what it remembers and what has happened. */
  async #toldTo(why, p) {
    return {
      name: this.character.name, sheet: this.character.sheet, trigger: why, ...await this.#inside(p, why),
      goal: this.state.goal, goals: describeGoals(this.state.goals.slice(-12), this.state.goal, (id) => this.#planOf(id)),
      ...this.#planInWords(p, true), road: this.#road(p), dream: describeDream(this.state.dream, p, this.#known(null)), in_reach: this.state.strategy?.in_reach ?? null, needs: this.state.needs, mood: this.state.mood, perception: p, home: this.state.home,
      deaths: this.deaths.describe(p.where), ...this.#standing(p, true), promised: this.#promised(p.where, false), asked: this.#requestsInWords(),
      recent: this.log.recent(120).filter((e) => !NOT_TOLD.has(e.kind)).slice(-30).map(({ mc_day, mc_time, kind, details }) => ({ mc_day, mc_time, kind, details })),
    };
  }

  async #direct() {
    const trigger = this.wakeDirector;
    this.wakeDirector = null;
    this.lastDirectorAt = Date.now();
    this.state.director_thinking = true;
    this.#save();
    const p = await this.#perceive();
    const wokeId = this.#record('director_woke', { trigger: trigger.why }, trigger.cause);
    const input = await this.#toldTo(trigger.why, p);
    this.#record('choice_input', input, wokeId);
    const again = () => { this.wakeDirector ??= { why: `${trigger.why} (asked again after an unusable answer)`, cause: wokeId, urgent: trigger.urgent }; };
    const choice = await this.#want(input, wokeId);
    if (!choice) { await sleep(this.timing.retryMs); again(); return; }
    // The goal and its reason are in the log before anything is planned for it. The body goes on with what it was
    // doing until the plan is there.
    if (!choice.keep_goal && choice.goal_id == null) { // the same want in other words is not a second goal
      const twin = sameGoal(choice.goal, this.state.goals);
      if (twin && twin.id === this.state.goal?.id) choice.keep_goal = true; else if (twin) choice.goal_id = twin.id;
    }
    const base = this.#target(choice);
    const { goal, parent } = this.#settleGoals(choice, wokeId);
    for (const r of choice.requests ?? []) this.#answered(r.request_id, r, wokeId, goal.id);
    this.#save();
    await this.#makePlan({ input, goal, base, parent, wokeId, why: trigger.why, again });
  }

  /** The Strategist's plan for a goal: a new one, or the old one kept. `parent` is the event it follows from. */
  async #makePlan({ input, goal, base, parent, wokeId, why, again }) {
    const p = input.perception;
    const words = goal.id === this.state.goal?.id ? {} : { plan: describePlan(base, -1, p, this.#known(null)), design: base?.design ? `${base.wish ? `How it wished it to be: ${base.wish}\n` : ''}${JSON.stringify(base.design)}\n${describeSurvey(null)}` : null };
    const messages = planMessages({ ...input, ...this.#craft(), goal, ...words }); const first = messages.length; let before = null; let undrawn = null; let drawn = null;
    let answer = null; let measured = base?.design ? JSON.stringify(base.design) : null; let settled = null; let metOnce = false; let liftOnce = false; let groundOnce = false; let roomOnce = false; let firstOnce = false; let meanwhileMet = false;
    for (let attempt = 1; attempt <= PLAN_ROUNDS && !answer; attempt++) {
      const res = await this.queue.call('strategist', {
        messages: [...messages], response_format: { type: 'json_schema', json_schema: { name: 'plan', strict: true, schema: PLAN_SCHEMA } },
        max_tokens: this.#maxTokens('strategist', 16000), temperature: 0.7, ...this.#effort('strategist'),
      }, { event_id: wokeId });
      let problem = null; let told = null;
      try {
        const a = parseAnswer(res.text);
        // once it has drawn a new design here, that is the one it keeps: one was sent back over a torch, kept, and the old one was built
        const from = drawn ? { ...base, ...drawn } : base;
        const swaps = Object.fromEntries((from?.design && !(a.design && !a.keep_design && !a.keep_plan) ? a.other_blocks ?? [] : []).map((s) => [bareName(s.drawn), bareName(s.instead)]).filter(([x, y]) => x !== y && namesIn(from.design).has(x)));
        const swapped = Object.keys(swaps).length > 0;
        // the plan goes on, with another block in its design: what is left of its parts, and nothing drawn anew
        if (swapped && a.keep_plan) Object.assign(a, { keep_plan: false, plan: from.parts.filter((x) => !x.done).map((x) => ({ what: x.what, finish: x.finish })) });
        if (swapped) Object.assign(a, { keep_design: true, design: null });
        if (a.design && !a.keep_plan && !a.keep_design) a.drawing = await this.#drawing(a.design, { input, goal, base, drawn, wokeId });
        const site = swapped ? withKinds(from.design, swaps) : this.#site(a, from); const wish = (a.keep_design ? from?.wish : a.design?.wish?.trim()) || null;
        if (site && !a.keep_design) drawn = { design: site, wish };
        if (swapped) measured = JSON.stringify(site);
        if (a.design && !a.keep_plan && !a.keep_design && !site) { if (undrawn && !undrawn.drawing) break; undrawn = a; } // twice at the table for nothing: the work before it can begin
        problem = undrawn === a ? 'nothing that can be built came of the drawing. Wish for it in other words, or make a plan without it for now (design null)' : this.#checkPlan(a, site, a.keep_plan ? base : from) ?? this.#unwished(a, base, drawn);
        if (!problem && !a.keep_plan) {
          let survey = null;
          const wrong = await this.body.unknownNames({ items: a.plan.map((x) => cleanFinish(x.finish).item).filter(Boolean), blocks: a.plan.map((x) => cleanFinish(x.finish).block).filter(Boolean) });
          if (wrong.length) problem = wrong.map((w) => `there is nothing called "${w.name}" in the game${w.close.length ? `; there is ${w.close.join(', ')}` : ''}`).join('. ');
          if (site && !problem) {
            survey = await this.body.survey(site);
            if (survey.questions?.length) undrawn = a;
            if (survey.questions?.length) problem = `the design leaves open: ${survey.questions.join(' ')}${survey.format ? `\nThis is how a design is written:\n${survey.format}` : ''}`;
            else if (!survey.loaded && (swapped || JSON.stringify(site) === JSON.stringify(base?.design))) survey = base === this.state.plan ? this.survey : null; // its own building, out of sight: as it was last seen
            else if (!survey.loaded) problem = 'that place is too far away to measure the design from here; choose a place it can see, or make a plan that first goes there';
          }
          // asked once: whoever wants to live up in the air says so again
          if (!problem && !liftOnce && liftWords(survey)) { liftOnce = true; problem = `${liftWords(survey)} Choose the height again, or keep it if that is how it is meant`; }
          if (!problem && !groundOnce && site && !a.keep_design && groundWords(survey)) { groundOnce = true; problem = `${groundWords(survey, (t) => putItself(this.log, t))} Choose the place again (the drawing is kept with the same wish, only x, y and z change), or keep it, if that is how it is meant, with what stands there moved first in the plan`; }
          if (!problem && !roomOnce && site && !a.keep_design && roomWords(survey)) { roomOnce = true; problem = roomWords(survey, this.character.name); }
          if (!problem && !firstOnce && site && gathersFirst(a.plan, survey, this.character.name)) { firstOnce = true; problem = gathersFirst(a.plan, survey, this.character.name); }
          if (!problem && site && survey?.unfurnished && JSON.stringify(site) !== JSON.stringify(base?.design)) problem = 'the design leaves open: What stands in it (contents: a list of {block, at: [across, back]}), or nothing ([])?';
          const now = this.#known(survey); const here = problem ? null : await this.#perceive();
          const met = problem ? [] : a.plan.map((x) => evaluateFinish(cleanFinish(x.finish), here, now).done);
          // a test that holds before the work begins shows nothing; asked twice, its answer stands, so it is never left without a plan
          const empty = a.plan.map((x, i) => (met[i] && (met.every(Boolean) || x.finish.kind === 'block_near' || (i === 0 && x.finish.kind === 'at_place')) ? i + 1 : 0)).filter(Boolean);
          if (!problem && !metOnce && empty.length) {
            metOnce = true;
            problem = `the finish test of part ${empty.join(', ')} is already met now, before the work has begun, so it cannot show when that part is finished`;
          }
          if (!problem) {
            settled = { ...a, site, survey, wish };
            if (site && measured !== JSON.stringify(site)) {
              measured = JSON.stringify(site);
              told = `The design was measured on that spot. ${describeSurvey(survey, now.owned, this.#ownThings(), tornDown(this.log, buildings(this.log), survey?.gone), (t) => putItself(this.log, t))}\nSo the plan has to cover getting all of that, with what each thing is made from. If this is what ${this.character.name} wants, answer again with the plan for it and keep_design true (design null), which now means this design and its wish, as just drawn; otherwise change the design, the place or the plan.`;
            }
          }
        }
        if (!problem && a.keep_plan && base?.design && !firstOnce && gathersFirst(base.parts, base === this.state.plan ? this.survey : null, this.character.name)) { firstOnce = true; problem = `${gathersFirst(base.parts, this.survey, this.character.name)}. Lay the plan anew so (keep_plan false, keep_design true), or keep it, if this is how it is meant`; }
        if (!problem && a.meanwhile?.finish) {
          const f = cleanFinish(a.meanwhile.finish); const bad = checkParts([a.meanwhile], false); const wrong = await this.body.unknownNames({ items: [f.item].filter(Boolean), blocks: [f.block].filter(Boolean) });
          if (bad) problem = `in meanwhile, which has no design of its own: ${bad.replace(/^part 1:? ?/, '')}`;
          else if (wrong.length) problem = `in meanwhile: ${wrong.map((w) => `there is nothing called "${w.name}" in the game${w.close.length ? `; there is ${w.close.join(', ')}` : ''}`).join('. ')}`;
          else if (!meanwhileMet && evaluateFinish(f, await this.#perceive(), this.#known(null)).done) { meanwhileMet = true; problem = 'the finish test of meanwhile is already met now, so there would be nothing to do'; }
        }
        if (!problem && !told) answer = a.keep_plan ? a : settled;
      } catch (e) {
        // a fault in the body is not a fault in the answer: saying so would make it drop a sound plan
        if (!(e instanceof SyntaxError) && !(e instanceof TypeError)) throw e;
        problem = `it was not usable (${e.message})`;
      }
      if (problem) this.#record('model_answer_invalid', { role: 'strategist', problem: problem.slice(0, 1500) }, wokeId);
      // the same fault twice: it copies its own bad answer from the talk so far, and has to begin afresh (Vegard's first plan, six times over)
      if (problem && problem === before) { messages.length = first; before = null; continue; }
      before = problem;
      if (!answer) messages.push({ role: 'assistant', content: String(res.text ?? '') }, { role: 'user', content: told ?? `Your last answer was not usable: ${problem}. Answer again.` });
    }
    // only the drawing did not come right: the work before it can begin, and the drawing is asked for again when that is done
    if (!settled && undrawn) { const plan = undrawn.plan.filter((x) => !OF_A_DESIGN.includes(x.finish?.kind)); if (plan.length && !this.#checkPlan({ ...undrawn, plan, design: null }, null, base)) settled = { ...undrawn, plan, site: null, survey: null }; }
    answer ??= settled; // it was sound; only the second look at what it takes did not lead anywhere
    if (this.state.goal?.id !== goal.id) { this.state.goal = goal; this.state.plan = base; this.state.project = null; this.survey = null; }
    if (!answer) { await sleep(this.timing.retryMs); again(); return; }

    // Record first, act second: the plan is in the log before the Planner sees it.
    const goalId = goal.id;
    this.state.director = { at: new Date().toISOString(), trigger: why };
    const meanwhile = answer.meanwhile?.what && answer.meanwhile.finish ? cleanParts([answer.meanwhile])[0] : null; // its own choice of work for when the part in hand has to wait
    for (const n of namesToKeep(this.log, answer.places, { own: ownPlaces(this.log), home: this.state.home })) { this.#record('place_named', n, parent); this.own = null; }
    if (answer.keep_plan) {
      const plan = base;
      const redo = [...new Set(answer.do_again.map((n) => n - 1))].filter((i) => plan.parts[i]?.done);
      const id = this.#record('plan_kept', { plan_id: plan.id, goal_id: goalId, do_again: redo, meanwhile }, parent);
      plan.meanwhile = meanwhile ?? plan.meanwhile ?? null;
      for (const i of redo) plan.parts[i].done = null;
      this.#fresh();
      const at = nextOpen(plan);
      if (this.state.project?.state !== 'open' || this.state.project.plan_id !== plan.id || redo.some((i) => i <= this.state.project.part) || at > this.state.project.part) await this.#nextPart(id);
    } else {
      const parts = cleanParts(answer.plan);
      const id = this.#record('plan_set', { goal_id: goalId, parts, design: answer.site ?? null, wish: answer.wish ?? null, meanwhile }, parent);
      this.state.plan = { id, goal_id: goalId, design: answer.site ?? null, wish: answer.wish ?? null, meanwhile, parts: parts.map((x) => ({ ...x, done: null })) };
      this.survey = answer.survey ?? null;
      await this.#nextPart(id);
    }
    this.#save();
  }

  // ---------------------------------------------------------------- Strategist

  /** The long road in words, or null. For whoever acts: only how it stands and the stage it is at. */
  #road(p, short = false) {
    const st = this.state.strategy; if (!st?.road?.length) return null; const known = this.#known(null);
    if (!short) return describeRoad(st, p, known);
    const at = st.road.find((s) => !s.done); return at ? `The stage it is at: ${at.what}\nIt opens: ${at.opens}` : null;
  }

  /**
   * Looks far ahead while the body works: every few minutes, and at once when what it is after has changed. It never
   * holds anything up. Only one plan is made at a time, so it waits while the Director is thinking.
   */
  /** Now and then, after something large, it asks itself what its life is about. Nobody waits for the answer. */
  #dreaming(day) {
    if (this.dreams || !this.running || this.directing || this.wakeDirector?.urgent || this.reflex || this.state.safe_since || this.queue.state === 'unavailable' || !this.body.attached || Date.now() - (this.dreamedAt ?? 0) < 60_000) return;
    this.dreamedAt = Date.now(); const due = dreamDue(this.log, this.state.dream, day); if (!due) return;
    this.dreams = this.#dream(due).catch((e) => {
      if (!(e instanceof ModelsUnavailableError) && !(e instanceof BodyGoneError)) this.#record('mind_error', { where: 'dream', message: String(e?.stack ?? e).slice(0, 2000) });
    }).finally(() => { this.dreams = null; this.#save(); });
  }

  async #dream({ why, cause }) {
    const p = await this.#perceive(); const before = this.state.dream ?? null; const known = this.#known(null);
    const messages = dreamMessages({ ...await this.#toldTo(why, p), dream: before, facts: tallies(this.log) });
    for (let i = 0; i < 3; i++) {
      const res = await this.queue.call('director', { messages: [...messages], response_format: { type: 'json_schema', json_schema: { name: 'dream', strict: true, schema: DREAM_SCHEMA } },
        max_tokens: this.#maxTokens('director', 16000), temperature: 0.9, ...this.#effort('director') }, { event_id: cause });
      let problem = null; let a = null;
      try {
        a = parseAnswer(res.text); problem = checkDream(a, before, p, known);
        if (!problem && !a.keep_dream) {
          const wrong = await this.body.unknownNames({ items: a.shows.map((s) => s.finish.item).filter(Boolean), blocks: a.shows.map((s) => s.finish.block).filter(Boolean) });
          if (wrong.length) problem = wrong.map((w) => `there is nothing called "${w.name}" in the game${w.close.length ? `; there is ${w.close.join(', ')}` : ''}`).join('. ');
        }
      } catch (e) { if (e instanceof BodyGoneError) throw e; problem = `it was not usable (${e.message})`; }
      if (problem) { this.#record('model_answer_invalid', { role: 'director', problem: String(problem).slice(0, 1500) }, cause); messages.push({ role: 'assistant', content: String(res.text ?? '') }, { role: 'user', content: `Your last answer was not usable: ${problem}. Answer again.` }); continue; }
      if (a.keep_dream) { this.#record('dream_kept', { dream: before.dream, considered: a.considered ?? [], after: why }, cause); return; }
      const d = dreamFrom(a, p.where?.mc_day ?? null); const id = this.#record('dream_set', before ? { ...d, before: before.dream } : d, cause);
      this.state.dream = d; this.dreamTrue = false; this.lookedFor = null; // the road is looked at anew
      this.#wake(`${this.character.name} knows now what it wants its life to be about`, id, false); return;
    }
  }

  /** What only shows with time: how it spent the night, and a dream that has come true. */
  #passing(p) {
    const c = this.state.needs?.comfort; const night = p.is_day === false;
    if (night && c && (p.where?.mc_time ?? 0) > 15_000) this.nightWas = { comfort: c.level, why: c.why };
    else if (p.is_day && this.nightWas) { this.#record('night_spent', this.nightWas); this.nightWas = null; }
    if (this.state.dream && !this.dreamTrue && cameTrue(this.state.dream, p, this.#known(null))) { this.dreamTrue = true; this.#record('dream_reached', { dream: this.state.dream.dream }); }
  }

  #lookAhead() {
    const s = this.state; const every = this.timing.strategyMs;
    if (!every || !this.running || this.ahead || this.directing || this.wakeDirector || s.safe_since || this.queue.state === 'unavailable' || !s.goal || !s.plan || !this.body.attached) return;
    if (this.reflex || (this.lookedFor === s.goal.id && Date.now() - (this.lookedAt ?? 0) < every)) return;
    this.lookedAt = Date.now(); this.lookedFor = s.goal.id;
    this.ahead = this.#strategize().catch((e) => {
      if (!(e instanceof ModelsUnavailableError) && !(e instanceof BodyGoneError)) this.#record('mind_error', { where: 'strategist', message: String(e?.stack ?? e).slice(0, 2000) });
    }).finally(() => { this.ahead = null; this.#save(); });
  }

  async #strategize() {
    const p = await this.#perceive(); const plan = this.state.plan; const goal = this.state.goal; const before = this.state.strategy ?? null;
    const input = await this.#toldTo('it looks ahead while it works', p);
    const messages = strategyMessages({ ...input, facts: tallies(this.log) }); let a = null;
    for (let i = 0; i < 3 && !a; i++) {
      const res = await this.queue.call('strategist', { messages: [...messages], response_format: { type: 'json_schema', json_schema: { name: 'strategy', strict: true, schema: STRATEGY_SCHEMA } },
        max_tokens: this.#maxTokens('strategist', 16000), temperature: 0.7, ...this.#effort('strategist') }, { event_id: goal.id });
      let problem;
      try {
        const x = parseAnswer(res.text); if (x.keep_road && !before?.road?.length && x.road?.length) x.keep_road = false; // there was none to keep: it means the one it gives
        problem = checkStrategy(x, before);
        if (!problem && !x.keep_road) {
          const f = x.road.map((r) => cleanFinish(r.finish)); const wrong = await this.body.unknownNames({ items: f.map((r) => r.item).filter(Boolean), blocks: f.map((r) => r.block).filter(Boolean) });
          if (wrong.length) problem = wrong.map((w) => `there is nothing called "${w.name}" in the game${w.close.length ? `; there is ${w.close.join(', ')}` : ''}`).join('. ');
        }
        if (!problem) a = x;
      } catch (e) { if (e instanceof BodyGoneError) throw e; problem = `it was not usable (${e.message})`; }
      if (!a) { this.#record('model_answer_invalid', { role: 'strategist', problem: String(problem).slice(0, 1500) }, goal.id); messages.push({ role: 'assistant', content: String(res.text ?? '') }, { role: 'user', content: `Your last answer was not usable: ${problem}. Answer again.` }); }
    }
    if (!a) return;
    this.state.strategy = strategyFrom(a, before, p, this.#known(null));
    const id = this.#record('strategy_set', this.state.strategy, goal.id); this.#save();
    // a plan that does not fit is made anew, by the same part, while the body goes on; not when somebody has changed it meanwhile
    const problem = this.state.strategy.plan_problem;
    if (!problem || this.state.plan !== plan || this.state.goal?.id !== goal.id || this.directing || this.wakeDirector) return;
    const why = `looking ahead while working, it saw that the plan does not hold: ${problem}`;
    this.directing = (async () => { const now = await this.#perceive(); await this.#makePlan({ input: await this.#toldTo(why, now), goal, base: plan, parent: id, wokeId: id, why, again: () => {} }); })();
    try { await this.directing; } finally { this.directing = null; this.wakeup?.(); }
  }

  /** Asks what it wants. Returns a usable answer, or null. */
  async #want(input, wokeId) {
    const messages = choiceMessages(input);
    for (let i = 0; i < 3; i++) {
      const res = await this.queue.call('director', {
        messages: [...messages], response_format: { type: 'json_schema', json_schema: { name: 'choice', strict: true, schema: CHOICE_SCHEMA } },
        max_tokens: this.#maxTokens('director', 16000), temperature: 0.9, ...this.#effort('director'),
      }, { event_id: wokeId });
      let problem;
      try { const a = parseAnswer(res.text); problem = this.#checkChoice(a) ?? (i === 0 ? this.#unanswered(a) : null); if (!problem) return a; } catch (e) { problem = `it was not usable (${e.message})`; }
      this.#record('model_answer_invalid', { role: 'director', problem }, wokeId);
      messages.push({ role: 'assistant', content: String(res.text ?? '') }, { role: 'user', content: `Your last answer was not usable: ${problem}. Answer again.` });
    }
    return null;
  }

  /** The plan an answer speaks of: that of the goal it goes on with or turns to. A new goal has none. */
  #target(a) { return a.keep_goal ? this.state.plan : this.#other(a.goal_id) ? this.#planOf(a.goal_id) : null; }
  /** An open goal other than the one being worked on. */
  #other(id) { return id == null ? null : this.state.goals.find((g) => g.id === id && g.id !== this.state.goal?.id) ?? null; }

  /** Writes down what the Director has decided about its goals. Returns the goal to work on and the event its plan hangs from. */
  #settleGoals(a, wokeId) {
    const close = (goal, now, why) => {
      this.#record(now === 'finished' ? 'goal_finished' : 'goal_dropped', { goal_id: goal.id, goal: goal.goal, why: String(why ?? '').trim() }, wokeId);
      this.state.goals = this.state.goals.filter((g) => g.id !== goal.id);
      if (now === 'finished') this.#remark(`You have just reached what you were after: ${goal.goal}`, wokeId);
    };
    const open = (g, more = {}) => {
      const d = { goal: g.goal.trim(), reason: g.reason.trim(), ...(g.serves?.trim() ? { serves: g.serves.trim() } : {}), gives_up: String(g.gives_up ?? '').trim(), lasts: g.lasts ?? 'days', ...more };
      const goal = { id: this.#record('goal_set', d, wokeId), ...d, since_day: this.state.perception?.where?.mc_day ?? null };
      this.state.goals.push(goal);
      return goal;
    };
    const today = this.state.perception?.where?.mc_day ?? null;
    let parent; let goal = this.state.goal; const working = this.state.goal; const considered = a.considered ?? [];
    if (a.keep_goal && goal) parent = this.#record('goal_kept', { goal_id: goal.id, reason: a.reason.trim(), serves: a.serves?.trim() || null, considered }, wokeId);
    else {
      const old = this.state.goal; const back = this.#other(a.goal_id);
      if (old) old.left_day = today;
      if (old && (a.old_goal === 'finished' || a.old_goal === 'dropped')) close(old, a.old_goal, a.old_goal_why);
      const before = old ? { before: { goal_id: old.id, now: a.old_goal ?? 'later', why: a.old_goal_why ?? null } } : {};
      if (back) { parent = this.#record('goal_resumed', { goal_id: back.id, goal: back.goal, reason: a.reason.trim(), serves: a.serves?.trim() || null, considered, ...before }, wokeId); goal = back; }
      else { goal = open(a, { considered, ...before }); parent = goal.id; }
    }
    for (const o of a.other_goals ?? []) { const g = this.#other(o.goal_id); if (g && g !== goal && g !== working) close(g, o.now, o.why); }
    for (const w of a.wants ?? []) if (w?.goal?.trim() && w.reason?.trim() && !sameGoal(w.goal, this.state.goals)) open(w, { not_yet: true });
    if (Number.isFinite(a.willing)) {
      const willing = Math.min(1, Math.max(0, a.willing));
      if (this.state.willing?.willing !== willing) this.#record('willingness_set', { willing, why: String(a.willing_why ?? '').trim() }, wokeId);
      this.state.willing = { willing, why: String(a.willing_why ?? '').trim() };
    }
    return { goal, parent };
  }

  /** What it brings to a choice from within: who it is, its tastes, the memories that fit, its last day. */
  async #inside(p, trigger) {
    if (!this.memory) return {};
    const { db } = this.memory; const text = [trigger, this.state.goal?.goal].filter(Boolean).join(' ');
    const embedding = (await this.night.embed([text]))?.[0] ?? null;
    const self = db.prepare('SELECT text FROM self_pages ORDER BY id DESC LIMIT 1').get()?.text;
    const diary = db.prepare('SELECT mc_day, lines FROM diary ORDER BY id DESC LIMIT 1').get();
    return {
      self: self ? self.split('\n\n# What I like')[0].replace(/^# .*\n/, '').replace(/ \[#[^\]]*\]/g, '') : null, // its tastes and goals are told on their own, as they are now
      tastes: this.memory.tasteWords(metIn(p)),
      lessons: this.memory.lessons({ text, embedding, now: momentWords(p), day: p.where?.mc_day ?? null, n: 7 }),
      memories: this.memory.recall({ text, embedding, where: p.where, n: 8 }).map((e) => ({ mc_day: e.mc_day, text: e.text })),
      diary: diary ? `Day ${diary.mc_day}: ${JSON.parse(diary.lines).map((l) => l.text).join(' ')}` : null,
    };
  }

  /** Where it has put things that stay, and what a death would cost: facts from the log, read again at most once a minute. */
  #standing(p, fresh = false) {
    if (fresh || !this.own || Date.now() - this.own.at > 60_000) this.own = { at: Date.now(), places: ownPlaces(this.log), lost: losses(this.log), woke: wokeAt(this.log), sat: [describeDays(this.log, p.where?.mc_day), satStill(this.log), describeInVain(inVain(this.log, p.where))].filter(Boolean).join('\n'), kinds: placesByKind(this.log, { bed: this.state.home, bedGone: !!this.#homeState()?.gone }), known: [...describeCommons(this.log, p.where, (n) => this.talker.called(n), diggings(this.log)), ...describeKnown(this.log, p.where, (n) => this.talker.called(n), this.kin)], built: [describeBuildings(buildings(this.log)), lately(this.log), describeSore(this.log)].filter(Boolean).join('\n') };
    const { places, lost, woke, sat, built, known } = this.own;
    return { night_rule: p.is_day === false || (p.where?.mc_time ?? 0) >= 11000 ? this.nightRule : null, sat, buildings: built, home_state: describeHome(this.#homeState()), sightings: this.sightings.describe(p.where), own_places: this.state.places = [describeFood(this.log, p, [...this.possessions.chests.values()]), describeKinds(this.own.kinds, p.where), describeOwn(places, p.where, new Set(this.possessions.chests.keys())), ...known].filter(Boolean).join('\n'), stakes: describeStakes({ p, lost, woke, bed: this.state.home, places, chests: [...this.possessions.chests.values()],
      unopened: this.#ownThings().filter((t) => /chest$|barrel$/.test(t.block) && !this.possessions.chests.has(`${t.x},${t.y},${t.z}`)) }) };
  }

  /** What stands round its bed as it last saw it, if that is still the bed it sleeps in. A bed is two blocks long, and it may have been told of either. */
  #homeState() { const h = this.homeSeen; const b = this.state.home; return h && b && Math.abs(h.x - b.x) + Math.abs(h.y - b.y) + Math.abs(h.z - b.z) <= 1 ? h : null; }

  /** Its bed and what it last saw standing round it. */
  #ownThings() {
    const h = this.#homeState(); const b = this.state.home; if (!b || h?.gone) return [];
    return [{ block: 'its bed', x: b.x, y: b.y, z: b.z }, ...(h?.inside ?? []), ...(h?.outside ?? [])];
  }

  /** Takes in what stands round its bed when it is there, and writes it down when that has changed. */
  async #seeHome(p) {
    const b = this.state.home; const w = p.where;
    if (!b || w?.x == null || Math.hypot(w.x - b.x, w.y - b.y, w.z - b.z) > HOME_IN_SIGHT || Date.now() - (this.homeLookedAt ?? 0) < HOME_LOOK_MS) return;
    this.homeLookedAt = Date.now();
    let r = null; try { r = await this.body.room(b); } catch (e) { if (e instanceof BodyGoneError) throw e; }
    if (!r?.loaded) return;
    const same = (h) => JSON.stringify([h.gone, h.over, h.closed, h.roof, h.open_sides, h.floor, h.door, h.walls, h.inside, h.outside]);
    const before = this.#homeState();
    if (before && same(before) === same(r)) return;
    this.homeSeen = { ...r, ...b, mc_day: w.mc_day };
    this.#record('home_seen', this.homeSeen, this.state.last_result?.id ?? null);
  }

  /** Furniture in sight that is not its own belongs to somebody: where, what, and who was there. Each thing is noted once a day. */
  async #seeOthers(p) {
    const day = p.where?.mc_day; const people = (p.entities ?? []).filter((e) => e.kind === 'player'); this.judged ??= new Map();
    for (const [block, b] of Object.entries(p.blocks ?? {})) {
      const n = b.nearest; if (!THEIRS.test(block) || n?.x == null) continue;
      const by = people.filter((e) => Math.hypot(e.x - n.x, e.y - n.y, e.z - n.z) <= 12).map((e) => e.name); if (PASSING.test(block) && !by.length) continue;
      const k = `${n.x},${n.y},${n.z}|${by.join()}`; if (this.judged.get(k) === day) continue; this.judged.set(k, day);
      if (isOwn(this.log, n)) continue;
      let room = null; if (/_bed$/.test(block) && n.distance <= HOME_IN_SIGHT) { try { const r = await this.body.room({ x: n.x, y: n.y, z: n.z }); if (r?.loaded && !r.gone) room = { closed: !!r.closed, floor: r.floor ?? null }; } catch (e) { if (e instanceof BodyGoneError) throw e; } }
      this.#record('others_place_seen', { block, x: n.x, y: n.y, z: n.z, with: by, ...(room ? { room } : {}) });
    }
  }

  /** Sitting still has become more than it can stand: the Director is told once, and may turn to something else. */
  #bored() {
    const b = this.state.needs?.boredom; if (!b) return;
    if (b.level < SICK_OF_IT / 2) this.boredTold = false;
    if (b.level < SICK_OF_IT || this.boredTold || this.directing) return;
    this.boredTold = true;
    this.#wake(`${this.character.name} is bored: ${b.why}`, this.state.last_result?.id ?? null, false);
  }

  /** The few memories that fit the part being worked on and the place it is at, for the Planner. */
  /** The lessons that fit the project and this moment. After #remembered, which works out what the project means. */
  #taught(p) { return this.memory && this.about ? this.memory.lessons({ text: this.about.text, embedding: this.about.embedding, now: momentWords(p), day: p.where?.mc_day ?? null }) : []; }

  async #remembered(p, project) {
    if (!this.memory) return [];
    if (this.about?.id !== project.id) {
      this.about = { id: project.id, text: project.project, embedding: null };
      this.about.embedding = (await this.night.embed([project.project]))?.[0] ?? null;
    }
    return this.memory.recall({ text: this.about.text, embedding: this.about.embedding, where: p.where, n: 4 }).map((e) => ({ mc_day: e.mc_day, text: e.text }));
  }

  /** How a design is written: the body knows, and says so when one is asked about that says nothing. */
  async #designFormat(p) {
    const w = p?.where; if (this.format !== undefined || w?.x == null) return this.format ?? null;
    try { this.format = (await this.body.survey({ design: { kind: 'building' }, x: Math.floor(w.x), y: Math.floor(w.y), z: Math.floor(w.z), facing: 'south' }))?.format ?? null; } catch (e) { if (e instanceof BodyGoneError) throw e; }
    return this.format ?? null;
  }

  /** What it knows of how things are done, and who knows more. */
  #craft() { const called = (n) => this.kin.find((k) => k.name === n)?.called ?? n; return { knows: craftOf(this.log, this.character, called), teachers: teachers(this.kin) }; }

  /**
   * Draws what a plan wishes for: the Strategist's hand at the drawing table (mind/drawing.js). The body goes on working
   * meanwhile. What comes of it is in the log, and lies as a file beside the life. The same wish is not drawn twice.
   */
  async #drawing({ wish, from_old, x, y, z, facing }, { input, goal, base, drawn, wokeId }) {
    if (!wish?.trim()) throw new SyntaxError('design needs a wish: how it should be');
    if (drawn && drawn.wish === wish.trim()) return drawn.design.design;
    const at = { x: Math.floor(x), y: Math.floor(y), z: Math.floor(z), facing }; const old = from_old ? (drawn ?? base)?.design?.design ?? null : null;
    const s = { name: this.character.name, sheet: this.character.sheet, ...this.#craft(), dream: input.dream, tastes: input.tastes, stores: input.stores, buildings: input.buildings, goal: `${goal.goal}\nWhy: ${goal.reason}`, wish: wish.trim(), format: await this.#designFormat(input.perception),
      place: `Its front-left corner is at ${at.x} ${at.y} ${at.z}, and its front looks ${facing}.` };
    const res = await draw({ s, old, look: (design) => this.body.survey({ design, ...at, look: true }),
      ask: async (messages) => parseAnswer((await this.queue.call('strategist', { messages, response_format: { type: 'json_schema', json_schema: { name: 'drawing', schema: DRAWING_SCHEMA } }, max_tokens: this.#maxTokens('strategist', 16000), temperature: 0.8, ...this.#effort('strategist') }, { event_id: wokeId })).text) });
    if (!res) return null;
    const id = this.#record('design_drawn', { wish: wish.trim(), ...at, design: res.design, sheets: res.sheets, ideas: res.ideas, seen: res.seen }, wokeId);
    if (this.stateFile) try { const dir = path.join(path.dirname(this.stateFile), 'drawings'); mkdirSync(dir, { recursive: true }); writeFileSync(path.join(dir, `${id}.json`), JSON.stringify({ wish: wish.trim(), ...at, design: res.design }, null, 2)); } catch { /* the log has it */ }
    return res.design;
  }

  /** The Director's design with its place, ready for the body, or null. Throws when the design is not JSON. */
  #site(a, base) {
    if (a.keep_plan) return null;
    if (a.keep_design && base?.design) return base.design;
    if (!a.design) return null;
    const design = a.drawing; if (!design) return null;
    return { design, x: Math.floor(a.design.x), y: Math.floor(a.design.y), z: Math.floor(a.design.z), facing: a.design.facing };
  }

  /** What is wrong with a choice, or null. */
  #checkChoice(a) {
    if (!a.goal?.trim() || !a.reason?.trim()) return 'goal and reason must not be empty';
    if (!a.keep_goal && a.goal_id != null && !this.#other(a.goal_id)) return `there is no other open goal ${a.goal_id}; set goal_id to null for a new goal`;
    // that a goal is reached is for the game to show, not for a model to say (rule 5)
    const reached = (id) => { const x = this.#planOf(id); return x && nextOpen(x) < 0; };
    if (!a.keep_goal && a.old_goal === 'finished' && this.state.goal && !reached(this.state.goal.id)) return 'the goal being worked on is not finished: not every part of its plan is done. Set old_goal to later or dropped, or go on with it';
    const early = (a.other_goals ?? []).find((o) => o.now === 'finished' && !reached(o.goal_id));
    if (early) return `goal ${early.goal_id} is not finished: not every part of its plan is done`;
    return null;
  }

  /**
   * Asked once for each plan: a building that was drawn without a wish, and is hardly begun, is kept only after it has
   * said how it would like it to be. "Keep it" was the short answer, and nobody had asked themselves anything.
   */
  #unwished(a, base, drawn) {
    const s = this.survey; const d = base?.design?.design;
    // no taste in this: like one without a door, it cannot be used by anybody
    if (!drawn && (a.keep_plan || a.keep_design) && this.looked?.shut && this.looked.key === JSON.stringify(base?.design) && this.shutAsked !== base.id) {
      this.shutAsked = base.id;
      return `the building in this plan cannot be kept as it is drawn: nobody could get into it, for something stands in its door or before it, or the door leads nowhere. Put the drawing on the table again: keep_plan and keep_design false, and design with from_old true, the wish, and in the wish that the way in has to be put right`;
    }
    if (drawn || !(a.keep_plan || a.keep_design) || d?.kind !== 'building' || base.wish || base !== this.state.plan || !s?.loaded || s.right >= s.total / 4 || this.wishAsked === base.id) return null;
    this.wishAsked = base.id;
    return `the building in this plan was drawn without ${this.character.name} ever having said how it should be, and hardly anything of it stands. Say that now: what does ${this.character.name} see before the inner eye, to look at and to live in? Then hold the old drawing up against it. If they are not the same, set keep_plan and keep_design to false and answer with a new design, its wish first, and the plan for it. If the old one is just what ${this.character.name} wants, answer as before`;
  }

  /** What is wrong with a plan, or null. `plan` is the one the goal has already, if any. */
  #checkPlan(a, site, plan) {
    if (!a.keep_plan && a.keep_design && !plan?.design) return 'there is no design to keep; set keep_design to false';
    if (!a.keep_plan) return checkParts(a.plan, !!site);
    if (!plan) return 'there is no plan to keep; make one';
    a.do_again = Array.isArray(a.do_again) ? a.do_again : [];
    if (nextOpen(plan) < 0 && !a.do_again.some((n) => plan.parts[n - 1])) return 'every part of the plan is done, so it cannot be kept: is the goal reached, or does it need a new plan?';
    return null;
  }

  /**
   * Goes on to the first part of the plan that is not done, in the Director's order. A part the game already shows
   * done, such as something it has had in a chest all along, is ticked off and not worked on.
   */
  async #nextPart(cause) {
    const plan = this.state.plan;
    const p = await this.#perceive();
    for (let i = nextOpen(plan); i >= 0; i = nextOpen(plan)) {
      const part = plan.parts[i];
      const now = evaluateFinish(part.finish, p, this.#known(this.survey, false));
      if (now.done) { cause = this.#record('plan_part_done', { plan_id: plan.id, part: i, what: part.what, evidence: now.evidence }, cause); part.done = { evidence: now.evidence }; continue; }
      const id = this.#record('project_set', { project: part.what, finish: part.finish, goal_id: plan.goal_id, plan_id: plan.id, part: i }, cause);
      this.state.project = { id, project: part.what, finish: part.finish, plan_id: plan.id, part: i, state: 'open' };
      this.state.step = null;
      this.state.results = [];
      this.sleptSinceProject = false;
      this.#fresh();
      this.#save();
      return;
    }
    this.state.project = this.state.project && { ...this.state.project, state: 'finished' };
    this.#wake(`every part of the plan for "${this.state.goal.goal}" is done`, cause, true);
  }

  /** What the finish tests may look at besides what is in sight: its chests as it last saw them, and its design. */
  #known(survey = this.survey, slept = this.sleptSinceProject) {
    const carried = this.state.perception?.inventory ?? {};
    return { sleptSinceStart: slept, survey, home: this.#homeState(), owned: (item) => ({ carried: tally(carried, item), stored: this.possessions.stored(item) }) };
  }

  /** The plan, its design and its stores as the Director and the Planner read them. */
  #planInWords(p, look = false) {
    const known = this.#known();
    return {
      meanwhile: describeMeanwhile(this.state.plan?.meanwhile, p, known),
      plan: describePlan(this.state.plan, this.state.project?.state === 'open' && this.state.project.plan_id === this.state.plan?.id ? this.state.project.part : -1, p, known),
      design: this.state.plan?.design ? `${JSON.stringify(this.state.plan.design)}\n${describeSurvey(this.survey, known.owned, this.#ownThings(), this.survey?.gone?.length ? tornDown(this.log, buildings(this.log), this.survey.gone) : null, (t) => putItself(this.log, t))}${look && this.state.plan.wish ? `\nHow it wished it to be: ${this.state.plan.wish}` : ''}${look && this.looked?.picture && this.looked.key === JSON.stringify(this.state.plan.design) ? `\nHow the drawing looks:\n${this.looked.picture}` : ''}` : null,
      stores: describeStores([...this.possessions.chests.values()], p.where),
    };
  }

  /** Starts the watch on progress anew. */
  #fresh() { this.progress = { at: Date.now(), seen: new Set(), right: this.survey?.right ?? 0 }; }

  /**
   * Whether anything comes of the project, read from the game: it carries something it has not carried before, is
   * somewhere it has not been, or has made or put something. When nothing has for a while the Director is told, with
   * the facts. It decides what to do about that; nothing here does. Waiting on purpose stops the clock.
   */
  #progress(skill, result, p) {
    const w = p?.where ?? {};
    const news = [`has ${Object.entries(p?.inventory ?? {}).sort().join(' ')}`, `at ${Math.floor(w.x / 8)} ${Math.floor(w.y / 8)} ${Math.floor(w.z / 8)}`].filter((k) => !this.progress.seen.has(k));
    for (const k of news) this.progress.seen.add(k);
    // mending what stood already is no progress: more of the design has to stand than ever before
    const right = this.survey?.right ?? 0; const more = right > this.progress.right; if (more) this.progress.right = right;
    if (news.length || (skill === 'build' && this.state.plan?.design ? more : result.ok && !CHANGES_NOTHING.has(skill))) { this.progress.at = Date.now(); return; }
    if ((skill === 'wait' || skill === 'shelter') && result.ok) { this.progress.at += result.ms ?? 0; return; }
    const project = this.state.project;
    if (project?.state !== 'open' || this.directing || this.state.safe_since || Date.now() - this.progress.at < this.timing.stallMs) return;
    const minutes = Math.round((Date.now() - this.progress.at) / 60_000);
    const tries = [...new Set(this.state.results.slice(-8).map((r) => `${r.skill} ${JSON.stringify(r.args)} ${r.ok ? 'finished' : `failed (${r.reason}${r.missing ? `: ${r.missing.join(', ')}` : ''})`}`))];
    const id = this.#record('project_stalled', { project: project.project, minutes, tries }, project.id);
    this.#wake(`for ${minutes} minutes nothing has come of the project "${project.project}": it holds nothing new, has been nowhere new and has made nothing. Its last tries: ${tries.join('; ')}`, id, true);
    this.#fresh();
  }

  #wake(why, cause, urgent) {
    if (this.wakeDirector?.urgent && !urgent) return;
    this.wakeDirector = { why, cause, urgent };
    this.wakeup?.();
  }

  // ---------------------------------------------------------------- Planner

  /**
   * Waits while a reflex has the body, at most REFLEX_WAIT_MS. Choosing during one is wasted: the next action
   * would only start where the reflex leaves the body, and an action sent now cuts the escape short.
   */
  async #reflexDone() {
    const t0 = Date.now();
    while (this.running && this.reflex && Date.now() - t0 < REFLEX_WAIT_MS) { this.#mode('reflex'); await sleep(250); }
  }

  async #planAndAct() {
    await this.#reflexDone();
    if (this.next) { // chosen while the last action was still running
      const n = this.next; this.next = null;
      if (Date.now() - n.at < 10_000 && this.state.project?.id === n.project) { await this.#act(n.skill, n.args, n.id, n.perception); return; }
    }
    this.#mode('planner_thinking');
    const p = this.seen && Date.now() - this.seen.at < 1000 ? this.seen.p : await this.#perceive();
    this.seen = null;
    const project = this.state.project;

    const done = evaluateFinish(project.finish, p, this.#known());
    if (done.done) {
      const id = this.#record('project_finished', { project: project.project, evidence: done.evidence, plan_id: project.plan_id, part: project.part }, project.id);
      this.state.project = { ...project, state: 'finished' };
      const plan = this.state.plan;
      if (plan && plan.id === project.plan_id) { plan.parts[project.part].done = { evidence: done.evidence }; await this.#nextPart(id); }
      else this.#wake(`the project "${project.project}" is finished: ${done.evidence}`, id, true);
      return;
    }

    this.#nightWorkDone(p);
    const c = await this.#following(p, project) ?? await this.#choose(p, project);
    if (c && this.held) { this.#record('action_blocked', { skill: c.skill, args: c.args, failed_because: `${this.held.by} told it to stop` }, c.id); return; }
    if (c && this.reflex) {
      // the body began to save itself while this was being chosen: the choice is about a moment that has passed
      this.#record('action_blocked', { skill: c.skill, args: c.args, failed_because: `the ${this.reflex.name} reflex has the body` }, c.id);
      return;
    }
    if (c) await this.#act(c.skill, c.args, c.id, p);
  }

  /** What is left of the Director's work for such times, when sitting still is chosen in its place; asked once for each stretch of waiting. Null when there is none. */
  #workWaits(p) {
    if ((p.health ?? 20) < 15 || (p.entities ?? []).some((e) => e.hostile && e.distance <= 16)) return null; // hurt or hunted, sitting still behind a wall is sense: refused once, it dug its way to a zombie
    const m = this.state.plan?.meanwhile; const t = p.where?.mc_time;
    if (!m || !(p.walled_in || p.closed_space) || p.is_day !== false || t == null || t > MORNING - 700) return null;
    if (this.waitAsked && this.waitAsked.m === m && Date.now() - this.waitAsked.at < 180_000) return null;
    const now = evaluateFinish(m.finish, p, this.#known(null)); if (now.done) return null;
    this.waitAsked = { m, at: Date.now() };
    return now.evidence;
  }

  /** Why it will not just sit on, or null. Said once for each stretch, so whoever has truly nothing to do can wait; and never to somebody who is badly hurt. */
  #sickOfWaiting(p) {
    const b = this.state.needs?.boredom;
    if (!b || b.level < SICK_OF_IT || (p.health ?? 20) < 10 || Date.now() - (this.boredAsked ?? 0) < 120_000) return null;
    this.boredAsked = Date.now();
    return b.why;
  }

  /** The moment has passed that anything was thought out for. */
  #drop() { this.then = null; this.prepared = null; this.turned++; }

  /**
   * The next action when it is thought out already, logged, or null when the Planner has to be asked: what it listed to
   * follow, what it meant to do if the last action did not work out, or what it chose while that action was running.
   */
  async #following(p, project) {
    const t = this.then; const ready = this.prepared; const last = this.state.last_result; const { turned } = this; this.prepared = null;
    const passed = (x) => !x || x.project !== project.id || x.day !== p.is_day || this.wakeDirector?.urgent || this.promisedNow
      || (p.is_day === false && last?.skill === 'wait'); // a wait is over before the night is: it looks first (Halvor opened up half a minute too early)
    const planned = !passed(t) && last && (last.ok ? t.list[0] : t.from === this.acted && !UNFORESEEN.has(last.reason) ? t.if_not : null);
    if (planned && !this.norepeat.blocked(planned.skill, planned.args, p)) {
      if (last.ok) t.list.shift(); else this.then = null;
      const how = last.ok ? { why: 'it was to follow the action before', follows: t.from } : { why: `it had thought of this in case ${last.skill} did not work out`, instead_of: t.from };
      return { id: this.#record('action_chosen', { skill: planned.skill, args: planned.args, ...how }, this.state.step.id), skill: planned.skill, args: planned.args };
    }
    this.then = null;
    if (planned || !last?.ok || ready?.after !== this.acted || passed(ready)) return null;
    const got = await ready.answer; // it may still be thinking, but it has a head start
    if (!got || this.turned !== turned || !this.running || this.wakeDirector?.urgent || this.state.project !== project) return null;
    return this.#settle(got.a, got.args, p, project, null, true);
  }

  /** Thinks out what comes after the running action while that runs, unless that is thought out already; again now and then when it takes long. */
  #prepare(action, before) {
    const every = this.timing.prepareMs; const project = this.state.project; this.prepared = null;
    if (!every || project?.state !== 'open' || (action.skill === 'wait' && before?.is_day === false)) return;
    if (this.then?.list.length || !this.running || this.queue.state === 'unavailable' || this.state.safe_since) return;
    const { turned } = this;
    const answer = (async () => {
      const p = await this.#perceive();
      return this.#ask(p, project, { ahead: { ...action, seconds: Math.round((Date.now() - Date.parse(action.started_at)) / 1000) } });
    })().catch(() => null); // no answer: it is asked when the action has ended, as ever
    this.prepared = { after: action.id, project: project.id, day: before?.is_day, answer };
    const again = setTimeout(() => { if (this.state.action === action && this.turned === turned && this.state.project === project) this.#prepare(action, before); }, every); again.unref?.();
  }

  /** The actions of an answer's `then` that can be read; from the first that cannot, nothing follows. */
  #listed(then) {
    const out = [];
    for (const t of Array.isArray(then) ? then.slice(0, MAX_THEN) : []) {
      let args; try { args = JSON.parse(t?.args_json || '{}'); } catch { break; }
      if (!args || typeof args !== 'object' || Array.isArray(args) || !this.skills.some((s) => s.name === t?.skill) || t.skill === 'wait') break; // it waits only when it has looked and found nothing better
      for (const k of Object.keys(args)) if (typeof args[k] === 'string') args[k] = bareName(args[k]);
      if (this.#ofDesign(t.skill, args)) args = { ...this.state.plan.design };
      out.push({ skill: t.skill, args });
    }
    return out;
  }

  /**
   * Asks the Planner for the next action and logs it. With `during`, an action is still running and the Planner may
   * carry on with it. Returns null when there is nothing new to do.
   */
  async #choose(p, project, during = null) {
    const got = await this.#ask(p, project, { during });
    if (!got) { if (!during) await this.#pause(this.timing.retryMs); return null; }
    return this.#settle(got.a, got.args, p, project, during);
  }

  /** Whether an action is work on the design of the plan, which the plan owns: a plot named by its own numbers is not. */
  #ofDesign(skill, args) { return !!this.state.plan?.design && (skill === 'build' || (skill === 'clear_site' && (this.state.project?.finish?.kind === 'site_ready' || !Number.isFinite(args?.width)))); }

  /** The Planner wrote another material into the design than is drawn, one it owns where the drawn one is lacking: whoever makes the plan hears of it, once. */
  #wrongWord(args, project) {
    const drawn = this.state.plan.design; const kinds = otherKinds(drawn, args, this.#known().owned); if (!kinds) return;
    const key = JSON.stringify([this.state.plan.id, kinds]); if (this.wordTold === key) return; this.wordTold = key;
    const words = Object.entries(kinds).map(([a, b]) => `${a}, of which it owns none, while it owns ${b}`).join('; ');
    this.state.results.push({ skill: 'build', args: {}, ok: false, reason: 'as_drawn', message: `The build goes by the drawing of the plan, whatever block names are given with it. The drawing asks for ${words}. This is being thought over now, and the drawing can change; other work can be done until then.` });
    this.#wake(`at the work ${this.character.name} saw that the drawing asks for ${words}. The plan can put the one in the place of the other (other_blocks) without drawing anew`, project.id, true);
  }

  /** One question to the Planner. Returns its answer with the arguments read, or null when it cannot be used. Changes nothing. */
  async #ask(p, project, { during = null, ahead = null } = {}) {
    const blocked = this.norepeat.list(p);
    const res = await this.queue.call('planner', {
      messages: plannerMessages({
        name: this.character.name, sheet: this.character.sheet, ...this.#craft(), goal: this.state.goal, ...this.#planInWords(p), road: this.#road(p, true), dream: this.state.dream?.dream ?? null, ifs: describeIfs(this.state.strategy), project, step: this.state.step?.text ?? null,
        mood: this.state.mood, tastes: this.memory ? this.memory.tasteWords(metIn(p), { n: 0 }).slice(0, 15) : [],
        needs: this.state.needs, perception: p, results: this.state.results.slice(-8), blocked, skills: this.skills, home: this.state.home,
        felt: this.#recentlyFelt(), deaths: this.deaths.describe(p.where), ...this.#standing(p), memories: await this.#remembered(p, project), lessons: this.#taught(p), blows: describeBlows(blows(this.log), p), promised: this.#promised(p.where), said: this.talker.lately(), during, ahead,
      }),
      response_format: { type: 'json_schema', json_schema: { name: ahead ? 'ahead' : 'planner', strict: true, schema: PLANNER_SCHEMA } },
      max_tokens: this.#maxTokens('planner', 4000), temperature: 0.3, ...this.#effort('planner'),
    }, { event_id: this.state.step?.id ?? project.id });

    let a;
    try { a = parseAnswer(res.text); } catch (e) { this.#record('model_answer_invalid', { role: 'planner', problem: `not JSON: ${e.message}` }, project.id); return null; }
    if (a.impossible) return ahead ? null : { a, args: null };
    let args;
    try { args = JSON.parse(a.args_json || '{}'); } catch { args = null; }
    if (args && typeof args === 'object') for (const k of Object.keys(args)) if (typeof args[k] === 'string') args[k] = bareName(args[k]);
    // The plan owns the design. The Planner only says that it is time to work on it.
    if (this.#ofDesign(a.skill, args)) { if (!ahead) this.#wrongWord(args, project); args = { ...this.state.plan.design, ...(args?.owner_agreed === true ? { owner_agreed: true } : {}) }; }
    if (!a.skill || !args || typeof args !== 'object' || Array.isArray(args)) {
      this.#record('model_answer_invalid', { role: 'planner', problem: 'no skill, or args_json is not a JSON object', answer: a }, project.id);
      return null;
    }
    return { a, args };
  }

  /** Makes an answer of the Planner its choice: logs it, and holds it against what just failed. Returns the action, or null when it is not to be begun. */
  async #settle(a, args, p, project, during, ahead = false) {
    if (a.impossible) {
      if (during) return null; // not the moment to give up a project: it is asked again when the action ends
      const id = this.#record('project_failed', { project: project.project, why: String(a.impossible) }, project.id);
      this.state.project = { ...project, state: 'failed' };
      this.#wake(`the Planner found the project "${project.project}" cannot be done: ${a.impossible}`, id, true);
      return null;
    }
    if (during && a.skill === during.skill && sameArgs(args, during.args)) {
      this.#record('action_kept', { skill: a.skill, args, why: String(a.why ?? '') }, during.id);
      return null;
    }
    if (during && !this.state.action) return null; // it ended by itself in the meantime; the next turn looks afresh
    const stepText = String(a.step ?? '').trim() || '(no step given)';
    if (!this.state.step || this.state.step.text !== stepText) {
      const id = this.#record('step_set', { step: stepText }, project.id);
      this.state.step = { id, text: stepText };
    }
    const chosenId = this.#record('action_chosen', { skill: a.skill, args, why: String(a.why ?? ''), ...(ahead ? { thought_ahead: true } : {}) }, this.state.step.id);
    const block = this.norepeat.blocked(a.skill, args, p);
    if (block) {
      this.#record('action_blocked', { skill: a.skill, args, failed_because: block.reason }, chosenId);
      this.state.results.push({ skill: a.skill, args, ok: false, reason: 'blocked_repeat', message: block.reason === 'same_chest' ? `Not done: it looked there ${Math.max(1, Math.round((Date.now() - block.since) / 60_000))} minutes ago, and has seen nobody at that chest since, so the same things lie in it. Who promised to bring something can be asked how it goes; or it gets it itself, some other way; or it does something else until then.` : block.reason === 'nothing_new' ? 'Blocked: it has just looked from here and nothing has changed.' : 'Blocked: it just failed here and nothing has changed.' });
      return null;
    }
    const twice = secondThought(this.log, a.skill, args, { where: p.where, furniture: this.lastFurniture ?? [] }); this.thought ??= new Map();
    if (twice && !(Date.now() - (this.thought.get(twice.key) ?? 0) < THOUGHT_MS)) {
      this.thought.set(twice.key, Date.now()); this.#record('action_blocked', { skill: a.skill, args, failed_because: `it thought twice: ${twice.words}` }, chosenId);
      this.state.results.push({ skill: a.skill, args, ok: false, reason: 'think_twice', message: `Not begun: ${twice.words}.` });
      return null;
    }
    const bored = !during && a.skill === 'wait' && this.#sickOfWaiting(p);
    if (bored) {
      this.#record('action_blocked', { skill: a.skill, args, failed_because: 'it is sick of sitting still' }, chosenId);
      this.state.results.push({ skill: a.skill, args, ok: false, reason: 'bored', message: `Not begun: ${bored}. Anything else it could do at this spot, however small and whether or not it is of use, is better to it than more of this. If there is truly nothing, choose wait again.` });
      return null;
    }
    const idle = !during && a.skill === 'wait' && this.#workWaits(p);
    if (idle) {
      this.#record('action_blocked', { skill: a.skill, args, failed_because: 'the work chosen for such times is not done' }, chosenId);
      this.state.results.push({ skill: a.skill, args, ok: false, reason: 'work_waits', message: `Not begun: the work it chose for such times is not done (${idle}). A piece of it could be done now. If sitting still is what it wants all the same, or nothing of it can be done, choose wait again.` });
      return null;
    }
    this.then = { project: project.id, day: p.is_day, from: chosenId, list: this.#listed(a.then), if_not: this.#listed([a.if_not])[0] ?? null };
    return { id: chosenId, skill: a.skill, args };
  }

  // ---------------------------------------------------------------- danger while acting

  #feel(kind, details) {
    this.#drop(); // the moment it was chosen for has passed
    const now = Date.now();
    this.felt.push({ at: now, text: feltText(kind, details) });
    if (this.felt.length > 12) this.felt.shift();
    if (this.state.action && !this.reflex && !ANSWERS_DANGER.has(this.state.action.skill)) { this.alert = { kind, at: now }; this.alerted?.(); }
  }

  #recentlyFelt() {
    const now = Date.now();
    this.felt = this.felt.filter((f) => now - f.at < RECENT_MS);
    return this.felt.map((f) => `${Math.round((now - f.at) / 1000)} s ago: ${f.text}`);
  }

  /**
   * Waits for the running action. When danger or hurt comes meanwhile, the Planner is asked at once whether to carry
   * on, while the action keeps going: standing still to think would be worse. If it chooses something else, the
   * running action is stopped and the new one follows. A reflex that takes over ends the action by itself.
   */
  async #watch(running, action) {
    let result = null; let failed = null;
    const ended = running.then((r) => { result = r; }, (e) => { failed = e; });
    while (!result && !failed) {
      if (!this.alert) {
        await Promise.race([ended, new Promise((r) => { this.alerted = r; })]);
        this.alerted = null;
        continue;
      }
      const hold = this.lastAlertAt + this.timing.alertGapMs - Date.now();
      if (hold > 0) { await Promise.race([ended, sleep(hold)]); continue; }
      this.alert = null;
      if (this.reflex || !this.running || this.state.safe_since || this.queue.state === 'unavailable' || this.state.project?.state !== 'open') continue;
      this.lastAlertAt = Date.now();
      const project = this.state.project;
      const ask = (async () => {
        const p = await this.#perceive();
        const c = await this.#choose(p, project, { ...action, seconds: Math.round((Date.now() - Date.parse(action.started_at)) / 1000) });
        return c && { ...c, at: Date.now(), project: project.id, perception: p };
      })().catch(() => null); // no answer: the action goes on
      const c = await Promise.race([ask, ended.then(() => null)]);
      if (!c || result || failed || this.reflex) continue;
      this.next = c;
      try { await this.body.stop(); } catch { /* it is over already */ }
    }
    if (failed) throw failed;
    return result;
  }

  async #act(skill, args, chosenId, before) {
    const action = { id: chosenId, skill, args, started_at: new Date().toISOString() };
    this.state.action = action; this.acted = chosenId;
    this.alert = null;
    this.#mode('acting'); this.#prepare(action, before);
    const timeout = this.skills.find((s) => s.name === skill)?.timeout_s ?? 300;
    let result;
    const sent = skill === 'build' ? { ...args, _build_id: chosenId, ...this.#means() } : skill === 'get' ? { ...args, ...this.#means() } : args; const inWay = skill === 'build' ? this.survey?.gone ?? [] : [];
    try { result = skill === 'ask' ? await this.#askFor(args, chosenId) : skill === 'share_place' ? await this.#share(args, chosenId) : await this.#watch(this.body.doSkill(skill, sent, timeout), action); }
    catch (e) {
      result = { ok: false, skill, args, reason: e instanceof BodyGoneError ? 'body_gone' : 'error', message: String(e?.message ?? e) };
    }
    if (result.reason === 'interrupted' && result.details?.by && !/^action:/.test(String(result.details.by))) {
      // Cut off by a reflex: wait for it to end, so the Planner hears what the body did and why.
      await this.#reflexDone();
      const reflex = String(result.details.by).replace(/^mode:/, '');
      if (this.lastReflex?.name === reflex && this.lastReflex.said) result = { ...result, details: { ...result.details, reflex_said: this.lastReflex.said } };
    }
    if (skill === 'wait' && !Object.keys(before?.inventory ?? {}).some((n) => n.endsWith('_pickaxe'))) result = { ...result, details: { ...result.details, no_tool: true } };
    if (result.ok && skill === 'look_at' && result.details?.file) result = await this.#sees(result, args, chosenId);
    const resultId = this.#record('action_result', compact(result), chosenId);
    this.state.action = null;
    this.state.last_result = { ...compact(result), id: resultId };
    this.state.results.push(compact(result)); this.sightings.searched(result, this.state.perception?.where?.mc_day ?? null);
    if (this.state.results.length > 20) this.state.results.shift();
    if (skill === 'look_in' && result.missing?.some((m) => /^a chest or barrel at/.test(m))) {
      const loss = this.possessions.chestGone(args);
      if (loss) this.#record('loss_noticed', loss, resultId);
    }
    // what it took down itself is not a loss
    if (result.ok && skill === 'take_down') this.possessions.frames.delete(`${args.x},${args.y},${args.z}`);
    if (result.ok && skill === 'sleep' && result.details?.bed) {
      this.#bedIs(result.details.bed, resultId);
    }
    if (result.ok && skill === 'lead') this.#arrived(args, resultId);
    let after = before;
    try { after = await this.#perceive(); this.seen = { at: Date.now(), p: after }; } catch { /* the body may be gone */ }
    this.norepeat.record(skill, args, result, before, after); if (inWay.length) this.#toreDown(inWay, resultId);
    this.#progress(skill, result, after);
    this.#save();
    if (skill === 'build') await this.#stepBack(result, after, resultId); await this.#lookOver(after, resultId);
    if (result.reason === 'body_gone') throw new BodyGoneError();
    return result;
  }

  /** What the picture shows it, and how it strikes it. A picture nobody could read is no reason to stop. */
  async #sees(result, at, cause, b = null, whole = false) {
    const { file, from } = result.details; if (!whole) b ??= buildings(this.log).findLast((o) => at.x >= o.ground.x[0] - 3 && at.x <= o.ground.x[1] + 3 && at.z >= o.ground.z[0] - 3 && at.z <= o.ground.z[1] + 3) ?? null;
    try {
      const l = await look(this.queue, { name: this.character.name, sheet: this.character.sheet, from, at, facts: whole ? 'This is the whole place where it lives: what it has built, the ground around, and all that it and others have left there. Look at all of it as one place, and not at one building only.' : b ? (b.done ? 'It has finished building it.' : 'It is still at work on it: what has not been built yet is not broken.') : null, there: this.#standsAt(at) }, file, { eventId: cause, maxTokens: this.#maxTokens('eyes', 6000) });
      l.mistaken = mistaken(l, (this.lastFurniture ?? []).filter((f) => Math.hypot(f.x - at.x, f.z - at.z) <= 16).map((f) => f.name));
      this.#record('looked_at', { eye: EYE, at: { x: at.x, y: at.y, z: at.z }, from, file: String(file).split(/[\\/]/).pop(), ...(whole ? { whole } : {}), ...l }, cause); this.own = null;
      return { ...result, details: { ...result.details, told: lookWords(l) } };
    } catch (e) { this.#record('mind_error', { where: 'eyes', message: String(e?.message ?? e).slice(0, 300) }, cause); return { ...result, details: { ...result.details, told: 'it looked, and could not make out what it saw' } }; }
  }

  /** The doors, beds and the like that really stand there: a model shown a bare hut saw a bed in it, because it was meant for sleeping. */
  #standsAt(at) {
    const near = (this.lastFurniture ?? []).filter((f) => Math.hypot(f.x - at.x, f.z - at.z) <= 16).map((f) => `${f.name} at ${f.x} ${f.y} ${f.z}`);
    return near.length ? `${near.join('; ')}. No other bed, chest, table or furnace is known there.` : 'No bed, chest, table or furnace is known there.';
  }

  /** Once a day, in the light, it looks over the whole place where it lives, as anybody does who comes out of the door in the morning, and thinks of how its days go. */
  async #lookOver(p, cause) {
    const w = p?.where; const b = this.state.home; if (!b || w?.mc_day == null || p.is_day !== true || w.mc_time > 9000 || this.overDay === w.mc_day || Math.hypot(w.x - b.x, w.y - b.y, w.z - b.z) > 40) return;
    if ((p.health ?? 0) < 12 || (p.entities ?? []).some((e) => e.hostile) || this.reflex || this.held) return;
    if (this.log.db.prepare("SELECT 1 FROM events WHERE kind = 'looked_at' AND mc_day = ? AND json_extract(details, '$.whole') = 1 LIMIT 1").get(w.mc_day)) { this.overDay = w.mc_day; return; }
    this.overDay = w.mc_day; const at = { x: Math.round(b.x), y: Math.round(b.y) + 1, z: Math.round(b.z) };
    let r; try { r = await this.body.doSkill('look_at', { ...at, distance: 26 }, 180); } catch (e) { if (e instanceof BodyGoneError) throw e; return; }
    if (!r?.ok || !r.details?.file) return; r = await this.#sees(r, at, cause, null, true); this.state.results.push(compact(r));
    const l = this.log.recent(1, 'looked_at').at(-1); if (l?.cause_id !== cause || !l.details.whole) return; this.own = null;
    this.#wake(`${this.character.name} looked over the whole place where ${this.character.name} lives, and thought of how the last days went. ${lookWords(l.details)} ${describeDays(this.log, w.mc_day) ?? ''}`.trim(), l.id, false);
  }

  /** Whoever builds steps back now and then and looks at what is coming of it: by day, unhurt, with nothing after it, once a good piece has been added. */
  async #stepBack(result, p, cause) {
    this.unseen = (this.unseen ?? 0) + (result.details?.placed ?? 0); const b = buildings(this.log).at(-1);
    if (!b || !(this.unseen >= (result.ok ? 1 : LOOKS_AFTER)) || Date.now() - (this.lookedBack ?? 0) < LOOK_EVERY_MS) return;
    if (p?.is_day !== true || (p.health ?? 0) < 12 || (p.entities ?? []).some((e) => e.hostile) || this.reflex || this.held) return;
    this.unseen = 0; this.lookedBack = Date.now(); const g = b.ground; const mid = (k) => Math.round((g[k][0] + g[k][1]) / 2); const at = { x: mid('x'), y: mid('y'), z: mid('z') };
    const args = { ...at, distance: Math.round(Math.max(g.x[1] - g.x[0], g.z[1] - g.z[0]) / 2) + 8 };
    let r; try { r = await this.body.doSkill('look_at', args, 180); } catch (e) { if (e instanceof BodyGoneError) throw e; return; }
    if (!r?.ok || !r.details?.file) return; r = await this.#sees(r, at, cause, b); this.state.results.push(compact(r));
    const l = this.log.recent(1, 'looked_at').at(-1); if (l?.cause_id === cause && l.details.content === false) this.#wake(`${this.character.name} stepped back and looked at what it is building, and is not content with it: ${lookWords(l.details)}`, l.id, false);
  }

  /** Asks somebody for help. The Planner chose to; the Talker finds the words; what comes of it is up to the other one. */
  async #askFor(args, cause) {
    const started = Date.now(); const said = (extra) => ({ skill: 'ask', args, message: '', ms: Date.now() - started, ...extra });
    const name = this.kin.find((k) => [k.name, k.called].includes(args.player))?.name ?? args.player;
    const missing = askProblem(this.log, { ...args, player: name }, this.state.perception?.online ?? null, this.names); if (missing) return said({ ok: false, reason: 'needs_missing', missing: [missing], message: `Missing: ${missing}.` });
    const id = await this.talker.ask(name, args.what.trim(), cause); if (!id) return said({ ok: false, reason: 'not_finished', message: 'It did not find the words.' });
    this.#record('asked_for_help', { to: name, what: args.what.trim(), said_id: id }, cause); this.own = null;
    return said({ ok: true, details: { said: this.log.get(id)?.details?.text ?? null } });
  }

  /** What it has to go by when it gets hold of things: its own chests, those that are for all, and the mine it goes on with. */
  #means() {
    const all = commons(this.log); const shared = (c) => all.some((s) => /store|chest/.test(s.what) && Math.hypot(s.x - c.x, s.z - c.z) <= 4 && Math.abs(s.y - c.y) <= 3);
    const from = this.state.home ?? this.state.perception?.where; const far = (n) => (from?.x == null ? 0 : Math.hypot(n.x - from.x, n.z - from.z));
    const mine = all.find((c) => /mine|shaft|quarry/.test(c.what)) ?? namedPlaces(this.log).filter((n) => n.kind === 'mine').sort((a, b) => far(a) - far(b))[0] ?? diggings(this.log).filter((h) => h.under >= 40).map((h) => h.deep).sort((a, b) => far(a) - far(b))[0]; const at = (c) => ({ x: Math.round(c.x), y: Math.round(c.y), z: Math.round(c.z) });
    return { _stores: [...this.possessions.chests.values()].filter((c) => c.mine || shared(c)).map((c) => ({ ...at(c), contents: c.contents ?? {} })), ...(mine ? { _mine: at(mine) } : {}) };
  }

  /** Tells everybody of a place that is for all. The words are code's, so that whoever hears them has the right numbers. */
  async #share(args, cause) {
    const started = Date.now(); const said = (extra) => ({ skill: 'share_place', args, message: '', ms: Date.now() - started, ...extra });
    const missing = shareProblem(this.log, args); if (missing) return said({ ok: false, reason: 'needs_missing', missing: [missing], message: `Missing: ${missing}.` });
    const line = shareLine(args); const p = toldIn(line); if (!p) return said({ ok: false, reason: 'not_finished', message: 'what has to be a plain word or two, such as mine or path.' });
    this.#record('place_shared', p, cause); this.log.append({ source: 'talker', kind: 'said', details: { to: null, to_whom: 'everybody', text: line, about: 'now', event_ids: [], first: false, private: false }, cause_id: cause }); this.own = null;
    await this.body.say(line, null); return said({ ok: true, details: { said: line } });
  }

  /** Whether there is a bed it could lie down in: its own that stands, or one it carries. */
  #hasBed() { return (!!this.state.home && !this.#homeState()?.gone) || Object.keys(this.state.perception?.inventory ?? {}).some((n) => /_bed$/.test(n)); }

  /** The bed it sleeps in is its bed. Either half of it may be named: the one it knows already is kept. */
  #bedIs(bed, cause) {
    const h = this.state.home; if (h && !this.#homeState()?.gone && Math.abs(h.x - bed.x) + Math.abs(h.y - bed.y) + Math.abs(h.z - bed.z) <= 1) return;
    this.state.home = { x: bed.x, y: bed.y, z: bed.z }; this.homeLookedAt = 0;
    this.#record('home_set', { ...this.state.home, why: 'it slept in this bed' }, cause);
  }

  /** It has cleared the ground for a building: what of that was its own work is a loss, and is felt as one. */
  #toreDown(inWay, cause) {
    const left = new Set((this.survey?.gone ?? []).map((g) => g.join())); const gone = inWay.filter((g) => !left.has(g.join()));
    for (const { b, n } of ownAmong(this.log, buildings(this.log), gone)) if (n >= 5) this.#record('own_work_lost', { blocks: n, what: lostWords(b, n), by: 'itself', bond: this.character.temper?.drives?.attachment ?? 1 }, cause);
  }

  // ---------------------------------------------------------------- others (phase 04)

  /** Somebody spoke. The stop word is obeyed at once, by code; everything else is talk, for the Talker. */
  #heard(h) {
    const id = this.#lastId('heard'); const mine = this.names; const kin = this.kin;
    const told = kin.some((k) => k.name === h.from) ? null : command(h.text, mine, kin.flatMap((k) => [k.name, k.called]));
    if (told === 'stop') {
      this.held = { by: h.from, until: Date.now() + HOLD_MS }; this.next = null; this.#drop();
      this.#record('told_to_stop', { by: h.from, for_s: HOLD_MS / 1000 }, id);
      this.felt.push({ at: Date.now(), text: `${h.from} told it to stop, and it stood still` });
      Promise.resolve(this.body.stop()).catch(() => {}); // nothing was running, or the body is gone
      this.wakeup?.();
    } else if (told === 'go_on' && this.held) { this.held = null; this.#record('told_to_go_on', { by: h.from }, id); this.wakeup?.(); }
    const place = toldIn(h.text); if (place) { this.#record('place_told', { from: h.from, ...place }, id); this.own = null; }
    if (this.running && this.queue.state !== 'unavailable') this.talker.hear(h, id, { obeyed: !!told });
  }

  /** Somebody came. After a time away, or the first time, it may say something, and tell what they missed. */
  #came(name) {
    const id = this.#lastId('person_near');
    const before = this.log.db.prepare("SELECT id, real_time, mc_day FROM events WHERE id < ? AND kind IN ('person_near','person_left','person_met','heard') AND (json_extract(details, '$.name') = ? OR json_extract(details, '$.from') = ?) ORDER BY id DESC LIMIT 1").get(id ?? 0, name, name);
    const away = before ? Date.now() - Date.parse(before.real_time) : null;
    if (away != null && away < AWAY_MS) { this.near.set(name, this.near.get(name) ?? Date.parse(before.real_time) - AWAY_MS); return; }
    this.near.set(name, Date.now());
    const m = before ? missed(this.log, before.id) : null; const called = this.talker.called(name); const days = before ? (this.state.perception?.where?.mc_day ?? before.mc_day) - before.mc_day : 0;
    this.#first(name, before ? `${called} has come by. You last saw them ${days > 0 ? `${days} day(s) ago` : 'earlier today'}.${m ? ' What happened to you since is told under what you remember; you may tell the part of it you would tell, as past, with its events.' : ''}` : `${called} has come by. You have never met before.`, id, m);
  }

  /** A new day, and it has not spoken with another who lives here since the day before: it may write them a line. */
  #write(day) {
    if (!this.running || !this.body.attached || this.queue.state === 'unavailable') return;
    for (const k of this.#kinHere()) { const last = this.talker.spoke(k.name); if (last != null && last >= day - 1) continue;
      this.#writeTo(k, `A new day begins. ${k.called} lives in this world too, somewhere out of sight, and ${last == null ? 'you two have never spoken' : `you last spoke on day ${last}`}. You may say a line to them in the chat, about whatever is on your mind, or leave reply empty.`); }
  }
  /** Far from somebody it is bound to: it may write to them, and ask where they are. Whether it does is up to it. */
  #reachOut(p) {
    for (const k of this.bound) {
      if (!this.#kinHere().includes(k) || Date.now() - (this.reached?.get(k.name) ?? 0) < this.timing.reachMs) continue;
      const [level, how] = missing(this.log, p, k); if (level < 0.6) continue;
      (this.reached ??= new Map()).set(k.name, Date.now());
      this.#writeTo(k, `You miss ${k.called}: ${how.replace(/\bit\b/g, 'you')}. You may write to them in the chat, for instance to ask where they are or to tell where you are yourself, or leave reply empty.`);
    }
  }
  /** One of the two waits a little, so that they do not both begin at once. */
  #writeTo(k, occasion) {
    const t = setTimeout(() => { if (this.running && this.body.attached && this.queue.state !== 'unavailable') this.talker.write(k.name, `${occasion} Begin with their name, ${k.called}: everybody reads the chat. request is null.`); }, (this.character.name > k.called) ? 20_000 : 0);
    t.unref?.();
  }

  /** Something worth a word while somebody is near. The Talker says it only now and then. */
  /** Those of its kind who are in the world now: nobody is written to who is not there (Toto was asked to bed before he had been born). */
  #kinHere() { const on = this.state.perception?.online; return on ? this.kin.filter((k) => on.includes(k.name)) : this.kin; }
  #remark(what, cause) { for (const name of this.near.keys()) if (!this.kin.some((k) => k.name === name)) this.#first(name, what, cause); }
  #first(name, occasion, cause, memories = null) { if (this.running && this.body.attached && this.queue.state !== 'unavailable') this.talker.first(name, occasion, cause, { visit: this.near.get(name) ?? 0, memories }); }

  /** It has led somebody to a place: what it knows of that place is there to be told. */
  #arrived(a, cause) {
    const at = { x: a.x, y: a.y, z: a.z }; const work = this.log ? workNear(this.log.db, at) : [];
    const ids = [...new Set(work.flatMap((w) => w.ids))];
    this.talker.arrived(a.player, `You have just led ${this.talker.called(a.player)} to this place${work.length ? '. What you did here is told under what you remember' : ''}. Say what it is to you, in a line or two.`, cause, { text: work.map((w) => `- ${w.text} [${w.ids.map((i) => `#${i}`).join(' ')}]`).join('\n'), ids });
  }

  /** A request the Talker heard. A small one is weighed at once, a large one wakes the Director. */
  #asked(r) {
    if (r.size === 'large') { this.#wake(`${r.from} asks something of it: ${r.what}`, r.id, true); return; }
    this.#weigh(r).catch((e) => { if (!(e instanceof ModelsUnavailableError)) this.#record('mind_error', { where: 'request', message: String(e?.stack ?? e).slice(0, 1500) }, r.id); });
  }

  async #weigh(r) {
    const messages = decideMessages({ name: this.character.name, sheet: this.character.sheet, who: r.from, what: r.what, now: await this.#telling(), person: this.talker.person(r.from), willing: this.state.willing, lines: this.talker.lines(r.from),
      can: this.skills.map((s) => `${s.name} (${String(s.description).split('. ')[0]})`).join('; ') });
    for (let i = 0; i < 3; i++) {
      const res = await this.queue.call('planner', { messages: [...messages], temperature: 0.7, max_tokens: this.#maxTokens('planner', 4000), response_format: { type: 'json_schema', json_schema: { name: 'favour', strict: true, schema: DECIDE_SCHEMA } } }, { event_id: r.id });
      let problem = null; let a = null;
      try { a = parseAnswer(res.text); problem = !a.why?.trim() ? 'why must not be empty' : a.answer === 'yes' ? promiseProblem(a.promise) : null; } catch (e) { problem = `it was not usable (${e.message})`; }
      if (!problem) { this.#answered(r.id, a, r.id); return; }
      this.#record('model_answer_invalid', { role: 'planner', problem }, r.id);
      messages.push({ role: 'assistant', content: String(res.text ?? '') }, { role: 'user', content: `Your last answer was not usable: ${problem}. Answer again.` });
    }
  }

  /** Writes down an answer to a request, and the promise in a yes, and has it told. */
  #answered(requestId, a, cause, goalId = null) {
    const r = openRequests(this.log).find((x) => x.id === requestId); if (!r || !a.why?.trim()) return;
    const p = a.answer === 'yes' ? a.promise : null; const bad = p && promiseProblem(p);
    const id = this.#record('request_answered', { request_id: r.id, from: r.from, what: r.what, answer: a.answer, why: a.why.trim(), terms: a.terms ?? null }, cause);
    if (p && !bad) {
      const w = this.state.perception?.where; const { what, shows, minutes, ...at } = p;
      this.#record('promise_made', { by: 'self', to: r.from, what, shows: { kind: shows, ...at }, due: w?.mc_day == null ? null : w.mc_day * DAY + (w.mc_time ?? 0) + Math.round(minutes * 1200), request_id: r.id, ...(shows === 'goal_done' ? { goal_id: goalId } : {}) }, id);
      this.promisedNow = true; this.#drop();
      if (this.state.action && !this.reflex) { this.alert = { kind: 'promise', at: Date.now() }; this.alerted?.(); }
      this.wakeup?.();
    }
    this.talker.tell({ ...r, private: r.private }, a, id);
  }

  /** What the Director left unanswered, said once. */
  #unanswered(a) { const left = openRequests(this.log, 'large').filter((r) => !(a.requests ?? []).some((x) => x.request_id === r.id)); return left.length ? `requests must hold an answer to request ${left.map((r) => r.id).join(' and ')}` : null; }
  #requestsInWords() { return openRequests(this.log, 'large').map((r) => `- request ${r.id}, from ${r.from} on day ${r.day}: ${r.what}. ${this.talker.person(r.from).split('\n')[0].replace(/^You call them [^.]*\. /, '')}`).join('\n') || null; }

  /** Its promises that are open; for the Planner only those it can do something about now. */
  #promised(where, now = true) {
    const open = promises(this.log).filter((p) => p.state === 'open' && (!now || (p.by === 'self' && p.shows?.kind !== 'goal_done')));
    return open.map((p) => `- ${describePromise(p, where)}`).join('\n') || null;
  }

  /** Looks whether promises were kept or broken. Only the game and the clock say so. */
  #keepWord(where) {
    let left = false;
    for (const p of promises(this.log)) {
      if (p.state !== 'open') continue;
      const o = outcome(this.log, p, where, (name) => this.near.has(name));
      if (!o) { left ||= p.by === 'self' && p.shows?.kind !== 'goal_done'; continue; }
      const id = this.#record(`promise_${o.state}`, { promise_id: p.id, by: p.by, to: p.to, what: p.what, why: o.why }, o.event_id ?? p.id);
      const who = p.by === 'self' ? p.to : p.by;
      if (o.state === 'broken' && this.near.has(who)) this.#first(who, p.by === 'self' ? `You promised ${this.talker.called(who)}: ${p.what}. You did not do it: ${o.why}.` : `${this.talker.called(who)} promised you: ${p.what}. It has not happened, and the time is up.`, id);
    }
    this.promisedNow = left;
  }

  /** How things are with it, for the Talker: only what is so, from its state and its log. */
  async #telling() {
    let p = null; try { p = await this.body.perceive(); } catch { /* as it was last seen */ }
    p ??= this.state.perception ?? {}; const w = p.where ?? {}; const s = this.state; const { own_places: places, home_state: home } = w.x == null ? {} : this.#standing(p);
    const act = s.action; const why = act && this.log.get(act.id)?.details?.why; const parts = s.plan?.parts ?? [];
    const has = Object.entries(p.inventory ?? {}).map(([k, v]) => `${v} ${k.replace(/_/g, ' ')}`).join(', ');
    const near = (p.entities ?? []).filter((e) => !String(e.name).startsWith('item')).sort((a, b) => (b.kind === 'player') - (a.kind === 'player')).slice(0, 10).map((e) => `${this.talker.called(e.name)}, ${e.distance} blocks away`).join('; ');
    return [
      this.held ? `${this.talker.called(this.held.by)} told you to stop, and you stopped. You stand still for now.` : act ? `You are doing this: ${act.skill.replace(/_/g, ' ')} ${JSON.stringify(act.args)}${why ? `, because: ${why}` : ''}` : 'You are not doing anything just this moment.',
      s.project?.state === 'open' ? `It is part of this work: ${s.project.project}` : null,
      s.goal ? `What you are after: ${s.goal.goal} Why: ${s.goal.reason}` : 'You do not know yet what you are after.',
      parts.length ? `What is done for it: ${parts.filter((x) => x.done).map((x) => x.what).join(' / ') || 'nothing yet'}. Still to do: ${parts.filter((x) => !x.done).slice(0, 4).map((x) => x.what).join(' / ') || 'nothing'}.` : null,
      s.plan?.wish ? `How you wish what you are building to be: ${s.plan.wish}` : null,
      s.goals.length > 1 ? `You also want, later: ${s.goals.filter((g) => g.id !== s.goal?.id).slice(-4).map((g) => g.goal).join(' / ')}` : null,
      s.dream ? `The dream of your life, your long-term goal, chosen by yourself: ${s.dream.dream} It grew from this: ${s.dream.grows_from}` : 'You have not found out yet what you want your life to be about.',
      s.strategy?.road?.length ? `The road you see ahead of you for the coming weeks, as you have thought it out yourself: ${s.strategy.road.map((r) => `${r.done ? '(done) ' : ''}${r.what}`).join(' / ')}. You are at this stage of it: ${(s.strategy.road.find((r) => !r.done) ?? s.strategy.road.at(-1)).what}${s.strategy.in_reach ? ` Something larger still that it could lead to, if you want it: ${s.strategy.in_reach}` : ''}` : null,
      w.x == null ? null : `You are at ${Math.round(w.x)} ${Math.round(w.y)} ${Math.round(w.z)}, in the ${String(p.biome ?? w.dimension).replace(/_/g, ' ')}. It is day ${w.mc_day}, ${hour(w.mc_time, p.is_day)}${p.raining ? ', raining' : ''}. ${p.roof ? 'There is something over your head.' : 'The sky is open above you.'}`,
      `Health ${Math.round(p.health ?? 0)} of 20, food ${p.food} of 20. You wear ${p.armor?.length ? p.armor.join(', ').replace(/_/g, ' ') : 'no armour'}. You carry ${has || 'nothing'}. ${toolWords(p)}${Object.entries(p.wear ?? {}).filter(([k]) => /axe$|shovel$/.test(k)).map(([k, n]) => ` The ${k.replace(/_/g, ' ')} is good for ${n} more blocks.`).join('')}`,
      p.online ? `In this world at this moment, besides you: ${p.online.map((n) => this.talker.called(n)).join(', ') || 'nobody'}. Whoever is not named here is not in it now, and hears nothing you say.` : null,
      near ? `Near you: ${near}.` : null,
      s.home ? `Your bed is at ${s.home.x} ${s.home.y} ${s.home.z}. ${home ?? ''}` : this.#hasBed() ? 'You carry a bed and have not slept in it yet.' : 'You have no bed.',
      places ? `The places you know: what you have put up, holes you have dug, places of others and where you last saw them:\n${places}` : null,
      this.possessions.chests.size ? `In your chests, as you last saw them:\n${describeStores([...this.possessions.chests.values()], w)}` : null,
      `In exact numbers, from your first day to now, you have: ${tallies(this.log)}.`,
      this.nightRule,
      s.mood ? `Your mood is ${s.mood.word}${s.mood.why.length ? `, because ${s.mood.why.join('; ')}` : ''}.` : null,
      s.results.length ? `The last things you did: ${s.results.slice(-4).map((r) => `${r.skill.replace(/_/g, ' ')}${r.ok ? '' : ` (did not work: ${r.missing?.join(', ') ?? r.reason})`}`).join(', ')}.` : null,
    ].filter(Boolean).join('\n');
  }

  // ---------------------------------------------------------------- safe mode

  async #safeTick() {
    if (!this.state.safe_since) {
      this.state.safe_since = new Date().toISOString();
      this.safeId = this.#record('safe_mode_entered', { why: 'the models stopped answering', home: this.state.home }, this.#lastId('models_unavailable'));
      this.#mode('safe');
      try { await this.body.stop(); } catch { /* nothing was running */ }
      this.safeWentHome = false;
      this.lastLook = 0;
    }
    const p = await this.#perceive();
    const chore = safeChore(p, this.state.home, { wentHome: this.safeWentHome, lastLook: this.lastLook });
    if (chore) {
      const id = this.#record('action_chosen', { skill: chore.skill, args: chore.args, why: chore.why, by: 'safe_mode' }, this.safeId);
      const r = await this.#act(chore.skill, chore.args, id, p);
      if (chore.skill === 'go_to') this.safeWentHome = true;
      if (chore.skill === 'look_around') this.lastLook = Date.now();
      if (!r.ok && chore.skill === 'go_to') this.safeWentHome = true; // tried; do not walk in circles
    }
    await this.#pause(this.timing.safeTickMs);
  }

  #leaveSafeMode() {
    this.#record('safe_mode_left', { since: this.state.safe_since }, this.safeId ?? null);
    this.state.safe_since = null;
    this.#wake('the models answer again after a time in safe mode', this.safeId ?? null, true);
  }

  // ---------------------------------------------------------------- helpers

  async #perceive() {
    const p = await this.body.perceive();
    if (p.online && this.talker) p.online_called = p.online.map((n) => this.talker.called(n));
    this.state.perception = { where: p.where, health: p.health, food: p.food, is_day: p.is_day, online: p.online ?? null, inventory: p.inventory };
    if (this.state.plan?.design) await this.#measure(this.state.plan);
    if (p.furniture) this.lastFurniture = [...p.furniture, ...(this.lastFurniture ?? []).filter((f) => !p.furniture.some((o) => o.x === f.x && o.y === f.y && o.z === f.z) && Math.hypot(f.x - p.where.x, f.z - p.where.z) > 12)].slice(0, 40); // what stood where, a little beyond what is in sight
    this.norepeat.seen(p); this.#remember(p); await this.#seeHome(p); await this.#seeOthers(p); this.#keepWord(p.where); this.#reachOut(p);
    const { drives = {}, intensity = 1 } = this.character.temper ?? {};
    this.state.needs = allNeeds(p, { log: this.log, lastSleptDay: this.lastSleptDay, drives, stored: this.possessions.allStored(), home: this.#homeState(), bed: this.state.home, bound: this.bound });
    this.#bored(); this.#passing(p);
    this.state.mood = mood(this.log, p.where, { intensity, drives, bound: this.bound });
    for (const s of this.sightings.perceived(p)) this.#record('creature_seen', s, null);
    for (const d of this.deaths.perceived(p)) this.#record('death_place_visited', { x: d.x, y: d.y, z: d.z }, null);
    for (const d of this.deaths.empty(p)) this.#record('death_place_empty', { x: d.x, y: d.y, z: d.z }, null);
    for (const loss of this.possessions.perceived(p)) this.#record('loss_noticed', loss, this.state.action?.id ?? this.state.step?.id ?? null);
    return p;
  }

  /** Saves what it meets for the first time and whom it sees, then the facts in whatever has happened since. */
  #remember(p) {
    if (!this.memory) return;
    if (!this.memory.known.size) this.memory.meet(metBefore(this.log)); // a life older than its memory
    const strongest = this.memory.meet(metIn(p)).sort((a, b) => Math.abs(b.pull) - Math.abs(a.pull))[0];
    if (strongest && Math.abs(strongest.pull) >= STRONG && this.state.goal && Date.now() - this.lastDirectorAt > DISCOVERY_GAP_MS) {
      this.#wake(`it has come across ${inWords(strongest.thing)} for the first time, and feels clearly ${strongest.pull > 0 ? 'drawn to' : 'put off by'} it`, this.#lastId('first_impressions'), false);
    }
    for (const e of p.entities ?? []) {
      if (e.kind !== 'player' || this.peopleMet.get(e.name) === p.where?.mc_day) continue;
      this.peopleMet.set(e.name, p.where?.mc_day);
      this.#record('person_met', { name: e.name, x: e.x, y: e.y, z: e.z });
    }
    catchUp(this.memory);
  }

  /** Whether it has been woken with these words before and a plan came of it. Woken and cut off by a restart is not answered: so a site was never asked about again. */
  #answeredAbout(words) {
    const woke = this.log.recent(400, 'director_woke').filter((e) => String(e.details?.trigger ?? '').includes(words)).at(-1);
    return !!woke && ['plan_set', 'plan_kept'].some((k) => this.log.recent(50, k).some((e) => e.id > woke.id));
  }

  /** Holds the plan's design against the world. From too far away the last measurement stands. */
  async #measure(plan) {
    let s = null;
    try { s = await this.body.survey(plan.design); } catch (e) { if (e instanceof BodyGoneError) throw e; }
    if (s?.loaded && this.state.plan === plan) this.survey = s;
    await this.#lookAt(plan);
    const site = `${plan.design.x},${plan.design.y},${plan.design.z}`;
    // a plan from before anybody was told how a site is begun: asked about once for each place
    if (plan === this.state.plan && this.siteAsked !== site && gathersFirst(plan.parts, s?.loaded ? s : this.survey ?? { right: 0, total: 1 }) && !this.#answeredAbout(`the site at ${site}`)) { this.siteAsked = site; this.#wake(`nothing has been done yet on the site at ${site}, and the plan leaves it so until everything is gathered: ${gathersFirst(plan.parts, s?.loaded ? s : this.survey ?? { right: 0, total: 1 }, this.character.name)}`, plan.id); }
    if (s?.loaded && s.lift && this.liftTold !== site && !this.log.recent(400, 'director_woke').some((e) => String(e.details?.trigger ?? '').includes(`the place of its building, ${site}`))) { this.liftTold = site; this.#wake(`something is wrong with the place of its building, ${site}: ${liftWords(s)}`, null, false); }
  }

  /**
   * How the building of its plan looks on paper, taken in once for each drawing. Whoever plans sees it from then on. One
   * that nobody could get into was built towards for days, because nothing but numbers had ever been seen of it.
   */
  async #lookAt(plan) {
    const key = JSON.stringify(plan.design); if (this.looked?.key === key) return;
    let r = null; try { r = await this.body.survey({ ...plan.design, look: true }); } catch (e) { if (e instanceof BodyGoneError) throw e; }
    if (this.state.plan !== plan) return;
    this.looked = { key, picture: r?.picture ?? null, shut: !!r?.shut || !!r?.questions?.length };
    const { x, y, z } = plan.design; const words = `nobody could get into the building of its plan, at ${x} ${y} ${z}, as it is drawn`;
    if (this.looked.shut && !this.log.recent(400, 'director_woke').some((e) => String(e.details?.trigger ?? '').includes(words))) this.#wake(`${words}: something stands in its door or before it, or the door leads nowhere. ${r?.questions?.length ? r.questions.join(' ') : 'The picture shows it.'} The drawing can be put on the table again and changed`, null, false);
  }

  #record(kind, details, cause = null) {
    const id = this.log.append({ source: 'mind', kind, details, cause_id: cause });
    this.state.updated_at = new Date().toISOString();
    return id;
  }

  /** The token limit for a role, from config/config.json (rule 9). Reasoning counts against it. */
  #maxTokens(role, fallback) { return this.queue.config?.roles?.[role]?.max_tokens ?? fallback; }

  #lastId(kind) { return this.log.recent(1, kind)[0]?.id ?? null; }

  #mode(m) { if (this.state.mode !== m) { this.state.mode = m; this.#save(); } }

  /** How long a role's model may think, when the configuration says so. */
  #effort(role) { const e = this.queue.config?.roles?.[role]?.reasoning_effort; return e ? { reasoning_effort: e } : {}; }

  #save() {
    if (!this.stateFile) return;
    const s = { ...this.state, queue: this.queue.stats?.() ?? null, blocked: this.norepeat.list(this.state.perception ?? {}), updated_at: new Date().toISOString() };
    try { writeFileSync(`${this.stateFile}.tmp`, JSON.stringify(s, null, 2)); renameSync(`${this.stateFile}.tmp`, this.stateFile); } catch { /* the window can wait */ }
  }

  #pause(ms) {
    return new Promise((r) => { const t = setTimeout(r, ms); this.wakeup = () => { clearTimeout(t); r(); }; });
  }

  #waitFor(event, ms) {
    return new Promise((r) => {
      const done = () => { clearTimeout(t); this.body.off(event, done); r(); };
      const t = setTimeout(done, ms);
      this.body.once(event, done);
      this.wakeup = done;
    });
  }
}

/** Up to three things that happened to it since an event, the weightiest first, with the events that show them. */
export function missed(log, since) {
  const weight = { goal_finished: 5, death: 4, promise_broken: 3, received: 3, project_finished: 2, goal_set: 2, loss_noticed: 2 };
  const rows = log.db.prepare(`SELECT id FROM events WHERE id > ? AND kind IN (${Object.keys(weight).map(() => '?').join(',')}) ORDER BY id DESC LIMIT 200`).all(since, ...Object.keys(weight)).map((r) => log.get(r.id))
    .filter((e) => (e.kind !== 'death' || e.details.message) && !(e.kind === 'goal_set' && e.details.not_yet));
  const out = []; const kinds = new Set();
  for (const e of rows.sort((a, b) => weight[b.kind] - weight[a.kind] || b.id - a.id)) { if (kinds.has(e.kind)) continue; kinds.add(e.kind); out.push(e); if (out.length === 3) break; }
  return out.length ? { text: `Since you last saw them:\n${out.map(eventLine).join('\n')}`, ids: out.map((e) => e.id) } : null;
}

/**
 * Safe mode's chores: fixed rules, no model. Stay alive, go home, sleep at night, eat when hungry, look around now and then.
 * @returns {{skill:string, args:object, why:string}|null}
 */
export function safeChore(p, home, { wentHome = false, lastLook = 0, now = Date.now() } = {}) {
  const foods = Object.keys(p.inventory ?? {}).filter((n) => FOODS.test(n));
  if ((p.food ?? 20) < EAT_BELOW && foods.length) return { skill: 'eat', args: {}, why: 'hungry, in safe mode' };
  if (home && !wentHome) {
    const d = Math.hypot((p.where?.x ?? 0) - home.x, (p.where?.y ?? 0) - home.y, (p.where?.z ?? 0) - home.z);
    if (d > 4) return { skill: 'go_to', args: { x: home.x, y: home.y, z: home.z, distance: 2 }, why: 'going home, in safe mode' };
  }
  if (home && p.is_day === false && !p.sleeping) return { skill: 'sleep', args: {}, why: 'night at home, in safe mode' };
  if (now - lastLook > 60_000) return { skill: 'look_around', args: {}, why: 'keeping watch, in safe mode' };
  return null;
}
const FOODS = /^(apple|golden_apple|bread|cookie|melon_slice|sweet_berries|glow_berries|carrot|golden_carrot|baked_potato|beetroot|beetroot_soup|mushroom_stew|rabbit_stew|pumpkin_pie|dried_kelp|cooked_(beef|porkchop|chicken|mutton|rabbit|cod|salmon)|beef|porkchop|mutton|rabbit|cod|salmon|potato)$/;

const sameArgs = (a, b) => { const s = (o) => JSON.stringify(Object.entries(o ?? {}).filter(([, v]) => v != null).sort()); return s(a) === s(b); };

/** How things stand this moment, in the words it would use of it: what lessons are looked up by. */
function momentWords(p) {
  const has = Object.keys(p.inventory ?? {}); const some = (re) => has.some((n) => re.test(n)); const n = Object.values(p.inventory ?? {}).reduce((a, b) => a + b, 0);
  return [...new Set((p.entities ?? []).filter((e) => e.hostile).map((e) => String(e.name).replace(/_/g, ' ')))].concat(p.health < 10 ? ['low health', 'hurt'] : [], p.food < 8 ? ['hungry', 'food'] : [], some(/_pickaxe$/) ? [] : ['without stone_pickaxe'],
    p.is_day === false ? ['dark', 'night'] : [], n > 150 ? ['carried', 'lost', 'death'] : []).join(' ').replace(/_/g, ' ');
}

/** What the body felt, in words. */
function feltText(kind, d = {}) {
  if (kind === 'danger') return `a ${d.creature} came into sight, ${d.distance} blocks away, at ${d.x} ${d.y} ${d.z}`;
  const who = d.by ? ` by a ${d.by}${d.from ? ` to the ${d.from}` : ''}` : '';
  return `it lost ${d.amount} health${d.cause ? ` (${String(d.cause).replace(/_/g, ' ')})` : ''}${who}, ${d.health} left${d.in_water ? ', in water' : ''}${d.on_fire ? ', on fire' : ''}`;
}

/** A result without the long body log, for the event log and the prompts. */
function compact(r) {
  const out = { ...r };
  if (out.message && out.message.length > 600) out.message = `...${out.message.slice(-600)}`;
  return out;
}

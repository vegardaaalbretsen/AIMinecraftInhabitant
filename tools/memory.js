// Shows a character's memory as a page in the browser: diary, who it is, tastes, facts. Click a line for the events
// behind it. Reads only. npm run memory -- <life>, or the path of a copy instead of a life. Add a last word "print" to
// only write the page and name it.
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { loadConfig, lifeConfig, ROOT } from '../config/load.js';
import { eventLine } from '../mind/nightshift.js';
import { loadCharacter } from '../mind/life.js';

const [which, how] = process.argv.slice(2);
if (!which) { console.log('npm run memory -- <life>'); process.exit(1); }
const file = existsSync(which) ? path.resolve(which) : path.join(lifeConfig(loadConfig(), which).dataDir, 'life.db');
if (!existsSync(file)) { console.log(`There is no ${file}`); process.exit(1); }
const db = new DatabaseSync(file, { readOnly: true });
if (!db.prepare("SELECT 1 FROM sqlite_master WHERE name = 'diary'").get()) { console.log(`${which} has no memory yet: it has only lived with code from before phase 03a`); process.exit(1); }

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const all = (sql) => db.prepare(sql).all();
const one = db.prepare('SELECT * FROM events WHERE id = ?');
const events = (ids) => `<ul>${ids.map((id) => { const e = one.get(id); return `<li>${esc(e ? eventLine({ ...e, details: JSON.parse(e.details) }) : `#${id} is not in the log`)}</li>`; }).join('')}</ul>`;
const line = (text, ids) => `<details><summary>${esc(text)}</summary>${events(ids)}</details>`;
const plain = (s) => s.split(':').at(-1).replace(/_/g, ' ');
const section = (title, body) => `<section><h2>${title}</h2>${body || '<p>Nothing yet.</p>'}</section>`;

const diary = all('SELECT * FROM diary ORDER BY id DESC').map((d) => `<h3>Day ${d.mc_day}</h3>${JSON.parse(d.lines).map((l) => line(l.text, l.event_ids)).join('')}<h4>What the day taught</h4>${JSON.parse(d.insights).map((l) => line(l.text, l.event_ids)).join('') || '<p>Nothing.</p>'}`).join('');
const chapters = all('SELECT * FROM chapters ORDER BY id DESC').map((c) => `<h3>Days ${c.from_day} to ${c.to_day}</h3>${JSON.parse(c.lines).map((l) => `<p>${esc(l.text)}</p>`).join('')}`).join('');
const self = db.prepare('SELECT * FROM self_pages ORDER BY id DESC LIMIT 1').get();
// the last value of each taste, or the first impression where nothing has changed it
const now = new Map(all("SELECT id, details FROM events WHERE kind = 'taste_changed' ORDER BY id").map((e) => { const d = JSON.parse(e.details); return [d.thing, { ...d, id: e.id }]; }));
const felt = all('SELECT thing, pull FROM impressions').map((i) => ({ thing: i.thing, first: i.pull, value: now.get(i.thing)?.value ?? i.pull, change: now.get(i.thing) })).sort((a, b) => Math.abs(b.value) - Math.abs(a.value));
const tastes = felt.length ? `<table><tr><th>Thing</th><th>Now</th><th>At first</th><th>Last change</th></tr>${felt.map((t) => `<tr><td>${esc(plain(t.thing))}</td><td>${t.value}</td><td>${t.first}</td><td>${t.change ? line(t.change.why, t.change.event_ids ?? []) : ''}</td></tr>`).join('')}</table>` : '';
const facts = all('SELECT * FROM facts ORDER BY id DESC LIMIT 400').map((f) => line(`${f.about}: ${f.subject}, ${f.key} = ${f.value} (${f.how}, day ${f.mc_day})`, [f.event_id])).join('');
const refused = all("SELECT details FROM events WHERE kind IN ('diary_line_rejected', 'taste_change_rejected') ORDER BY id DESC").map((e) => JSON.parse(e.details)).map((d) => line(`${d.text ?? `${d.thing} ${d.change}: ${d.why}`} (left out: ${d.problem})`, d.event_ids ?? [])).join('');

const life = loadConfig().lives[which];
const temper = life?.character && loadCharacter(life.character).temper;
const file2 = life?.character && path.join(ROOT, 'characters', `${life.character}.temper.json`);
const whys = file2 && existsSync(file2) ? JSON.parse(readFileSync(file2, 'utf8')) : {};
const temperament = temper ? `<p><b>How strongly it feels: ${temper.intensity}</b> (0.5 muted, 1 ordinary, 1.5 strong). ${esc(whys.intensity_why ?? '')}</p><p><b>How readily it takes to new things: ${temper.warmth}</b> (-1 wary, 0 neutral, 1 open). ${esc(whys.warmth_why ?? '')}</p>` : '';

const html = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Memory of ${esc(path.basename(which))}</title>
<style>:root{color-scheme:light dark}body{font:16px/1.5 system-ui,sans-serif;max-width:52rem;margin:2rem auto;padding:0 1rem}summary{cursor:pointer;padding:.2rem 0}li{font:13px/1.5 ui-monospace,monospace;overflow-wrap:anywhere}table{border-collapse:collapse;width:100%}td,th{text-align:left;vertical-align:top;padding:.2rem .6rem .2rem 0;border-bottom:1px solid #8884}pre{white-space:pre-wrap;font:inherit}nav a{margin-right:1rem}</style>
<h1>Memory of ${esc(path.basename(which))}</h1><p>Click a line to see the events in the log behind it. Tastes run from -1 (put off) to 1 (drawn to).</p>
${temperament && section('Temperament', temperament)}${section('Diary, newest day first', diary)}${section('Chapters', chapters)}${section('Who it is', self && `<pre>${esc(self.text)}</pre>`)}${section('Tastes', tastes)}${section('Left out by the check', refused)}${section('Exact facts, newest first', facts)}</html>`;
const dir = path.join(ROOT, 'data', 'pages'); mkdirSync(dir, { recursive: true });
const out = path.join(dir, `${path.basename(which).replace(/\W+/g, '_')}.html`); writeFileSync(out, html);
console.log(out);
if (how !== 'print' && process.platform === 'win32') spawn('explorer.exe', [out], { detached: true, stdio: 'ignore' }).unref();

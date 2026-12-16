// Browser smoke test: serves the game, lets the playtest bot play a whole run
// through real clicks, fails on any script error, and saves screenshots.
// Run: node tests/smoke.mjs [dir]   (dir defaults to game/; CI passes build/web)
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { serve } from '../tools/serve.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const dir = process.argv[2] || 'game';
const OUT = 'build/screens';
fs.mkdirSync(OUT, { recursive: true });

const server = await serve(dir);
const url = `http://127.0.0.1:${server.address().port}/?seed=4242`;
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
page.on('requestfailed', (r) => errors.push(`request failed: ${r.url()}`));

const failures = [];
const check = (ok, what) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) failures.push(what); };
const phase = () => page.evaluate(() => window.__pw.game.phase);
const shot = (name) => page.screenshot({ path: `${OUT}/${name}.png` });
const shots = new Set();
async function once(name) { if (!shots.has(name)) { shots.add(name); await shot(name); } }

try {
  await page.goto(url);
  await page.waitForSelector('body[data-ready="1"]', { timeout: 15000 });
  await page.waitForTimeout(500);
  await once('1-title');
  await page.evaluate(async () => { const m = await import('./js/bot.js'); window.__bot = new m.Bot(); });
  await page.click('[data-act="new"]');
  await page.waitForTimeout(300);
  await once('2-starter');

  let fights = 0;
  for (let guard = 0; guard < 600; guard++) {
    const ph = await phase();
    if (ph === 'over') break;
    if (ph === 'starter' || ph === 'shop' || ph === 'relic') {
      if (ph === 'relic') { await page.waitForTimeout(300); await once('6-relic'); }
      const act = await page.evaluate((p) => window.__bot.decide(window.__pw.game.run, p), ph);
      if (act.type === 'starter') await page.click(`[data-starter="${act.index}"]`);
      else if (act.type === 'relic') await page.click(`[data-relic="${act.index}"]`);
      else if (act.type === 'buy') await page.click(`[data-buy="${act.index}"]`);
      else if (act.type === 'equip') await page.click(`[data-slot="${act.index}"]`);
      else if (act.type === 'reroll') await page.click('#rerollBtn');
      else if (act.type === 'swap') { await page.click(`[data-slot="${act.a}"]`); await page.click(`[data-slot="${act.b}"]`); }
      else if (act.type === 'fight') {
        if (fights === 1) { await page.waitForTimeout(700); await once('3-shop'); }
        await page.click('#fightBtn');
        fights += 1;
        const boss = await page.evaluate(() => window.__pw.game.run.isBossRound());
        if (fights === 2 || (boss && !shots.has('5-boss'))) {
          await page.waitForTimeout(boss ? 3200 : 2000);
          await once(boss ? '5-boss' : '4-battle');
        }
        if ((await phase()) === 'battle') await page.click('#skipBtn');
      }
      continue;
    }
    await page.waitForTimeout(100); // result banner, ending
  }
  const state = await page.evaluate(() => { const r = window.__pw.game.run; return { over: r.over, wins: r.wins, victory: r.victory, stage: r.stage, relics: r.relics.length }; });
  await page.waitForTimeout(400);
  await once('7-over');
  console.log(`smoke: ${fights} fights, ${state.wins} wins, stage ${state.stage}, victory ${state.victory}, relics ${state.relics}`);
  check(state.over, 'the bot finishes a whole run by clicking the real interface');
  check(fights >= 3, 'the bot fought at least 3 fights');
  check(await page.isVisible('#modal.on [data-act="new"]'), 'the run end screen offers a new run');
  // small screen still lays out
  await page.setViewportSize({ width: 900, height: 900 });
  await page.click('[data-act="new"]');
  await page.click('[data-starter="0"]');
  await page.waitForTimeout(400);
  await shot('8-narrow');
} catch (e) {
  failures.push(String(e));
  console.log(`FAIL ${e}`);
}
check(errors.length === 0, `no script errors${errors.length ? `: ${errors.join(' | ')}` : ''}`);
await browser.close();
server.close();
if (failures.length) { console.log('SMOKE FAIL'); process.exit(1); }
console.log(`SMOKE PASS (screenshots in ${OUT}/)`);

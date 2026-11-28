// 「今日」の上：今日やること（Claudeが study-inbox の plan/plan.json に書く。アプリは読むだけ）
// plan.json の形
// {v:1, updatedAt, days: {"2026-11-29": {title, note, items: [{id, subject, text, h}]}}, memo: [{title, lines: [""]}]}
// チェックはこの端末だけに残す（GitHubには送らない）
import { $ } from './dom.js';
import { db, ghReady, readJSON } from './store.js';
import { esc, todayKey, weekday, md } from './util.js';

const LS = 'new-plan-v1', LS_CHK = 'new-plan-checks-v1', PATH = 'plan/plan.json';
let plan = null, fetchedAt = 0, checks = {}, memoOpen = false;
try { plan = JSON.parse(localStorage.getItem(LS) || 'null'); } catch (e) {}
try { checks = JSON.parse(localStorage.getItem(LS_CHK) || '{}'); } catch (e) {}
const saveChecks = () => { try { localStorage.setItem(LS_CHK, JSON.stringify(checks)); } catch (e) {} };

// 科目の名前（数学など）から、記録の科目の色を探す
const colorOf = name => { const s = db.study.subjects.find(x => x.name === name); return s ? s.color : '#6b7280'; };
const hText = h => !h ? '' : h < 1 ? `${Math.round(h * 60)}分` : `${+h.toFixed(1)}時間`;

export async function refresh(force) {
  if (!ghReady()) return false;
  if (!force && Date.now() - fetchedAt < 60000) return false;
  try {
    const j = await readJSON(PATH);
    fetchedAt = Date.now();
    const before = JSON.stringify(plan);
    plan = j && typeof j === 'object' ? j : null;
    try { localStorage.setItem(LS, JSON.stringify(plan)); } catch (e) {}
    return JSON.stringify(plan) !== before;
  } catch (e) { return false; }
}

export function render() {
  const box = $('tdPlan'); if (!box) return;
  if (!plan || !plan.days) { box.hidden = true; box.innerHTML = ''; return; }
  const k = todayKey(), day = plan.days[k];
  const items = day && Array.isArray(day.items) ? day.items : [];
  const memo = Array.isArray(plan.memo) ? plan.memo : [];
  if (!items.length && !memo.length) { box.hidden = true; box.innerHTML = ''; return; }
  const c = checks[k] || {}, done = items.filter(it => c[it.id]).length;
  let html = `<div class="chead"><span>今日やること</span>${items.length ? `<span class="num">${done}<small>/ ${items.length}</small></span>` : ''}</div>`;
  if (day && day.title) html += `<p class="plantitle">${esc(md(k))}（${weekday(k)}）${esc(day.title)}</p>`;
  if (items.length) {
    html += `<ul class="plan">${items.map(it => `<li data-done="${!!c[it.id]}"><button type="button" class="pchk" data-pid="${esc(it.id)}" role="checkbox" aria-checked="${!!c[it.id]}" aria-label="${esc(it.text)}"></button>
      <span class="ptx">${it.subject ? `<span class="psj"><i class="dot" style="--c:${colorOf(it.subject)}"></i>${esc(it.subject)}${it.h ? `<small>${hText(+it.h)}</small>` : ''}</span>` : ''}${esc(it.text)}</span></li>`).join('')}</ul>`;
  } else {
    html += `<p class="note">今日の分はまだ入っていません。チャットで「明日やることをアプリに出して」と頼むと、ここに出ます。</p>`;
  }
  if (day && day.note) html += `<p class="note">${esc(day.note)}</p>`;
  if (memo.length) {
    html += `<details class="fold planfold" id="planFold"${memoOpen ? ' open' : ''}><summary>方針のまとめ</summary><div class="planmemo">${memo.map(s => `<div class="pms"><b>${esc(s.title)}</b><ul>${(s.lines || []).map(l => `<li>${esc(l)}</li>`).join('')}</ul></div>`).join('')}</div></details>`;
  }
  box.innerHTML = html; box.hidden = false;
}

export function init() {
  const box = $('tdPlan'); if (!box) return;
  box.addEventListener('click', e => {
    const b = e.target.closest('[data-pid]'); if (!b) return;
    const k = todayKey(), c = checks[k] || (checks[k] = {});
    if (c[b.dataset.pid]) delete c[b.dataset.pid]; else c[b.dataset.pid] = true;
    // 古い日のチェックは2週間で消す
    const keys = Object.keys(checks).sort(); while (keys.length > 14) delete checks[keys.shift()];
    saveChecks(); render();
  });
  box.addEventListener('toggle', e => { if (e.target.id === 'planFold') memoOpen = e.target.open; }, true);
}

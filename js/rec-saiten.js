// 「記録」→ 採点：Claudeの採点結果（study-inbox の saiten/results.json）をまとめて出す
import { $, $$, nav } from './dom.js';
import { db, ui, saveUI, changed, ghReady, readJSON } from './store.js';
import { esc, nowISO, fmtN as fmt, pct } from './util.js';
import { DTAGS, gradedParts, rScore, rMax, rHi, importGrades } from './calc.js';
import * as send from './send.js';

const LS = 'new-saiten-v1';
let results = [], fetchedAt = 0, state = '';
try { results = JSON.parse(localStorage.getItem(LS) || '[]'); } catch (e) {}
const SUBJ = ['数学', '物理', '化学', '英語', '国語'];
const TARGET = {国語: [40, 80], 数学: [65, 120], 英語: [75, 120], 物理: [30, 60], 化学: [35, 60]}; // 目標点と満点（採点基準と同じ）
const byNew = (a, b) => (b.createdAt || '').localeCompare(a.createdAt || '');
const when = iso => { const d = new Date(iso); return isNaN(d) ? '' : `${d.getMonth() + 1}/${d.getDate()}`; };
const mins = sec => sec == null ? '' : `${Math.round(sec / 60)}分`;

// 取りに行く。過去問の答案なら、点数を過去問の記録に入れる
export async function refresh(force) {
  if (!ghReady()) { state = ''; return; }
  if (!force && Date.now() - fetchedAt < 60000) return;
  state = '読み込み中…'; if (!$('rec-saiten').hidden) renderStatus();
  try {
    const j = await readJSON('saiten/results.json');
    results = (j && Array.isArray(j.results)) ? j.results : [];
    fetchedAt = Date.now(); state = '';
    try { localStorage.setItem(LS, JSON.stringify(results)); } catch (e) {}
    if (importGrades(db.scores, results, nowISO(), r => 'g-' + r.id)) changed('scores');
    await send.refreshCount();
  } catch (e) { state = '読み込めませんでした。電波を確認してください。'; }
  if (!$('rec-saiten').hidden) render();
}

function renderStatus() {
  const w = send.gradeWaiting();
  $('saStatus').innerHTML = `<div class="chead"><span>Claudeの採点</span><span class="num">${results.length}<small>件</small></span></div>
    <p class="note">${w ? `<b class="warnt">採点待ちが${w}件あります。</b>チャットで「採点して」と頼むと、ここに結果が出ます。` : results.length ? '答案を送って、チャットで「採点して」と頼むと、ここに足されます。' : 'まだ採点がありません。「送る」→「採点してほしい」で答案の写真を送り、チャットで「採点して」と頼むと、ここに結果がまとまります。'}</p>
    <div class="tools"><button type="button" class="tool fill" data-sa="send">答案を送る</button><button type="button" class="tool" data-sa="reload">最新にする</button><span class="note">${esc(state)}</span></div>`;
}
function tagsHTML(rows) {
  const acc = new Map(DTAGS.map(t => [t, {n: 0, pts: 0}]));
  rows.forEach(r => (r.deductions || []).forEach(d => { const a = acc.get(d.tag); if (a) { a.n++; a.pts += +d.pts || 0; } }));
  const list = [...acc.entries()].filter(([, a]) => a.n).sort((x, y) => y[1].pts - x[1].pts || y[1].n - x[1].n);
  if (!list.length) return '';
  const top = Math.max(...list.map(([, a]) => a.pts), 1);
  return `<div class="chead"><span>どこで点を落としているか</span></div>
    <ul class="plist">${list.map(([t, a], i) => `<li${i === 0 ? ' class="low"' : ''}><span class="pn">${t}</span><span class="pt"><i style="--r:${a.pts * 100 / top}%"></i></span><span class="pv">−${fmt(a.pts)}点<small>${a.n}回</small></span></li>`).join('')}</ul>
    <p class="note">${rows.length}件の採点で引かれた点を、原因ごとに足したものです。赤がいちばん大きい原因。</p>`;
}
function trendHTML(rows, subject) {
  const xs = rows.filter(r => rMax(r) > 0).slice().sort((a, b) => (a.createdAt || '').localeCompare(b.createdAt || ''));
  if (!xs.length) return '';
  const head = `<div class="chead"><span>得点率の推移${subject ? `（${subject}）` : ''}</span><span class="num">直近 ${fmt(pct(rScore(xs[xs.length - 1]), rMax(xs[xs.length - 1])))}<small>%</small></span></div>`;
  const W = 340, H = 170, L = 34, R = 10, T = 14, B = 28;
  const pts = xs.map(r => pct(rScore(r), rMax(r)));
  const tg = subject && TARGET[subject] ? pct(TARGET[subject][0], TARGET[subject][1]) : null;
  const x = i => pts.length === 1 ? L + (W - L - R) / 2 : L + i * (W - L - R) / (pts.length - 1), y = v => T + (100 - v) * (H - T - B) / 100;
  const grid = [0, 25, 50, 75, 100].map(v => `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" class="g"/><text x="${L - 6}" y="${y(v) + 4}" class="ax" text-anchor="end">${v}</text>`).join('');
  const line = pts.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
  const step = Math.max(1, Math.ceil(pts.length / 6));
  const labels = xs.map((r, i) => (i % step === 0 || i === xs.length - 1) ? `<text x="${x(i).toFixed(1)}" y="${H - B + 16}" class="ax" text-anchor="${xs.length > 1 && i === xs.length - 1 ? 'end' : xs.length > 1 && i === 0 ? 'start' : 'middle'}">${when(r.createdAt)}</text>` : '').join('');
  const tl = tg != null ? `<line x1="${L}" x2="${W - R}" y1="${y(tg)}" y2="${y(tg)}" class="tgt"/><text x="${W - R}" y="${y(tg) - 5}" class="tgtl" text-anchor="end">目標 ${TARGET[subject][0]}/${TARGET[subject][1]}</text>` : '';
  return head + `<svg viewBox="0 0 ${W} ${H}" class="chart" role="img" aria-label="採点の得点率の推移">${grid}<path d="${line}" class="ln"/>${tl}${pts.map((v, i) => `<circle cx="${x(i).toFixed(1)}" cy="${y(v).toFixed(1)}" r="${i === pts.length - 1 ? 4.5 : 3}" class="${tg != null && v >= tg ? 'pt ok' : 'pt'}"/>`).join('')}${labels}</svg>
    <p class="note">縦軸は、採点した設問の満点に対する％（厳しめに付けた点）。横は答案を送った日。</p>`;
}
function resultHTML(r) {
  const sc = rScore(r), mx = rMax(r), hi = rHi(r), held = (r.parts || []).length - gradedParts(r).length;
  const imported = r.exam && db.scores.attempts.some(a => !a.deleted && (a.grades || []).includes(r.id));
  const ded = r.deductions || [];
  return `<li class="att"><details class="adetail">
    <summary><span class="atop"><span class="asub"><span class="tag">${esc(r.subject || '')}</span>${esc(r.source || '出典なし')}</span><span class="ascore">${fmt(sc)}<small>/ ${fmt(mx)}${hi > sc ? `（〜${fmt(hi)}）` : ''}</small></span></span>
      <span class="ameta">${when(r.createdAt)}${r.minutes ? `・${r.minutes}分` : ''}${ded.length ? `・減点 ${ded.length}か所` : ''}${held ? `・保留 ${held}` : ''}</span></summary>
    <table class="ptable"><tbody>${(r.parts || []).map(p => `<tr><th>${esc(p.name)}</th><td>${p.score == null ? '保留' : fmt(p.score)}</td><td>/ ${fmt(p.max)}</td><td class="na">${p.hi != null && p.hi > p.score ? `〜${fmt(p.hi)}` : ''}</td></tr>`).join('')}</tbody></table>
    ${ded.length ? `<ul class="deds">${ded.map(d => `<li><span class="tag ${d.pts ? 'warn' : 'muted'}">${esc(d.tag)}</span><b>${esc(d.part)}${d.where ? esc(d.where) : ''}　${d.pts ? '−' + fmt(d.pts) : '指摘のみ'}</b><span>${esc(d.why || '')}</span></li>`).join('')}</ul>` : ''}
    ${(r.next || []).length ? `<div class="nextbox"><span class="flabel">次に気をつけること</span><ol>${r.next.map(n => `<li>${esc(n)}</li>`).join('')}</ol></div>` : ''}
    ${(r.holds || []).length ? `<p class="note">保留：${r.holds.map(esc).join(' / ')}</p>` : ''}
    ${r.comment ? `<p class="amemo">${esc(r.comment)}</p>` : ''}
    <p class="note">配点の根拠：${esc(r.basis || '－')}／照合した解答：${esc(r.checkedAgainst || '－')}${imported ? '／過去問の記録に入れてあります' : r.exam ? '／大問の名前が配点の設定と合わないので、過去問の記録には入れていません' : ''}</p>
  </details></li>`;
}
export function render() {
  renderStatus();
  const has = results.length > 0;
  const subs = SUBJ.filter(s => results.some(r => r.subject === s));
  if (ui.saSubj && !subs.includes(ui.saSubj)) ui.saSubj = '';
  const rows = results.filter(r => !ui.saSubj || r.subject === ui.saSubj).sort(byNew);
  // 次に気をつけること：新しい採点から3件ぶん
  const nx = []; rows.slice(0, 3).forEach(r => (r.next || []).forEach(t => { if (!nx.some(x => x.t === t)) nx.push({t, s: r.subject}); }));
  $('saNext').hidden = !nx.length;
  $('saNext').innerHTML = nx.length ? `<div class="chead"><span>次の答案で気をつけること</span></div><ol class="nextlist">${nx.slice(0, 6).map(x => `<li><span class="tag muted">${esc(x.s || '')}</span>${esc(x.t)}</li>`).join('')}</ol><p class="note">新しい採点3件から。解く前にここを読む。</p>` : '';
  $('saFilter').hidden = subs.length < 2;
  $('saFilter').innerHTML = [`<button type="button" class="chip" role="radio" aria-checked="${!ui.saSubj}" data-sasubj="">全部</button>`, ...subs.map(s => `<button type="button" class="chip" role="radio" aria-checked="${ui.saSubj === s}" data-sasubj="${s}">${s}</button>`)].join('');
  const tg = tagsHTML(rows); $('saTags').innerHTML = tg; $('saTags').hidden = !tg;
  const one = ui.saSubj || (subs.length === 1 ? subs[0] : '');
  const tr = trendHTML(rows, one); $('saTrend').innerHTML = tr; $('saTrend').hidden = !tr;
  $('saListCard').hidden = !has;
  $('saList').innerHTML = `<ol class="atts">${rows.map(resultHTML).join('')}</ol>`;
  refresh(false);
}
export function init() {
  $('saStatus').addEventListener('click', e => {
    const b = e.target.closest('[data-sa]'); if (!b) return;
    if (b.dataset.sa === 'send') { send.openGrade(); nav.goto('send'); }
    if (b.dataset.sa === 'reload') refresh(true);
  });
  $('saFilter').addEventListener('click', e => { const b = e.target.closest('[data-sasubj]'); if (!b) return; ui.saSubj = b.dataset.sasubj; saveUI(); render(); });
}

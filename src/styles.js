// SPDX-FileCopyrightText: Malte Janduda
// SPDX-License-Identifier: Apache-2.0

// The look of the plugin's views, on Thatch's theme variables (the frame
// gets them from the window, light or dark). Put into the frame's page as
// a style element: no request, no flash of unstyled content.

export const CSS = `
:root { --g-gap: 12px; --g-r: var(--radius, 10px); --g-rs: var(--radius-sm, 6px);
  --g-line: var(--border-soft, #dde2e9); --g-sub: color-mix(in srgb, var(--panel2, #f0f2f6) 55%, transparent); }
.g { display: grid; gap: var(--g-gap); color: var(--text); }
.g * { box-sizing: border-box; }
.g-row { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; min-width: 0; }
.g-spread { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
.g-muted { color: var(--muted); }
.g-faint { color: var(--faint); }
.g-small { font-size: 12px; }
.g-tiny { font-size: 11px; letter-spacing: .02em; }
.g-mono { font-family: var(--mono); font-size: 12px; font-variant-ligatures: none; }
.g-num { font-variant-numeric: tabular-nums; }
.g-label { font-size: 11px; font-weight: 600; letter-spacing: .06em; text-transform: uppercase; color: var(--muted); }
.g-h { font-size: 13px; font-weight: 600; margin: 0; }
.g-ellipsis { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; min-width: 0; }

.g-dot { width: 8px; height: 8px; border-radius: 50%; flex: none; background: var(--faint); display: inline-block; }
.g-dot.good { background: var(--ok); box-shadow: 0 0 0 3px color-mix(in srgb, var(--ok) 18%, transparent); }
.g-dot.bad { background: var(--danger); box-shadow: 0 0 0 3px color-mix(in srgb, var(--danger) 18%, transparent); }
.g-dot.warn { background: var(--warn); box-shadow: 0 0 0 3px color-mix(in srgb, var(--warn) 18%, transparent); }
.g-dot.wait { background: var(--accent); box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 18%, transparent); animation: g-pulse 1.6s ease-in-out infinite; }
.g-dot.sleep { background: var(--sleep); }
.g-dot.off { background: var(--g-line); }
@keyframes g-pulse { 50% { opacity: .45; } }

.g-chip { display: inline-flex; align-items: center; gap: 5px; height: 20px; padding: 0 8px; border-radius: 999px; font-size: 11.5px; line-height: 1;
  border: 1px solid var(--g-line); color: var(--muted); background: var(--panel); white-space: nowrap; }
.g-chip.good { color: var(--ok); border-color: color-mix(in srgb, var(--ok) 35%, transparent); background: color-mix(in srgb, var(--ok) 8%, transparent); }
.g-chip.bad { color: var(--danger); border-color: color-mix(in srgb, var(--danger) 35%, transparent); background: color-mix(in srgb, var(--danger) 8%, transparent); }
.g-chip.warn { color: var(--warn); border-color: color-mix(in srgb, var(--warn) 40%, transparent); background: color-mix(in srgb, var(--warn) 9%, transparent); }
.g-chip.wait { color: var(--accent); border-color: color-mix(in srgb, var(--accent) 35%, transparent); background: color-mix(in srgb, var(--accent) 8%, transparent); }
.g-chip.sleep { color: var(--sleep); border-color: color-mix(in srgb, var(--sleep) 35%, transparent); background: color-mix(in srgb, var(--sleep) 8%, transparent); }
.g-chip.mono { font-family: var(--mono); font-size: 11px; }

.g-facts { display: grid; grid-template-columns: repeat(auto-fill, minmax(190px, 1fr)); gap: 14px 20px; margin: 0; }
.g-fact { display: grid; gap: 3px; min-width: 0; align-content: start; }
.g-fact dt { font-size: 11.5px; color: var(--muted); }
.g-fact dd { margin: 0; font-size: 13px; font-weight: 500; min-width: 0; line-height: 1.5; }
.g-fact dd .g-mono { font-weight: 400; font-size: 12.5px; }
.g-zones { display: flex; flex-wrap: wrap; gap: 2px 10px; }
.g-zones > * { white-space: nowrap; }

.g-tiles { display: grid; grid-template-columns: repeat(auto-fit, minmax(118px, 1fr)); gap: 8px; }
.g-tile { border: 1px solid var(--g-line); border-radius: var(--g-rs); padding: 10px 11px; display: grid; gap: 6px; background: var(--panel); min-width: 0; }
.g-tile.bad { border-color: color-mix(in srgb, var(--danger) 45%, transparent); background: color-mix(in srgb, var(--danger) 5%, var(--panel)); }
.g-tile.warn { border-color: color-mix(in srgb, var(--warn) 45%, transparent); }
.g-tile.wait { border-color: color-mix(in srgb, var(--accent) 40%, transparent); }
.g-tile .g-short { font-family: var(--mono); font-size: 11px; color: var(--faint); margin-left: auto; }
.g-tile p { font-size: 11.5px; color: var(--muted); line-height: 1.4; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }

.g-list { display: grid; border: 1px solid var(--g-line); border-radius: var(--g-rs); overflow: hidden; }
.g-li { display: flex; align-items: center; gap: 10px; padding: 8px 11px; min-width: 0; }
.g-li + .g-li { border-top: 1px solid var(--g-line); }
.g-li.clickable { cursor: pointer; }
.g-li.clickable:hover { background: var(--g-sub); }
.g-li .g-grow { flex: 1; min-width: 0; }

.g-bar { height: 6px; border-radius: 3px; background: var(--panel2); overflow: hidden; position: relative; }
.g-bar > i { position: absolute; inset: 0 auto 0 0; border-radius: 3px; background: var(--accent); transition: width .4s ease; }
.g-bar.good > i { background: var(--ok); } .g-bar.bad > i { background: var(--danger); } .g-bar.warn > i { background: var(--warn); } .g-bar.sleep > i { background: var(--sleep); }
.g-bar.wait > i { background: linear-gradient(90deg, var(--accent), color-mix(in srgb, var(--accent) 55%, white)); }

.g-op { display: grid; gap: 8px; }
.g-op-head { display: flex; align-items: baseline; gap: 10px; }
.g-op-big { font-size: 20px; font-weight: 600; font-variant-numeric: tabular-nums; letter-spacing: -.01em; }
.g-err { border: 1px solid color-mix(in srgb, var(--danger) 35%, transparent); background: color-mix(in srgb, var(--danger) 5%, var(--panel)); border-radius: var(--g-rs); padding: 10px 12px; display: grid; gap: 6px; }
.g-err pre { white-space: pre-wrap; word-break: break-word; max-height: 160px; overflow: auto; background: transparent; border: 0; padding: 0; margin: 0; font-size: 11.5px; color: var(--text); }
.g-note { border-radius: var(--g-rs); padding: 9px 11px; background: var(--g-sub); border: 1px solid var(--g-line); font-size: 12px; color: var(--muted); }
.g-note b { color: var(--text); font-weight: 600; }

.g-cards { display: grid; grid-template-columns: repeat(auto-fill, minmax(300px, 1fr)); gap: var(--g-gap); }
.g-card { border: 1px solid var(--g-line); border-radius: var(--g-r); padding: 14px; display: grid; gap: 12px; background: var(--panel); align-content: start; min-width: 0; }
.g-card-head { display: flex; align-items: center; gap: 8px; }
.g-card-head .g-h { font-family: var(--mono); font-size: 13px; }
.g-kv { display: grid; grid-template-columns: max-content 1fr; gap: 6px 14px; margin: 0; font-size: 12.5px; }
.g-kv dt { color: var(--muted); }
.g-kv dd { margin: 0; min-width: 0; overflow-wrap: anywhere; }

.g-scale { display: grid; gap: 5px; }
.g-scale-track { position: relative; height: 8px; border-radius: 4px; background: var(--panel2); }
.g-scale-range { position: absolute; top: 0; bottom: 0; border-radius: 4px; background: color-mix(in srgb, var(--accent) 30%, transparent); border: 1px solid color-mix(in srgb, var(--accent) 55%, transparent); }
.g-scale-min { position: absolute; top: -2px; bottom: -2px; width: 2px; background: var(--accent); border-radius: 1px; }

.g-table { width: 100%; border-collapse: collapse; font-size: 12.5px; }
.g-table th { text-align: left; font-weight: 500; color: var(--muted); font-size: 11.5px; padding: 6px 10px; border-bottom: 1px solid var(--g-line); white-space: nowrap; }
.g-table td { padding: 7px 10px; border-bottom: 1px solid var(--g-line); vertical-align: top; }
.g-table tr:last-child td { border-bottom: 0; }
.g-table tr.clickable { cursor: pointer; }
.g-table tr.clickable:hover td { background: var(--g-sub); }
.g-tablebox { border: 1px solid var(--g-line); border-radius: var(--g-rs); overflow: auto; }

.g-when { display: grid; grid-template-columns: 64px 1fr; gap: 0 12px; }
.g-when-t { text-align: right; font-variant-numeric: tabular-nums; color: var(--muted); font-size: 12px; padding-top: 5px; }
.g-day { font-size: 11px; font-weight: 600; letter-spacing: .06em; text-transform: uppercase; color: var(--faint); padding: 8px 0 4px; grid-column: 1 / -1; }

.g-btn { font: inherit; font-size: 12.5px; height: 28px; display: inline-flex; align-items: center; gap: 6px; padding: 0 11px; border-radius: var(--g-rs);
  border: 1px solid var(--border); background: var(--panel); color: var(--text); cursor: pointer; }
.g-btn:hover:not(:disabled) { border-color: var(--accent); }
.g-btn.primary { background: var(--accent); border-color: var(--accent); color: var(--accent-ink, #fff); }
.g-btn:disabled { opacity: .55; cursor: not-allowed; }
.g-secret { font-family: var(--mono); font-size: 11.5px; white-space: pre; max-height: 220px; overflow: auto; background: var(--panel2); border: 1px solid var(--g-line); border-radius: var(--g-rs); padding: 10px; margin: 0; }
.g-empty { padding: 18px; text-align: center; color: var(--muted); font-size: 12.5px; border: 1px dashed var(--g-line); border-radius: var(--g-rs); }
.g-sep { height: 1px; background: var(--g-line); margin: 2px 0; }
.g-grid2 { display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: var(--g-gap); }
.g-section { display: grid; gap: 8px; }
.g-check { display: inline-flex; align-items: center; gap: 6px; font-size: 12.5px; }
.g-check .yes { color: var(--ok); } .g-check .no { color: var(--faint); }
.g-link { color: var(--accent); cursor: pointer; text-decoration: none; }
.g-link:hover { text-decoration: underline; }
`;

// useStyles puts the plugin's style into the frame's page, once.
export function useStyles(doc = document) {
  if (doc.getElementById('g-style')) return;
  const s = doc.createElement('style');
  s.id = 'g-style';
  s.textContent = CSS;
  doc.head.append(s);
}

// h makes an element: h('div.g-row', { title }, child, …). Children are
// nodes, text, or arrays of them; null and false are left out. Never
// HTML: text is text.
export function h(spec, attrs, ...kids) {
  const [tag, ...cls] = String(spec).split('.');
  const e = document.createElement(tag || 'div');
  if (cls.length) e.className = cls.join(' ');
  let children = kids;
  if (attrs == null || typeof attrs !== 'object' || attrs instanceof Node || Array.isArray(attrs)) children = [attrs, ...kids];
  else {
    for (const [k, v] of Object.entries(attrs)) {
      if (v == null || v === false) continue;
      if (k === 'class') e.className = [e.className, v].filter(Boolean).join(' ');
      else if (k === 'style' && typeof v === 'object') Object.assign(e.style, v);
      else if (k.startsWith('on') && typeof v === 'function') e.addEventListener(k.slice(2), v);
      else e.setAttribute(k, v === true ? '' : String(v));
    }
  }
  const add = (c) => {
    if (c == null || c === false) return;
    if (Array.isArray(c)) c.forEach(add);
    else e.append(c instanceof Node ? c : document.createTextNode(String(c)));
  };
  children.forEach(add);
  return e;
}

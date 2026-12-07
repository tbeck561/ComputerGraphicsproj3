// ui.js — tiny helpers that build labeled controls bound to a state object.
// Each control writes straight into obj[key]; the render loop reads the state
// every frame, so nothing else needs to be "wired up".

export function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') node.className = v;
    else if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
    else node.setAttribute(k, v);
  }
  for (const c of children) node.append(c);
  return node;
}

export function group(parent, title, open = true) {
  const d = el('details', { class: 'group' });
  d.open = open;
  d.append(el('summary', {}, title));
  parent.append(d);
  return d;
}

export function note(parent, html) {
  const p = el('p', { class: 'note' });
  p.innerHTML = html;
  parent.append(p);
  return p;
}

export function slider(parent, label, obj, key, min, max, step, onInput) {
  const out = el('span', { class: 'val' });
  const input = el('input', { type: 'range', min, max, step });
  input.value = obj[key];
  const show = () => { out.textContent = (+obj[key]).toFixed(step < 1 ? 2 : 0); };
  input.addEventListener('input', () => { obj[key] = +input.value; show(); onInput && onInput(); });
  show();
  const row = el('label', { class: 'row' }, el('span', { class: 'lbl' }, label), input, out);
  parent.append(row);
  // let code update the slider (e.g. presets)
  row.refresh = () => { input.value = obj[key]; show(); };
  return row;
}

export function color(parent, label, obj, key) {
  const input = el('input', { type: 'color' });
  input.value = obj[key];
  input.addEventListener('input', () => { obj[key] = input.value; });
  const row = el('label', { class: 'row' }, el('span', { class: 'lbl' }, label), input);
  parent.append(row);
  row.refresh = () => { input.value = obj[key]; };
  return row;
}

export function check(parent, label, obj, key, onChange) {
  const input = el('input', { type: 'checkbox' });
  input.checked = obj[key];
  input.addEventListener('change', () => { obj[key] = input.checked; onChange && onChange(); });
  const row = el('label', { class: 'row check' }, input, el('span', {}, label));
  parent.append(row);
  row.refresh = () => { input.checked = obj[key]; };
  return row;
}

export function select(parent, label, obj, key, options, onChange) {
  const s = el('select');
  for (const [value, text] of options) s.append(el('option', { value }, text));
  s.value = obj[key];
  s.addEventListener('change', () => {
    obj[key] = isNaN(+s.value) || s.value === '' ? s.value : +s.value;
    onChange && onChange();
  });
  const row = el('label', { class: 'row' }, el('span', { class: 'lbl' }, label), s);
  parent.append(row);
  row.refresh = () => { s.value = obj[key]; };
  return row;
}

export function button(parent, text, onClick, cls = '') {
  const b = el('button', { type: 'button', class: cls, onclick: onClick }, text);
  parent.append(b);
  return b;
}

export function hexToRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255];
}

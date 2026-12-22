/** Tiny DOM helpers. No framework: the HUD updates every frame and only touches what changed. */
type Kid = Node | string | number | null | undefined | false | Kid[];
type Props = Record<string, unknown> & { class?: string; on?: Record<string, (e: never) => void>; style?: string; html?: string };
export const h = <K extends keyof HTMLElementTagNameMap>(tag: K, props?: Props | null, ...kids: Kid[]): HTMLElementTagNameMap[K] => {
  const e = document.createElement(tag);
  if (props) for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'on') for (const [n, f] of Object.entries(v as Record<string, EventListener>)) e.addEventListener(n, f);
    else if (k === 'html') e.innerHTML = v as string; else if (k in e && !['style', 'list', 'type', 'role'].includes(k) && !k.includes('-') && k !== 'class') (e as unknown as Record<string, unknown>)[k] = v; else e.setAttribute(k, v === true ? '' : String(v));
  }
  add(e, kids); return e;
};
const add = (e: Node, kids: Kid[]): void => { for (const k of kids) { if (k === null || k === undefined || k === false) continue; if (Array.isArray(k)) add(e, k); else e.appendChild(k instanceof Node ? k : document.createTextNode(String(k))); } };
/** write only when changed */
export const text = (e: HTMLElement, s: string): void => { if (e.textContent !== s) e.textContent = s; };
const vars = new WeakMap<HTMLElement, Map<string, string>>();
export const cvar = (e: HTMLElement, k: string, v: string | number): void => { let m = vars.get(e); if (!m) vars.set(e, (m = new Map())); const s = String(v); if (m.get(k) !== s) { m.set(k, s); e.style.setProperty(k, s); } };
export const cls = (e: HTMLElement, c: string, on: boolean): void => { if (e.classList.contains(c) !== on) e.classList.toggle(c, on); };
export const clock = (s: number): string => { const n = Math.max(0, Math.ceil(s)); return `${Math.floor(n / 60)}:${String(n % 60).padStart(2, '0')}`; };
export const hex = (c: number): string => '#' + c.toString(16).padStart(6, '0');
export const int = (n: number): string => Math.round(n).toLocaleString('en-US');

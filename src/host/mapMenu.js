// The map menu at the top left of the lobby: a button with the name of the map that's on, and under it
// a list with a picture of each.

const CHEVRON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 9l7 7 7-7"/></svg>';

const stripes = (colors) =>
  `linear-gradient(135deg, ${colors.map((c, i) => `${c} ${(i * 100) / colors.length}% ${((i + 1) * 100) / colors.length}%`).join(', ')})`;

export function mapMenu(worlds) {
  return `
    <div class="map-menu">
      <button class="map-now" aria-haspopup="listbox" aria-expanded="false" title="Byt bana"><i></i><span><small>Bana</small><b></b></span>${CHEVRON}</button>
      <div class="map-list" role="listbox" aria-label="Bana" hidden>
        ${worlds
          .map(
            (w) => `<button role="option" data-world="${w.id}">
              <i style="background-image:url('${w.picture}'),${stripes(w.colors)}"></i><span><b>${w.name}</b><small>${w.blurb}</small></span></button>`,
          )
          .join('')}
      </div>
    </div>`;
}

/** Make the menu in this panel work; onPick(id) when a map is chosen. */
export function wireMapMenu(panel, onPick) {
  const menu = panel.querySelector('.map-menu');
  if (!menu) return;
  const now = menu.querySelector('.map-now');
  const list = menu.querySelector('.map-list');
  const maps = [...list.querySelectorAll('button')];
  const outside = (e) => !menu.contains(e.target) && show(false);
  const escape = (e) => e.key === 'Escape' && show(false, menu.contains(document.activeElement));
  /** byKey: the keyboard is in charge, so the focus goes along. */
  const show = (open, byKey = false) => {
    list.hidden = !open;
    now.setAttribute('aria-expanded', open);
    const listen = open ? addEventListener : removeEventListener;
    listen('pointerdown', outside);
    listen('keydown', escape);
    if (byKey) (open ? maps.find((b) => b.matches('.on')) || maps[0] : now).focus();
  };
  now.onclick = (e) => show(list.hidden, !e.detail);
  list.onclick = (e) => {
    const pick = e.target.closest('button');
    if (!pick) return;
    show(false, !e.detail);
    onPick(pick.dataset.world);
  };
  menu.onkeydown = (e) => {
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (!step) return;
    e.preventDefault();
    if (list.hidden) return show(true, true);
    const at = Math.max(maps.indexOf(document.activeElement), step < 0 ? 0 : -1);
    maps[(at + step + maps.length) % maps.length].focus();
  };
}

/** Which map is on, and whether it's still being built (nothing else can be picked meanwhile). */
export function markMap(panel, worlds, id, loading) {
  const now = panel.querySelector('.map-now');
  const world = worlds.find((w) => w.id === id);
  if (!now || !world) return;
  now.querySelector('i').style.backgroundImage = stripes(world.colors);
  now.querySelector('b').textContent = world.name;
  now.classList.toggle('loading', !!loading);
  now.disabled = !!loading;
  for (const b of panel.querySelectorAll('.map-list button')) {
    b.classList.toggle('on', b.dataset.world === id);
    b.setAttribute('aria-selected', b.dataset.world === id);
  }
}

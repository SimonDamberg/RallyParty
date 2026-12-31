// A picture of each minigame, for the grid they are chosen from (see ../chooser.js).
import { MINIGAMES } from './index.js';

/** The address of the picture of minigame `id`. */
export const pictureOf = (id) => new URL(`./pictures/${id}.webp`, import.meta.url).href;

let loaded = null;

/** Fetch them all ahead of time, and keep them. */
export function loadPictures() {
  loaded ||= MINIGAMES.map((def) => Object.assign(new Image(), { src: pictureOf(def.id) }));
}

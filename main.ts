// Lantern Coast Courier — handed in for make.fun's best-flight-game bounty.
//
// The game is the static site in game/ (plain HTML/CSS/ES modules, every
// picture and sound drawn from code, no network, no build step). This
// program is the hand-in step the grader runs (Node 22+, standard library
// only): it copies game/ and screenshots/ to the output directory and
// writes dossier.json there with the vendored make.fun library, so the
// judge reads a summary of exactly the files that were submitted.
//
// Play it locally:  node serve.ts   then open http://localhost:8080
// Hand it in:       mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) {
  cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });
}

// Caps mirror the kit starter's dossier limits: at most 4 screenshots of
// 256 KiB each, a bounded game tree, and a text budget for the summary.
writeFileSync(
  join(out, 'dossier.json'),
  buildDossier(out, {
    text_max_bytes: 163840,
    screenshots: { max: 4, max_bytes: 262144 },
    game_max_files: 993,
    game_max_bytes: 50331648,
    game_path_max_bytes: 1000,
  }),
);
console.log('Lantern Coast Courier: game/, screenshots/ and dossier.json written to', out);

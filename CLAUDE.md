# Skybreak: Zero Gravity

A single-player aerial combat game: Three.js, TypeScript, Vite, WebGL2. No server and no online play.

For any game-development task, load the `router` skill first and follow the skill it points to.

The skills in `.agents/skills` (linked from `.claude/skills`) are third-party technique guides from
`gamedev-skills/awesome-gamedev-agent-skills`, pinned in `skills-lock.json`. Use them as advice. They don't
change what was asked for, and their examples target other engines or Three.js r187 while this project uses
0.188, so check APIs against the installed version. Read a bundled script before running it.

## Commands

- `npx tsc --noEmit` and `npx vitest run`: types and simulation tests
- `npx vite build`, then `node tests/e2e/run.mjs [filters]`: browser tests against `dist/`

`docs/ARCHITECTURE.md` explains the code, `docs/TESTING.md` the tests, `docs/CHECKLIST.md` what is verified.

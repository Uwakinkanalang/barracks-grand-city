# Continue here

A short guide for picking up this project later, in a new chat or with another Claude account. Open the project, then ask Claude to read this file first.

## What this is

BARRACKS: GRAND CITY is an online open-world game in the browser, set in a Metro Manila of its own. Three.js, TypeScript and Vite on the page, a Node server with WebSockets behind it. README.md explains the features and the folders, docs/ACCOUNTS.md the accounts, Bcash, admins and heroes.

- **Code:** the private GitHub repository `Uwakinkanalang/barracks-grand-city`. Work happens on the branch `metro-manila`.
- **Public game:** https://barracks-grand-city-production.up.railway.app, on Railway. Whatever is pushed to `main` goes live by itself.
- **Players' accounts** are kept on Railway's own disk, not in the code. An update does not touch them.

## Running and testing

1. `npm install`, once.
2. `npm run build`, then `node server/server.mjs --port 5179 --owner`. The game is then at http://localhost:5179, and whoever plays on that computer is admin.
3. `npx vitest run` for the tests and `npx tsc --noEmit` for the types. Both must be clean before anything goes live. A few slow tests can run out of time when everything runs at once; run those files again on their own.

## Publishing

1. Ask the owner first, every time.
2. Commit on `metro-manila`, then `git push origin metro-manila:main`.
3. Wait until `/status` of the public game shows the new build, then open the page.

Settings on Railway, such as `ADMINS`, are only changed after the owner says yes. Never put passwords or keys in the code.

## Rules that were agreed

- Heroes, costumes, shops and brands in the game are original. Characters that belong to others (Superman, Goku, Spider-Man, 2B and so on) are not rebuilt here.
- Powers, money, damage and permissions are decided by the server, never by the page.
- Write the test first, keep the style of the code around it, and explain things in plain words.
- No sexual content.

## Not finished yet

**Skateboard and skate park** (asked for, not started)
- A large park in the middle block of Quezon City: column 1, row 1 in `src/world/citymap.ts`, around x -225, z -180.
- Use one height function for both the drawing and the solid ground. `src/world/court.ts`, `src/world/plaza.ts` and `src/world/plazaMesh.ts` are good examples, and so is `ramp()` in `src/world/cityMesh.ts`.
- Keep the order of random numbers in `citymap.ts`, or the whole city changes. Add new things after the city is made.
- Afterwards bake the server's ground again: `BAKE=1 npx vitest run tests/ground.test.ts`.
- The skateboard itself is best made as its own way of moving, for example `src/game/skate.ts`, with ollies, grinds and a pose that other players see.

**Siklab, the energy fighter** (half done, hidden from everybody)
- He is under `drafts` in `src/game/heroes.json`. His seven forms and his two moves, gathering energy and the comet rush, work and are tested (`tests/siklab.test.ts`, `tests/powers.test.ts`).
- Missing: his outfit. Midnight cloth, a star lantern (parol) on his chest, and hair that sweeps back like the tail of a comet. That means new pieces in `tools/heroes.py`, their names in `src/render/people.ts` and `characters.ts`, and cloth pattern 18 in `src/render/herocloth.ts`.
- Once he looks right, move him from `drafts` to `heroes`.

**Mods page** (paused)
- Each player adds a 3D model on their own device and only they see it. The first part is in a git stash on the owner's computer only, not on GitHub.

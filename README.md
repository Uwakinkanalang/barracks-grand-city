# BARRACKS: GRAND CITY

An original open-world action sandbox that runs in the browser. Explore Grand City, drive, take jobs, dodge the police and turn an abandoned barracks into a business empire.

The city, characters, vehicles, missions, artwork, sound and music were all made for this game. Everything is generated in code, so there are no downloaded models, textures or audio files.

## Run it

```
npm install
npm run dev
```

The development server opens on http://localhost:5181 and uses the city of a game server on port 5179, so keep `npm run online` running beside it.

| Command | What it does |
|---|---|
| `npm run dev` | Development server |
| `npm run build` | Type-check and build to `dist/` |
| `npm run online` | Serve the build and host an online city on http://localhost:5179 |
| `npm run preview` | Serve the build on http://localhost:5180, without online play |
| `npm test` | Run the automated tests |

## Everyone plays together

There is no solo mode: pressing Play always joins a shared city. Build once with `npm run build`, then start the game server:

```
npm run online              only this computer can join
npm run online -- --lan     people on the same Wi-Fi or network can join too
```

With `--lan`, the window prints the address to give your friends. They open it in a browser, make a character, pick a name and press **Hit the streets**. Windows may ask once whether to let Node through the firewall. Only use `--lan` on a network you trust: there are no accounts or passwords, and anyone who can reach the address can join.

Up to 32 players share one city: each other, their vehicles, homes, businesses, staff, chat and the time of day. Traffic, pedestrians, police and missions stay separate for each player, and players cannot hurt each other. Each player's money and progress are saved in their own browser, so the server trusts what a player says they own. Homes, jobs and unpaid wages are remembered in `server/data`.

### Host it on the internet

Any host that runs Node 22 or newer works. It needs these settings:

| Setting | Value |
|---|---|
| Build | `npm ci`, then `npm run build` |
| Start | `npm start` |
| Port | The host sets `PORT` |
| Storage | A small permanent folder, with `DATA_DIR` set to its path. Without one, homes, jobs and unpaid wages are forgotten at every update |
| Health check | `/status` |
| Copies | Exactly one. Players on different copies would not see each other |

`npm start` trusts the visitor address the host reports, so use it only behind a host's own front door. For your home network, use `npm run online -- --lan`.

Anyone with the link can join. Up to 40 connections are allowed from one internet address, enough for a full internet cafe. Names and chat are not filtered.

## City life

- **Homes.** Five places to buy, from a $1,200 room to a $260,000 penthouse, shown as houses on the map. Sleep, change clothes, repaint, sit down, and choose who may visit. Several players can own a place at the same address, and each gets their own.
- **Iron Tide Gym.** Buy a pass at the desk, then press E inside the band to train. Power makes punches harder, stamina lets you sprint for longer and toughness makes hits hurt less. Six good sets a day.
- **Jobs.** Press T at any business to work a shift: cook noodles, fix arcade machines, tend bar, wash cars or drive a cab. Foundry Freight pays by the crate. Working in your own business, you keep everything.
- **Hiring.** Open a business you own to hire players, set their cut from 50 to 80 percent, and see what each has earned you. Your share is kept for you while you are away. Each level adds room for two people.

## Fighting

With fists, a bat or the Parade Saber that every player carries:

- **Chain.** Left click in rhythm for four different attacks. A press made slightly early still counts. Attack while sprinting, or right after a dodge, for a charge.
- **Launch.** Right click throws someone into the air and takes you up with them. Left click keeps them there for up to three attacks, and the next press slams them down. The landing knocks over anyone close by.
- **Dodge.** R, in the direction you are steering. Nothing lands on you for a third of a second, and slipping an attack slows time for a moment.

Enemies take turns and wind up before they swing, so a crowd can be read. Attacks pick the nearest threat you are facing, and never hit a bystander unless you aim at one from right in front. The partners on the mat in front of the Barracks always get back up and never call the police.

Moves are plain data in `src/render/moves.ts`: body poses over time, when each blow lands, how hard it pushes or lifts, and the arc of light it leaves. The rules are in `src/game/fight.ts`.

## Controls

| Action | Keyboard and mouse | Gamepad |
|---|---|---|
| Move, steer | WASD or arrows | Left stick |
| Look | Mouse | Right stick |
| Sprint | Shift | Left stick press |
| Jump, handbrake | Space | A |
| Crouch | C or Ctrl | |
| Enter or leave a vehicle | F | Y |
| Talk, shop, use | E | X |
| Attack, aim | Left click, right click | RT, LT |
| Launch, or slam in the air, without a gun | Right click | LT |
| Dodge, without a gun | R, or C during a fight | B |
| Reload | R | B |
| Switch weapon | Mouse wheel, Q, 1 to 7 | LB, RB |
| Map | M | Back |
| Camera, lights, horn, radio | V, L, H, N | D-pad, right stick press |
| Work or finish a shift | T | D-pad up |
| Players in the city | O | Menu |
| Chat | Enter | Players menu |
| Accept or refuse a request | Y, X | Players menu |
| Pause | Esc or P | Start |

Phones and tablets get on-screen controls.

## Start here

Talk to Odette in the yard outside the Barracks. Her first job opens up deliveries, time trials, taxi shifts and the rest of the story. Sleep in the Barracks to save. The game also saves after every job and purchase.

## Desktop version

`electron/main.cjs` is a ready-made window for the built game. Electron itself is not installed yet:

```
npm install --save-dev electron
npm run build
npx electron .
```

## Playtest bot

`tests/bot.js` plays missions through real key and mouse events. The steps are at the top of the file.

## Code map

| Folder | Contents |
|---|---|
| `src/world` | City layout, road navigation, sky and weather, interiors |
| `src/render` | Materials, characters, vehicles, effects |
| `src/game` | Player, vehicles, traffic, police, combat, missions, shops, economy, jobs, homes and gym |
| `src/net` | Joining a city, showing other players |
| `server` | The game server for online play |
| `src/ui` | HUD, map, menus, touch controls |
| `src/core` | Input, sound, saving, math |

## Models

The people, vehicles and street furniture are original designs, sculpted by the scripts in `tools/` and saved to `src/assets/*.bin`. After changing a design, run `npm run models` to rebuild them. `tests/models.test.ts` checks that no model file is damaged.

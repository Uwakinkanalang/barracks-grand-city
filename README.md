# BARRACKS: GRAND CITY

An original open-world action sandbox that runs in the browser. Explore Grand City, drive, take jobs, dodge the police and turn an abandoned barracks into a business empire.

The city, characters, vehicles, missions, artwork, sound and music were all made for this game. Almost everything is generated in code, without downloaded models, textures or audio files. The one exception is the shape of the faces to choose from: they come from [Google GNM](https://github.com/google/GNM) (Apache License 2.0), fitted to the game's own head.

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

Up to 32 players share one city: each other, their vehicles, homes, businesses, staff, chat and the time of day. Players near each other also see the same traffic, pedestrians, police chases and helicopters. Missions stay separate. Players can hit each other outdoors, unless one of them has turned fights off. Each player's money and progress are saved in their own browser, so the server trusts what a player says they own. Homes, jobs and unpaid wages are remembered in `server/data`. With Discord login switched on, the server keeps and checks all of it instead.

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

### Discord login and Bcash

A city can log players in with Discord, so their profile follows them to any device, and let members of the Barracks server carry their Bcash and use their Bcash bank. It is off until five settings are filled in. [docs/ACCOUNTS.md](docs/ACCOUNTS.md) has the steps and explains the money, the limits and what is stored.

## City life

- **Homes.** Five places to buy, from a $1,200 room to a $260,000 penthouse, shown as houses on the map. The two best ask for 3 and 6 finished missions first. Sleep, change clothes, repaint, sit down, and choose who may visit. Several players can own a place at the same address, and each gets their own.
- **Furniture.** At home, choose to arrange the rooms to see them from above: drag furniture to move it, turn it, add more or put it away. Visitors see the same rooms.
- **Photos.** Hang your own pictures in the frames at home, up to 24. Anyone who visits sees them, and nobody checks them first. Settings can hide other people's photos.
- **TV.** Every home has a large TV. Press E in front of it, or T from a sofa, and paste a link: YouTube videos and playlists, Vimeo, Twitch, TikTok, Streamable, Facebook, the Internet Archive, Google Drive, Dropbox, or any link straight to a video file. A playlist goes on by itself, in the same order for everyone, with Previous and Next on the remote. The video really plays on the TV, so you can keep walking around the room, and visitors see the same video at the same moment. **Open a movie file** plays a film from your own device; only you can see it, and the others are told so. Visitors can pick what is on too, unless the owner turns that off under Decorate. Visitors have their own volume, can stop watching, and can switch off other people's TVs in the settings. Some videos and sites, such as Netflix, do not play inside other pages, and the TV says so.
- **Shop TVs.** The shops, the gym, the restaurant and the club have a TV that shows their own adverts. Anyone inside can put a video link on it for everyone there; it goes back to the adverts once the place has been empty for a while.
- **Kitchen.** Every home has a fridge and a stove. Buy groceries at QuikStop 24, put them in the fridge with E, and choose a dish at the stove. Press E in time to stir: five good stirs make a second plate for the fridge. Carry the plate wherever you like at home, sit down with it if you want, and press T to eat. A meal gives back health and lets you sprint for longer. Leave home with a plate and it goes into your bag. Visitors can cook and use the fridge as well, unless the owner turns that off under Decorate.
- **Kisses and hugs.** They only start once both people are really there and facing each other, whatever their heights, and end for both at once. On a couch, T kisses whoever sits right next to you; someone on their feet can greet a person in a chair and bend down to them. A kiss on a seat lasts until one of you stops.
- **Beds.** Two players fit in every bed, if the one who is already there says yes. Side by side, T asks for a cuddle and F for a kiss; either lasts until one of you stops or gets up.
- **Seats.** Every chair, sofa, stool, park bench and beach lounger can be used: press E next to one, and E again or walk away to get up. Where E already does something else, such as at a shop counter, it is T. Passers-by sit down too.
- **Names.** Everyone's name and health float above their head. Your own can be turned off under Settings.
- **Iron Tide Gym.** Buy a pass at the desk, then press E inside the band to train. Power makes punches harder, stamina lets you sprint for longer and toughness makes hits hurt less. Six good sets a day.
- **Jobs.** Press T at any business to work a shift: cook noodles, fix arcade machines, tend bar, wash cars or drive a cab. Bodega Freight pays by the crate. Working in your own business, you keep everything.
- **Arcade machines.** Go inside Pixel Harbor Arcade and press E at any cabinet: each one has all nine games. Fly Uwak, Run Soldier, B-Bomber and B-Snake are free and keep your best score. B-Slot, B-Roulette, B-Mine, B-Talpak and B-Coinflip are played for a bet, with the limits and odds of B-Games. Barracks members bet Bcash, and the bot rolls and pays. Everyone else bets game money. A cash machine stands by the wall.
- **Basketball.** Barangay Court is always open, with two balls. Press E to pick one up or to steal it, hold left click to jump and let go at the top to shoot, run at the hoop and click to dunk, and right click to pass. Shots count 2 or 3, first to 21. The server keeps the balls and the score (`server/hoops.mjs`), so everyone on the court sees the same game.
- **Hiring.** Open a business you own to hire players, set their cut from 50 to 80 percent, and see what each has earned you. Your share is kept for you while you are away. Each level adds room for two people.

## Events and admins

- **Event Plaza.** In Bay City, by the bay, with a microphone on every map: a stage people can walk onto and a hundred numbered tiles in front of it.
- **Admins** can call a giant that throws rocks and cars and carries money, turn everyone in the streets into zombies, change the time and weather, run like lightning with Flash, become one of seven heroes or let a player do so, call Bulkan, a volcano giant for everyone to beat together, and more. See [docs/ACCOUNTS.md](docs/ACCOUNTS.md#admins).
- **Gangs** leave you alone until you hit one of them. Then they and their friends hit back.
- **Blood** and **motion blur** can be switched off in the settings.

## Phone

Press B to take out your phone. You can keep walking while you read it; click the street or press B again to put it away.

| App | What it does |
|---|---|
| Contacts | Add friends, see who is in the city and how far away, call them over, block someone. Also the people you work for, cabs, a mechanic and a medic |
| Messages | Private messages, which wait for friends who are away, and the city chat |
| Camera, Photos | Photos and selfies. The last 16 are kept in your browser and can be saved to your device or used as wallpaper |
| Music | The radio stations, on foot too |
| Maps | The nearest of every kind of place, your homes and businesses, and friends |
| Rides | A cab straight to any of those places. The fare depends on the distance |
| Garage | Have your own car brought to you, find it, or repair the one you are in |
| Bcash | What you carry, what is in your bank, a statement, and money for other players, up to 50,000 at a time. Cash machines are the way into the bank |
| Fitness | Health, stamina, training, distance walked, and a breathing exercise that builds focus. Focus widens the timing band at work and in the gym, and slows time for longer after a dodge |
| Weather | The forecast. Everyone in a city has the same weather |
| Settings | Wallpapers, ringtones, and plugins such as the flashlight, home screen widgets and large text |

Private messages, friend lists and transfers are stored on the game server, in its data folder, and are not encrypted there. Whoever runs the server could read them.

## Fighting

With fists, a bat or the Parade Saber that every player carries:

- **Chain.** Left click in rhythm for four different attacks. A press made slightly early still counts. Attack while sprinting, or right after a dodge, for a charge.
- **Launch.** Right click throws someone into the air and takes you up with them. Left click keeps them there for up to three attacks, and the next press slams them down. The landing knocks over anyone close by.
- **Dodge.** R, in the direction you are steering. Nothing lands on you for a third of a second, and slipping an attack slows time for a moment.

Enemies take turns and wind up before they swing, so a crowd can be read. Attacks pick the nearest threat you are facing, and never hit a bystander unless you aim at one from right in front. The partners on the mat in front of the Barracks always get back up and never call the police.

Moves are plain data in `src/render/moves.ts`: body poses over time, when each blow lands, how hard it pushes or lifts, and the arc of light it leaves. The rules are in `src/game/fight.ts`.

## How it looks and moves

- **Walking.** `src/render/gait.ts` works out each step from the feet: the heel lands, the foot stays where it was put while the body passes over it, and it rolls off over the toes. People jog by default, walk after R or Z, and sprint while Shift is held.
- **Buildings.** `src/world/modules.ts` is a kit of parts, such as bay windows, shutters, balconies, doorways and roof gardens, and the rules that combine them for each building. Only parts that face the camera and are in view are drawn.
- **Light.** `src/world/bounce.ts` works out once what every spot in the city can see. While playing, sunlit walls and ground then hand their colour on to what is near them. Off at Low graphics.
- **Glow.** Windows, shops and signs have maps of what gives light, drawn in `src/render/textures.ts` and `src/world/signs.ts`.
- **Cars.** Each kind has its own springs, shock absorbers and anti-roll bar in `src/game/vehicle.ts`. Paint has a clear coat. The front doors, steering wheel and dial needles are separate parts, cut out by `tools/cars.mjs`.
- **Getting in and out.** `src/render/boarding.ts` says where the hips, hands and feet are at every moment, and `src/render/limbs.ts` works out the joints from that, so hands stay on the handle and feet stay on the ground in every car. Players use the nearest free door, slide across from the passenger side, and pull drivers out. Other players see all of it.
- **Map symbols.** `src/ui/marks.ts` holds one drawing for each kind of place, mission and person. The minimap, the big map, its legend and the phone all use the same ones.
- **Making a character.** The screen is `src/ui/creator.ts`, its lists and slider names are in `src/ui/parts.ts`, and the camera and small face pictures are in `src/game/mirror.ts`. There are 9 ready-made faces for each body type, 27 face sliders and 6 body sliders. A look is saved as a few whole numbers, and `server/clean.mjs` checks them before other players get to see them.
- **Faces.** `src/assets/faces.bin` holds how far each spot on the head moves for every face and slider. `src/render/faces.ts` adds them up, and the graphics card moves the head. To make the file again: `python tools/faces.py <folder>` with GNM's own Python (see `studio/README.md`), then `node tools/faces.mjs <folder>`.
- **Outfits.** `OUTFITS` in `src/render/characters.ts` lists them all; `with` names the hat, glasses or gear that comes with one. New players start in a random free outfit, never in a costume. The models are sculpted by `tools/people.mjs`.
- **Costumes.** Their models are in `src/assets/wardrobe.bin`, which the game fetches after it has started, so they add nothing to the wait. Until it arrives, people in costume wear ordinary clothes. Blender drapes the cloak, coat and kimono as real cloth. To redo them: `node tools/people.mjs --patterns DIR`, then `blender -b --factory-startup --python tools/robes.py -- DIR cloak` (also `coat` and `haori`), then `ROBES=DIR node tools/people.mjs cloak coat haori`. Without `ROBES` they get simpler folds.
- **Sampung Pinto.** A large apartment on the main street of Quezon City with ten rooms. Each room belongs to one person, everyone can have one, and the plates in the hall say who lives where. A room stays yours while you are away and is free again once you sell it.
- **Pets.** The Alaga Pet Shop has eight kinds of animals in 27 colors, the black cat among them: aspin, puspin, rabbit, native rooster, Shih Tzu, Persian, husky and a baby carabao. A pet walks along with its owner (I whistles for it or sends it home), sits and lies down when they wait, and lives in one of their homes otherwise. Everybody sees everybody's pets and can pet them, and up to six fit in one family. The Pets app on the phone renames them and says who lives where. The list is in `server/pets.mjs`; the animals are sculpted by `node tools/pets.mjs` into `src/assets/pets.bin`.
- **Baby M's own look.** The first admin gets a face, hair and outfit made from pictures of him, and nobody else can wear them: the server checks that. The models are in `src/assets/signature.bin` and his skin in `src/assets/signature-skin.webp`, both fetched after the game has started. A wardrobe switches between them and a character made in the game. `SIGNATURE=<folder with his head> node tools/people.mjs hairm` makes one piece again.
- **Heroes.** `src/game/heroes.json` lists the heroes, their forms and powers; `server/heroes.mjs` and `server/powers.mjs` check them. What they wear over their suits is modelled in Blender: `node tools/people.mjs --forms DIR`, then `blender -b --factory-startup --python tools/heroes.py -- DIR`, then `MODELS=DIR node tools/people.mjs armor casque` with the names of the pieces to redo. The feathers of the wings come from `tools/feathers.py`; `src/render/wingRig.ts` moves the wings and `src/render/wings.ts` draws them.
- **Bulkan.** `src/game/bulkan.json` holds his numbers, `server/bulkan.mjs` moves him and `node tools/bulkan.mjs` sculpts him. The server knows the streets from `server/ground.bin`. After a change to the map, make that file again: set `BAKE` to `1` and run `npx vitest run tests/ground.test.ts`.
- **First person.** Press V until it says First person, or pick it under Settings, View. The game remembers it. The view steps back for a moment when you are knocked over.

## Controls

| Action | Keyboard and mouse | Gamepad |
|---|---|---|
| Move, steer | WASD or arrows | Left stick |
| Look | Mouse | Right stick |
| Jog, sprint | WASD to jog, hold Shift to sprint | How far the stick is pushed, press it to sprint |
| Walk, or jog again | R when there is nothing to reload or dodge, or Z | B |
| Jump, handbrake | Space | A |
| Crouch | C or Ctrl | |
| Enter or leave a vehicle | F | Y |
| Talk, shop, use, sit down | E | X |
| Attack, aim | Left click, right click | RT, LT |
| Launch, or slam in the air, without a gun | Right click | LT |
| Dodge, in a fight without a gun | R or C | B |
| Basketball: pick up or steal | E | X |
| Basketball: shoot or dunk, pass | Hold left click and let go at the top, right click | RT, LT |
| Reload | R | B |
| Switch weapon | Mouse wheel, Q, 1 to 7 | LB, RB |
| Map | M | Back |
| Change view, also first person | V | D-pad right |
| Lights, horn, radio | L, H, N | D-pad, right stick press |
| Work or finish a shift | T | D-pad up |
| Phone | B | D-pad left, on foot |
| Players in the city | O | Menu |
| Chat | Enter | Players menu |
| Accept or refuse a request | Y, X | Players menu |
| Pause | Esc or P | Start |

Phones and tablets get on-screen controls.

## Start here

Talk to Odette in the yard outside the Barracks. Her first job opens up deliveries, time trials, taxi shifts and the rest of the story. The game saves by itself, wherever you are, so there is no need to sleep to save. Sleeping gives back your health, and it lasts until you get up.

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
| `server` | The game server for online play, Discord login and saved profiles |
| `src/ui` | HUD, map, menus, touch controls |
| `src/core` | Input, sound, saving, math |

## Models

The people, vehicles and street furniture are original designs, sculpted by the scripts in `tools/` and saved to `src/assets/*.bin`. After changing a design, run `npm run models` to rebuild them. `tests/models.test.ts` checks that no model file is damaged.

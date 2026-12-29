# Discord login and Bcash

Grand City can log players in with Discord, keep their profiles on the server, and use their Bcash as the money in the bank. All of it is switched off until the settings below are filled in. Without them the game works as before: no login, and progress is saved in each player's browser.

## Switching it on

Do the steps in this order. Secrets go straight from where you create them into Railway. Never put one in a chat, a message or a file.

### 1. Give the bot its Grand City service

1. The service is in the bot since 26 December 2026, on `main` and on `railway-migration-fix`. **The live bot runs from `railway-migration-fix`**, so later changes have to reach that branch. The service stays off until it has a secret.
2. Make a secret. This PowerShell line creates one and puts it on your clipboard without showing it:

   ```powershell
   $b = New-Object byte[] 32; [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b); [BitConverter]::ToString($b).Replace('-','').ToLower() | Set-Clipboard
   ```

3. In Railway, open the **bot's** service (`Barracks-Bot`, in the project `extraordinary-youthfulness`), then **Variables**. Add `GRANDCITY_API_SECRET` with that secret and deploy. Paste the same secret into the game's `BCASH_API_SECRET` (step 3) right away, before you copy anything else.

The bot and the game are on two different Railway accounts. Use your normal browser window for one and a private window for the other, so you can stay logged in to both. Railway shows "404" on a project's page when the wrong account, or none, is logged in.

### 2. Create the Discord application

1. Open https://discord.com/developers/applications and press **New Application**. Name it `Barracks Grand City`. Players see this name when they log in.
2. Open **OAuth2**. Under **Redirects**, add exactly this address and save:

   ```
   https://barracks-grand-city-production.up.railway.app/auth/discord/back
   ```

3. On the same page, copy the **Client ID**, and press **Reset Secret** to get the **Client Secret**. You need both in the next step.

The application needs no bot, and only asks players for their Discord name and ID.

### 3. Fill in the game's settings

In Railway, open the project `barracks-grand-city`, its service, then **Variables**. Add all five, then press **Deploy**:

| Variable | Value |
|---|---|
| `DISCORD_CLIENT_ID` | The Client ID from step 2 |
| `DISCORD_CLIENT_SECRET` | The Client Secret from step 2 |
| `PUBLIC_URL` | `https://barracks-grand-city-production.up.railway.app` |
| `BCASH_API_URL` | `https://barracks-bot-production-97626ceb.up.railway.app` |
| `BCASH_API_SECRET` | The same secret as `GRANDCITY_API_SECRET` in the bot |

`BCASH_API_URL` is the bot's public address (bot service, **Settings**, **Networking**) and has to start with `https://`. An address ending in `.railway.internal` only works inside the bot's own project.

### 4. Check it

Open the game. The title screen should offer **Log in with Discord**. Log in, create a character, and compare the Bcash at the top left with your balance in Discord.

| What you see | What to look at |
|---|---|
| No login on the title screen | `DISCORD_CLIENT_ID` or `DISCORD_CLIENT_SECRET` is missing |
| Discord says "Invalid OAuth2 redirect_uri" | The address in step 2 or `PUBLIC_URL` has a typing mistake |
| "Discord did not log you in" | `DISCORD_CLIENT_SECRET` is wrong |
| "Bcash is not answering right now" | `BCASH_API_URL` is wrong, the two secrets differ, or the bot is offline |
| "This is game money" for a member | That Discord account is not in the Barracks server |
| The update fails on Railway | `BCASH_API_URL` does not start with `https://` |

### 5. Put the game in the arcade

Open https://github.com/Uwakinkanalang/B-Games/compare/main...grand-city-tile, create the pull request and merge it. Players who are logged in on B-Games go straight through the game's own Discord login.

### Switching it off

Remove `DISCORD_CLIENT_ID` and deploy. Profiles stay on the server and come back when it is switched on again.

## How the money works

- **Bcash** is the money Barracks members carry: their wallet in Discord. Their bank is their Bcash bank, with the size it has in Discord. The bot holds both, and the game asks the bot for every change. Amounts show ₱ like in Discord.
- **Pay** from missions, jobs and businesses becomes Bcash by itself, a moment after it is earned. What is above the limits below waits and is paid later. Shops already take waiting pay.
- A purchase uses waiting pay first, then the Bcash that is carried, then the bank.
- Cash machines move Bcash between the wallet and the bank, like `/deposit` and `/withdraw`.
- Hospital bills, bail, bets and money for other players only ever use what is carried, never the bank.
- **Everyone else** who logs in has game money instead, and is told so at the cash machine. If they join the Barracks server later, their game money becomes pay, within the limits.
- Everybody starts a new profile at their first login. Progress saved in a browser is not taken over, because it could have been edited.

### Limits

Missions and driving run in the player's browser, so the server cannot know for certain that a payday was real. These limits keep a cheater from doing much:

| Limit | Amount |
|---|---|
| Bcash that playing can add | 10,000 an hour, 30,000 a day |
| Pay that playing can earn | 20,000 an hour |
| One payday | 12,000 |
| One transfer to another player | 50,000 |

An active member earns roughly 9,000 an hour in Discord (`/work` every 30 minutes, plus the daily reward), so playing pays about as well as that and no better. Moving Bcash in and out of the bank does not count towards the limit. The bot checks the Bcash limits itself too, so a mistake on the game's side cannot get past them.

The numbers are in `src/game/life.json` under `bank`. The bot has its own copy in `src/services/grandCityWallet.js`; change both together.

### Arcade machines

Bets on the machines in the arcade go straight to the bot, which rolls, pays and remembers every bet by its number, so asking twice never bets twice. What the machines pay does not count towards the limits above, just as on B-Games: the bot decides the result, so there is nothing to fake. A mine round that nobody finishes within 2 minutes pays what it was worth, or gives the bet back.

Every machine has all five games. Players who are not in the Barracks server bet game money, which the city's server rolls by the same rules in `server/wagers.mjs`.

### When something goes wrong

- Every change has a name of its own, and both the game server and the bot remember it. Asking twice never charges twice, whether the connection drops, the server restarts or the bot is offline.
- If the bot does not answer, the game keeps going on cash and catches up by itself.
- If Bcash was spent in Discord at the same moment, a small purchase can turn into a debt. Earned or withdrawn cash pays it back.
- A bot command and a purchase in the game at the very same moment both count. Since 26 December 2026 the bot saves only what a command changed, to the account as it is at that moment (`src/utils/economyMerge.js` in the bot).

## Admins

An admin can use commands in the chat (press **Enter** and type `/`), or the **Admin** page in the menu. Other players do not see the commands, and are never told who used one.

### Making someone an admin

In the public game, admins are chosen by their Discord number, because names can be copied:

1. In Discord, open **Settings**, **Advanced**, and switch on **Developer Mode**.
2. Right-click the person and choose **Copy User ID**.
3. In Railway, open `barracks-grand-city`, its service, then **Variables**. Add `ADMINS` with that number and press **Deploy**. Put a comma between several numbers.

The number is not a secret. Someone who runs the city this way can also make others admin while they are playing, with `/admin name`, and take it back with `/unadmin name`.

On your own computer, start the server with `--owner`: whoever plays on that computer is admin. This never works in the public game.

### Commands

| Command | What it does |
|---|---|
| `/god` `/fly` `/ghost` `/jump` | Cannot be hurt, fly, be invisible, jump higher. The same command again ends it. You can shoot and hit while flying |
| `/flash` or `/speed` | Run like lightning. The same command again ends it. See [Flash](#flash) |
| `/heal` `/armor` `/guns` `/wanted 0` | For yourself, or add a player's name |
| `/car jeepney` `/fix` | A vehicle beside you; repair the one you drive |
| `/go plaza` `/go name` `/bring name` | Go to a place or a player, or bring a player (or `all`) to you |
| `/time 20` `/weather rain` `/gravity moon` | For the whole city. `/weather auto` and `/gravity normal` undo the last two |
| `/monster` | A giant comes with ₱500,000 to ₱1,000,000 on it, for everyone together. Half falls into the street while it is being hurt, for whoever picks it up. The rest goes to those who beat it, by how much each of them did. Its wounds close slowly. Again to send it away |
| `/hero bantay` | Become a hero. `/hero off` turns you back. See [Heroes](#heroes) |
| `/bulkan` | Calls the volcano giant, a boss for everyone to beat together. See [Bulkan](#bulkan) |
| `/zombies` | Everyone in the streets becomes a zombie. Again to end it |
| `/money 5000 name` | Game money. Not in a city that pays in Bcash |
| `/say text` | A message on everyone's screen |
| `/freeze` `/free` `/kick` `/ban` `/unban` | Followed by a name |
| `/help` | All of them |

While you type, a list shows what fits. **Enter** runs the line that is lit up, so you do not need to type all of it; a command that needs more, such as `/car`, is filled in and waits.

### Flash

Run up to 280 km/h, up walls and over water, with a dash and a high jump. Admins always have it. Other players only have it if an admin gives it to them. **Admin**, then **Flash** in the menu has everything on one page: search for a player, give it or take it away, switch it on or off for them, set how fast, see who is running, and read the history.

| Command | What it does |
|---|---|
| `/flash on` `/flash off` | For yourself. This is all that players who were given Flash can do |
| `/flash give name` `/flash remove name` | Let a player use it, or take it away. It also stops at once |
| `/flash on name` `/flash off name` | Switch it for someone who has it |
| `/flash speed name 4` or `/speed 4` | The level, 1 to 5: Enhanced, Super, Lightning, Extreme, Maximum Speed Force |
| `/flash max 3` | The highest level anyone gets |
| `/flash status name` `/flash list` | Who has it and who is running |
| `/flash all off` | Off for everyone; they can start again |
| `/flash all stop` `/flash all allow` | Emergency: only admins can use it until you allow it again |

Flash goes together with a hero: whoever is one keeps the costume and the powers.

On a computer, hold **Shift** to run, **R** to dash and **Space** to jump. On a phone, push the stick all the way out and use the lightning button. The speeds are in `src/game/flashlevels.json`.

The server decides who may use it, keeps the list and the last 300 changes with its other data, and watches how fast everyone moves: a page that runs faster than it may is put back where it was.

With Bcash, the giant and Bulkan together carry money only once every ten minutes, however often they are called. Their money counts towards the usual limits on what a player can earn, 10,000 Bcash an hour and 30,000 a day. What is above them waits as held pay: shops accept it at once, and it turns into Bcash bit by bit.

### Heroes

Eight heroes made for this game, with 20 forms and 22 powers. Admins may be any of them. Other players may only be the heroes an admin gives them. Press **K** for the gallery; on a phone it is behind the three dots.

| Hero | Can |
|---|---|
| Bantay | Fly, lift and throw cars, eye beams, freezing breath, see people through walls |
| Kidlat | Run like lightning, dash, energy bolts |
| Lambat | Swing on a line, climb walls, catch people in a net, sense danger |
| Bakal | Fly in chrome armor, bolts, a great ray, homing rockets, a shield dome |
| Sinag | Fly, bolts, a great ray, a falling star, blink from place to place |
| Anino | Shadow twins, a spinning disc, dash, blink |
| Perlas | A storm of palm strikes, a shield dome, see people through walls, dash |
| Uwak | Turns into a crow with wings that beat, glide and fold. Fly, throw black feathers, a wing storm that hurls people and cars far away, dash (these three as often as you like, without waiting and without energy), see people through walls, sense danger, twins as the Storm Flock |

**Admin**, then **Superpowers** in the menu has Flash and all heroes on one page: who has what, give, take away, switch on and off, how strong, and the history.

| Command | What it does |
|---|---|
| `/hero bakal` `/hero bakal hauler` | Become a hero, or one of its forms |
| `/hero off` | Be yourself again |
| `/hero give name bakal` `/hero remove name bakal` | Let a player be that hero, or take it away. It also ends at once |
| `/hero make name bakal` `/hero undo name` | Turn a player into a hero now, or turn them back |
| `/hero power name rocket off` | One power on or off, for a player, a hero or `all` |
| `/hero set damage 150` | `damage`, `energy`, `rest` or `speed` of all heroes, 25 to 300 percent |
| `/hero tough name on` | Cannot be hurt |
| `/hero all off` | Everyone is themselves again |
| `/hero all stop` `/hero all allow` | Emergency: only admins can be heroes until you allow it again |

**Your own heroes.** In the gallery, **Make a hero** starts from nothing and **Make a copy** from one that exists. Choose the name, colours, clothes, powers and strength, and save. Everyone in the city sees it at once. The moving wings, the crow mask and the feather ruff are pieces to wear too; the feathers take the colour of the cape.

**Your own 3D models.** In the gallery, **3D models** takes one `.glb` file with a person in it: up to 8 MB and 60,000 triangles, with a skeleton. Only bring models you made or may use. The game moves the person itself, so animations in the file are not used. A model that a hero wears cannot be deleted until that hero is changed or deleted.

**Controls.** Press **Space** twice to fly; **Space** goes up, **C** down, **Shift** faster. With bare fists the right mouse button aims a power and the left one fires bolts. **R**, **G**, **U** and **J** do the rest; the icons at the bottom right show which key does what. On a phone every power has its own button: hold it and drag to aim.

The server decides who may be what, checks the energy, the rest between two uses, the range and the damage of every power, and keeps the made heroes and models with its other data.

### Bulkan

A giant of stone and lava, 36 metres tall, with steam, stomps, punches, ground smashes and burning rocks. He grows angrier twice on the way down. The more people play, the more health he has. He keeps to the streets and to low houses.

| Command | What it does |
|---|---|
| `/bulkan spawn` `/bulkan spawn name` | Calls him near you, or near a player |
| `/bulkan despawn` | Sends him away |
| `/bulkan status` | His health, phase and who did most |
| `/bulkan freeze` `/bulkan unfreeze` | He stands still, or moves again |
| `/bulkan health 50000` | 1,000 to 500,000. `auto` goes by the number of players |
| `/bulkan height 50` | 20 to 60 metres |
| `/bulkan damage 150` `/bulkan steam 50` `/bulkan speed 80` | In percent. `/bulkan steam off` stops the steam |
| `/bulkan difficulty hard` | `easy`, `normal`, `hard` or `nightmare` |
| `/bulkan reward 500000` | Up to 1,000,000, shared by how much each player did. Whoever did less than one percent gets nothing |
| `/bulkan ability throw off` | One of `steam`, `stomp`, `punch`, `smash`, `throw`, `roar` on or off |
| `/bulkan heal` `/bulkan hurt 20%` | For testing. A giant that only admins brought down pays nothing |
| `/bulkan reset` | All of this as it was at first |

**Admin**, then **Monster boss** has the same with buttons. The server moves him, chooses his attacks and counts every hit.

## Names

Members of the Barracks server go by the name they have there, with their clan tag and any emoji in front. The bot sends the name along with the balance, so a new nickname or clan shows the next time someone joins or opens a cash machine, and everyone around sees it change. `[AFK]` is left out, and so are characters that nobody can see. Everyone else picks a name when they create their character, and members do too while the bot cannot be reached.

This needs the bot from the branch `grand-city-names` or later. With an older bot, members keep the name they picked.

## What is stored

In the data folder of the server (`DATA_DIR`):

- `accounts/<Discord ID>.json`: cash, the name in the Barracks server, homes, businesses, progress and the last 300 changes.
- `world.json`: names, looks, friends, messages and logins. A login lasts 30 days, and only a fingerprint of it is stored.

The game never sees a player's Discord password, email or other servers. It asks Discord for the name and ID and forgets the key right after.

## For developers

| File | What it does |
|---|---|
| `server/discord.mjs` | Logging in and out |
| `server/accounts.mjs` | Profiles, and every change of money or property |
| `server/bcash.mjs` | Talks to the bot |
| `server/clean.mjs` | Checks everything a browser sends |
| `src/net/account.ts` | Finds out who is logged in |
| `src/game/teller.ts` | Shows a change at once and corrects it when the server disagrees |

The bot answers two requests, both with `Authorization: Bearer <secret>`:

- `GET /internal/grandcity/wallet/<Discord ID>` returns `{ wallet, bank, bankMax }`, or 403 for someone who is not a member.
- `POST /internal/grandcity/wager` with `{ discordId, requestId, game, action, ... }` settles a bet on an arcade machine and returns the result and the new `wallet`. The bot uses the same code for B-Games. The fields are in `server/wagers.d.mts`.
- `POST /internal/grandcity/bank` with `{ discordId, requestId, amount }` moves Bcash into the bank, or out of it when `amount` is negative. It returns `{ wallet, bank, bankMax, duplicate }`, or 409 with `full` when it does not fit.
- `POST /internal/grandcity/wallet/transaction` with `{ discordId, requestId, delta, reason, note, card }` returns `{ wallet, duplicate }`, or 409 with `{ error, wallet, limit }` when it cannot be done.

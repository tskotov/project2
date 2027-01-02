# Project 2 — Snakes & Ladders

## Description

Our own version of the classic **Snakes and Ladders** game. Play alone against AI, or together with friends online.

The game goes beyond the classic: different maps, lots of visual effects, and interesting interactions (not only snakes and ladders). Multiplayer will have a **ladder and ranking**.

## Platform & Architecture

- **Web game:** runs in the browser, with nothing to install.
- **Server required:** it handles accounts, coins/gems, wins, and the ladder and ranking.
- **Server-authoritative:** the server owns dice rolls, moves, special-square effects, and rewards. The browser displays the game and sends player actions.
- **Same rules everywhere:** single-player (vs AI) and multiplayer use the same game rules.
- **Separation of concerns:** game rules are kept separate from rendering, so they can run on the server or the client.

**How it is split** (the code is one project, in folders that may only use what is listed):

| Part | Folder | Runs in | Responsibility |
|---|---|---|---|
| Rules | `src/rules` | anywhere | The game: maps, turns, items, squares. Pure TypeScript, no browser and no Node code. `applyAction` plays one thing a player asks for (roll, use an item, choose a roll) and says what happened. |
| Protocol | `src/protocol` | anywhere | Every message between the page and the server (one file, checked with zod). Both sides import it, so they cannot disagree. |
| Host | `src/host` | server (and the page, for a game on this computer) | `GameHost` runs one game: checks whose turn it is, plays actions with the rules, broadcasts what happened, plays the computer players, waits for every screen to show a step before the computer plays on, and replaces a player who went away. `Room` is a lobby (seats, map) that owns a game. `Hub` knows who is connected and routes messages to rooms. No network code. |
| Server | `src/server` | Node | Opens the WebSocket and the HTTP port, reads the map files, serves the built game, limits message size and rate. Nothing about the game itself. |
| Client | `src/client` | browser | The board, the side panel, the windows. It does not play the rules: it shows what the host reports and sends what the player chooses. |

A game screen only knows a `GameLink` (`src/client/net`): either `localLink` (the host runs in the page: Start Game, no server needed, humans share the screen) or `remoteLink` (the host runs on the server: Play Online). The board, animations and side panel are the same in both.

## Requirements

### 1. Board
- The board is not fixed: different maps have different numbers of squares and layouts.
- As in the classic game, a **ladder** moves a player up and a **snake** moves a player down.
- Each map has its own background music.

### 2. Players
- 2 to 6 players.
- Six characters: **Lila, Luna, May, Jake, Alex, Zoro**. (A seventh, **Taras**, is drawn but switched off for now, see *Character designs*.)

### 3. Movement
- The player clicks the dice. The number rolled is how many squares the character moves.
- The dice is a single **D6** (values 1–6).
- **Finishing:** the player does **not** need an exact roll. Any roll that reaches or passes the last square finishes.
- Turn order: Lila → Luna → May → Jake → Alex → Zoro.
- **Chain effects:** if an effect moves a player onto another special square, that square triggers too. Chains can loop, so a turn is limited to **10 triggered effects**. When the limit is reached, the players are notified and the turn passes to the next player (the player stays where they are).

### 4. Special squares
Every special square triggers when a player **stops on it**.

| Square | Effect |
|---|---|
| **Min Square** | The player moves back **1 to 3 squares** (random). |
| **13 Womp Womp** | The player is sent to the start. |
| **Little Story** | The player gets a story to read. It is added to their **story collection**, so they can read it again whenever they like. A Little Story square is **always the very next square after a Min Square**. |
| **The Helper** | Gives a **power-up** to the player who is closest to the start. If two or more players share the closest square, they all get the same power-up. |
| **Good or Bad** | The player gets something good (50%) or something bad (50%). This is also where **special items** are obtained. |
| **The X** | Random outcome: **−10 squares** (40%), **back to the start** (30%), **swap with the player closest to the start** (20%), or **stay on the same square** (10%). |
| **Reroll** | The player **rolls the dice again** right away, and moves on from that square. It works on the player's **own turn** (they stopped on it with a roll, or a ladder, snake or Min Square moved them onto it). It rolls the **same die as the rest of the turn** (a D8 after a Lucky Eight), as an ordinary single roll (not a Double Roll). It counts as one of the **10 chained effects** of a turn, and the new roll can land on another special square, even another Reroll. A player **pushed onto it by somebody else's item** (Timo's Cannon) does **not** get a free roll in somebody else's turn. Shown with a die and a circle of arrows, and a small wooden die that hops and tumbles on the square now and then. |
| **Tell Me a Joke** | The player is shown the start of a joke (e.g. "What did the chick say to the egg? …"). Every *other* player gets a small screen asking "Did you like the joke?" with two options: "I like the joke" / "I don't like the joke". If **half or more** of the other players vote that they liked it, the player gets **+50 coins**. |
| **Miss a Turn** | The player misses their next turn. |
| **Swap with Loser** | The player swaps places with the player closest to the start. |
| **Mice Square** | A **mouse steals one of the player's items**, picked at random (the item is gone for good). If the player has **no items**, nothing is stolen and nothing else happens. It works for AI players too, and also when the player is *moved* onto the square (a Min Square, a ladder, Timo's Cannon). Two different animations: when the mouse steals, it runs in, the item pops out of the figure and the mouse grabs it and runs off with it; when there is nothing to steal, the mouse sniffs around, looks puzzled (a question mark) and trudges away empty-handed. |
| **Gift Box** | The player **opens a present and chooses an item**: a pop-up lists every item of the map (the same window as the bonus items, see *Choosing items*), and they take **one item, or nothing**. A full stash works as for a bonus item (replace one, or drop the new one). It works only on the player's **own turn** (they stopped on it with a roll, or a ladder, snake, Min Square or Reroll moved them there). A player **pushed** onto it by Timo's Cannon gets nothing. It can be used **again** every time a player stops there. The pick comes **right after the move, before the turn passes** to the next player (the others see "Lila is choosing an item…"; 10 seconds online, then an item is chosen at random; the computer chooses at random). The new item can be used from the player's **next** turn. The bonus settings do **not** switch it off (it belongs to the map). It counts as one of the **10 chained effects** of a turn. Shown as a wrapped present with a ribbon: the box hops and wiggles now and then and sparkles fly out; when it opens, the box pops and confetti flies. |
| **Quicksand** | The player **sinks and is stuck**: on each of their own turns they roll as usual, and with a **4 or more** they pull free and **move by the whole roll**; with **3 or less** they stay (the turn passes, it still counts as their turn). On a normal die that is about **one lost turn** on average, like Miss a Turn but not fixed. It works **however the player got there**, also when they are *moved* onto it (a snake, Min Square, Reroll, Timo's Cannon). A stuck player can **use items**: **Lucky Eight** (D8) and **Double Roll** (the kept roll counts) make it easier, and Timo's Cannon can **push them out** (they land on another square and are free). The Energy Shield changes nothing. There is no extra state: a player is stuck when they start their own turn on a Quicksand square (`isStuck`). Shown as a swirl of sand: ripples spread and bubbles pop; a stuck figure **sinks** a little into the square, wobbles when the roll is too low and splashes out when it escapes. The player list shows a small swirl next to the name, and the turn hint says "You are stuck in the quicksand: roll 4 or more to get out." |
| **Campfire** | A safe spot. **While a player stands on it, other players' items cannot target them** (the same protection as the Energy Shield, see `isProtected`): Timo's Cannon cannot pick a Campfire square (nobody on it can be hit), and **nobody can swap places with them** (the future swap squares and items must skip them; they are not built yet). Nothing else happens, and it is not used up: every player on it is protected for as long as they stand there. It stacks with the Energy Shield. Their own rolls and moves, and items they use themselves, work as usual. Shown as a ring of stones with a small fire: the flame flickers, sparks rise and a wisp of smoke drifts up; the square glows warm (more while a figure rests there). The player list shows a small flame next to the name. |

**Square descriptions:** hovering the mouse over any square (or the figure standing on it) shows a description in the **top left corner** of the board: the name of the square, its number, and what happens when you stop on it (for a ladder or a snake it also says where it leads). **Every kind of square must have a description**: the start, the finish, plain squares, ladders, snakes, and every special square type, including the ones that are not working yet (those say "Coming soon"). In the code this is enforced by the compiler and by a test.

**"Closest to the start" rules** (The Helper, The X, Swap with Loser):
- The player who just landed **counts** when finding the closest player.
- If the landing player is already the closest, **nothing happens** (e.g. no swap).
- If a "back" movement (e.g. −10 squares) would go below the start, the player **goes to the start**.

### 5. Special items
Special items are obtained on the **Good or Bad** square, and by **choosing** them: before the game and every few turns (see *Choosing items* below). Nobody starts with a free item.

| Item | Effect |
|---|---|
| **Lucky Eight** | The die rolled this turn has **8 sides** (1–8) instead of 6. Use it before rolling. |
| **Timo's Cannon** | Use it before rolling and **pick a square with at least one player on it** (your own square too; the start cannot be picked). A number from **1 to 3** is chosen at random, and **every player on that square** (you too, if you are there) is **pushed back** by that number, but never below the start. Each pushed player **lands like after a normal move**: a snake, ladder or special square under them takes effect (the 10-effect chain limit applies to each one). A player pushed onto a ladder that reaches the last square finishes. A player standing on a **Campfire** cannot be hit either (see *Special squares*): a Campfire square cannot be picked. A cannonball hits the square with a bang (flash, shock ring, flying debris, smoke, a little shake of the view). You can cancel the choice (Esc or the Cancel button) and the item is not used up. *Named after Timo, the son of the game's author.* |
| **Energy Shield** | Use it before rolling. You are wrapped in a **bubble of energy**: **until your next turn, items used by other players cannot target you.** For example, with Timo's Cannon a shot at your square hits the other players there but not you, and a square where everybody is shielded cannot be picked at all. It only stops **other players' items**: your own rolls and moves, and the squares you stop on (a Mice Square, a snake, ...), still work on you as usual. The shield drops when the turn comes back to you. It is your one item for the turn like any other, and then you roll as usual. Shown as a glowing bubble around the figure (it pops up, flares when it stops a shot, and fades away), and as a small shield next to your name in the player list. |
| **Double Roll** | Use it before rolling. When you roll, the dice are rolled **twice**; you see **both rolls** and **choose the one to keep** (click the die you want, or press **1** or **2**); the other roll is thrown away. Your token then moves by the roll you kept, and the squares you stop on work as usual. It is your one item for the turn like any other. The computer does not use items; if it ever had one, it would keep the higher roll. |
| **Tiny Three** | Use it before rolling. **This turn's die has only 3 sides** (1 to 3) instead of 6: slow, but **safe** when a snake, a Min Square or a Womp Womp is close. A Reroll square rolls the same D3. Only one item per turn, so it cannot be combined with a Double Roll. **It cannot be used while you are stuck in Quicksand** (a D3 never gives the 4 you need). The die in the side panel shows the number with "D3" in the corner. |
| **Snake Charm** | Use it before rolling. **The next snake you land on does nothing**: you stay on its head and the charm is used up. It works **however you land** on a snake (a roll, a ladder, a Reroll, a Min Square push, a cannon shot) and **lasts until it is used** (it does not run out). It does not stop a Womp Womp, a Min Square, the Mice or Quicksand, and a ladder still carries you up. **It cannot be used while you are already charmed, or on a map without snakes** (the Spiral does not offer it). A small flute badge next to the name shows the charm; when it saves you, sparks fly and the figure hops. The snake's head square is where you stay: your next turn is a normal one. |
| **Mud Puddle** | Use it before rolling and **pick another player**: **their next roll is a D3**. The player gets a small mud badge, and at the start of **their next turn** the die is a D3 (the mud is then gone; the log says "Jake is stuck in the mud: a D3 this turn."). **Who can be picked:** players who are still playing and are **not protected** (an Energy Shield, or standing at a Campfire) and **not already muddy**; a player on the start can be picked. It cannot be used when nobody can be picked. The victim can **shrug it off by spending a Lucky Eight or Tiny Three** (the die they choose last wins); a Double Roll rolls two D3s; a Reroll square rolls a D3. A **stuck** player stays stuck that turn (a D3 never gives a 4): a combo, not a bug. An Energy Shield raised *before* the puddle prevents it; once a player is muddy a shield does not remove it. A glob of mud flies to the target and splats. |
| **Sticky Fingers** | Use it before rolling and **pick another player who holds an item**: **one of their items, picked at random, goes into your stash** (it is taken for good). The slot the Sticky Fingers was in has just been freed, so there is **always room**. You can use the stolen item from your **next turn** (one item per turn). **Who can be picked:** players who are still playing, **hold at least one item** and are **not protected** (an Energy Shield, or a Campfire); it cannot be used when nobody can be picked. The item pops out of the victim and flies to you. |
| **The Trap** | The player marks a square (only the owner can see the trap) and chooses the trap type: *explode and fly to the start*, *skip one turn*, or *get pushed 10 squares back*. When the trap triggers, the owner gets the item back and can use it again. The player who placed a trap cannot trigger it. |
| **Send to Start** | Send a player of your choice to the start position. |
| **Swap** | Swap your position with any player. |

**Holding and using items:**
- Items can be **saved for later use**.
- A player can hold up to **3 items** at once, in 3 **slots**. The stash **starts empty**; the player fills it by choosing items (see below).
- A new item goes to the **next free slot** (for example, with an item in slot 1, the new one goes to slot 2). When an item is used, its slot becomes free and the **other items do not move**.
- If the player already holds 3 items and gets a new one, they can **swap** the new item for one they hold (the swapped-out item is dropped), or keep what they have and drop the new item.
- Items can only be used **during the player's own turn**, and **only one item per turn**.
- Most items are used by the player on their own turn, before rolling. Some later items will **react to a game action** instead (for example re-rolling a certain dice value, or an effect when the player stops on a particular square). The rules therefore need places in the turn where such items can be used. Only the "before rolling" kind exists for now.
- **AI players ignore items** for now. When an AI picks up an item with a full stash, the new item is dropped.

**Choosing items:**
- **Before the game** (before the first turn) **every player chooses their starting items**, one after another from the list. **Nobody gets a free Lucky Eight any more.** Every player chooses for themselves.
- **Bonus items during the game:** on a player's **own turn** number *first bonus turn*, then every *N* turns after it (by default the player's 4th, 7th, 10th turn, ...), the player gets a **bonus pick**: a pop-up lets them choose an item to add, **or not add one**. Only then does the turn go on as usual: the player may use an item (one per turn, so the new one can be used the same turn) and roll. Players who have already finished get no more items.
- **The list:** **every item available on the map** (the `items:` list of the map file). The same item can be chosen again and again, and several players can choose the same item.
- **Full stash:** a bonus item works like the developer **I** key does now: if the three slots are full, the player chooses to **replace** one of the items they hold (the replaced one is dropped) or to **drop** the new one.
- **Hidden first picks:** the starting items are **hidden until everybody has chosen**; then the game starts and everybody sees the items in the player list.
- **Time:** **10 seconds for each item**: 30 seconds before the game (for 3 items) and 10 seconds for a bonus item. When the time is up, the missing items are chosen at random (for a bonus pick with a full stash: the new item is dropped, nothing changes). This also covers a player who is away or disconnected.
- **Computer players** choose at random, both the starting items and the bonus ones (they still do not use items for now, see above). With a full stash the computer's bonus item is dropped.
- **Settings when a game is created** (in the New Game window, and for an online game the host sets them in the lobby; everybody sees them):

  | Setting | Values | Default |
  |---|---|---|
  | Starting items (chosen before the game) | 0 to 3 | 3 |
  | Bonus items (switch) | On / Off | On |
  | Items per bonus | 1 to 3 | 1 |
  | Bonus every *X* turns | 1 to 15 | 3 |
  | First bonus on turn | 0 to 15 (0 is the same as 1) | 4 |

  The **Bonus items** switch turns the bonus items of the game off (the three values below it are then hidden). With 0 starting items nobody chooses before the game and everybody begins with an empty stash. "Turn" always means the player's **own** turn (their 1st, 2nd, ... turn).
- **In the game:** everybody chooses on their own screen in secret (a window with every item of the map, its picture and what it does; click an item to add it, click a chosen one to remove it; in a game on one computer the humans choose one after another). At a bonus pick a window opens with the items and **Take no item**; with a full stash a second window asks which item to replace, or to drop the new one. The other players see "Lila is choosing an item…". With **Items per bonus** above 1 the picks come one after another. A countdown shows the time in online games.
- **Timer:** only in online games. A local game, where people share one screen, has no timer. Starting picks cannot be skipped; a bonus pick can.

**How items are shown:**
- The items of the player whose turn it is are shown at the top of the screen, in the middle, as 3 flat squares (a bit bigger than a board square). A human player clicks an item to use it.
- **The player list** (side panel) has **one line per player**, in turn order: the **head** of the character in a ring of their color, the **name**, their **buffs and debuffs** as small icons right after the name (the Energy Shield for now, with a tooltip), and their **three items** as small icons on the right. A player the **computer** plays has a small **robot badge** on the corner of the head; human players have no badge (hovering a row says "human player" or "computer player"). The player whose turn it is is highlighted. A player who has **finished** also shows their place ("#1"). The list does not show where a player stands: that is on the board. It does not say "Human", "AI" or "You" either.
- Hovering the mouse over an item (big or small) shows a pop-up with its name and description.
- Items that need a target (Timo's Cannon, Mud Puddle, Sticky Fingers) cannot be used when there is nothing to pick, for example while every player is still on the start (the cannon), or nobody can be targeted (the other two).
- **Picking a player** (Mud Puddle, Sticky Fingers): the players who can be picked are **highlighted in the player list** (the others are dimmed); click one's row, or click their figure on the board when they are alone on their square. **Esc** or the **Cancel** button cancels (the item is not used up). On a **touch screen** tap a row (or figure) and **tap again to confirm**. `itemTargets` in the rules lists who can be picked, and the action carries a `target`.
- **Statuses in the player list:** next to a player's name small badges show an **Energy Shield**, being **stuck in Quicksand**, resting at a **Campfire**, a **Snake Charm** and **mud** (`statuses` in `hud.ts`).
- When a human picks up an item with a full stash, a window lets them drop the new item or click one of the held items to replace it.
### 6. Winning and rewards

| Place | Coins | Gems | Wins |
|---|---|---|---|
| 1st | 1000 | 25 | +1 |
| 2nd | 500 | 20 | — |
| 3rd | 250 | 15 | — |
| 4th | 125 | 10 | — |
| 5th | 60 | 5 | — |
| 6th | 30 | 0 | — |

- Players are ranked in the order they reach the finish. Finished players take no more turns.
- The game ends when only **one player is left** who has not finished. That player takes the last place. For example, a 2-player game ends as soon as one player finishes, and a 3-player game ends when two players have finished.
- Gems drop by 5 for each place below 1st, so 6th place gets 0.
- Coins and gems are used to **buy things**.
- Other coin rewards: +50 coins from the Tell Me a Joke square.

### 7. Graphics
- **General:** 3D, isometric projection.
- **Effects:** explosions, fireworks, sparkles, teleportation, lightning-speed boost trail, freeze, screen shake.

### 8. Sound
- **Background music:** each map has its own composition.
- **Effects:** dice roll, explosion, fireworks, character movement, bells, teleportation, and so on. Each square type may have its own sound when a character stops on it.

### 9. Game menus
- **Start menu:** Start Game, Character, Story Collection, Settings. It is the first screen when the game opens.
- **Settings menu** (opened from the start menu; Esc or "Back" goes back): **Hotkeys** works. Sound, Music, Language and Theme are listed greyed out with "Coming soon".
- **Hotkeys menu** (Settings → Hotkeys): shows every hotkey and lets the player change them. Click a key, then press the new key (Esc stops choosing). The changes count only once they are saved.

  | Action | Default key | Can be changed |
  |---|---|---|
  | Roll the dice | Space | yes |
  | Use the item in slot 1 / 2 / 3 | 1 / 2 / 3 | yes |
  | Roll the dice (as well) | Enter | no (locked) |
  | Close a window or cancel a choice | Esc | no (locked) |
  | Keep the first or second roll of a Double Roll | 1 / 2 | no (locked) |

  Rules for choosing a key: one key can do only one thing (choosing a key that is already used shows a message and changes nothing), and Esc, Enter and Tab are kept for the game. Letters are not case sensitive. Keys pressed together with Ctrl, Cmd or Alt are never hotkeys, so browser shortcuts keep working.

  There are three buttons at the bottom, in this order: **Back**, **Cancel**, **Save**.
  - **Back** goes back to Settings. With no changes it goes straight back. With unsaved changes it asks: *Save*, *Discard changes* (and go back), or *Keep editing*.
  - **Cancel** is grey unless there are unsaved changes. Clicking it throws the changes away (visible immediately) and it becomes grey again.
  - **Save** is grey unless there are unsaved changes. Clicking it saves them and it becomes grey again, but the player stays in the menu ("Saved." is shown).
  Saved hotkeys are kept in the browser (they stay after the page is reloaded); there is no account or server yet.
- **Item hotkeys:** during a human's turn, pressing an item's key does the same as clicking that item (including choosing a square for Timo's Cannon). It only works when the item can be used right now. The key of each slot is shown in the corner of the slot, and follows the Hotkeys menu.
- **Settings:**
  - Sound volume (+/−)
  - Music (on/off)
  - Language: English, Dutch, Russian, German
  - Theme: Candy World, Space, 1919 Style, School, plus one per season (Winter, Summer, Spring, Fall). A theme applies to the **whole game**, not to individual maps.

### 10. Ladder and ranking
A ladder and ranking for the multiplayer game.

### 11. Game modes
- **Single player** against AI (on this computer, no server needed).
- **Multiplayer** with other people and/or AI, on the game server (see *Online play*), or taking turns at one screen.
- **Game setup** works like in Heroes of Might and Magic III: there is one slot per character (Lila, Luna, May, Jake, Alex, Zoro), and each slot is set to **Human**, **AI**, or **Empty**.
- There is **one AI difficulty level** for now.

### 12. Online play
- **Play Online** (start menu): enter a name, then **Create a game** or **Join** with a four-letter code (or open a link like `/?room=ABCD`).
- **Lobby:** the host sees the same seats as in New Game (a seat is **a person, the computer, or empty**) and the map list. A new room has the host on Lila and the computer on Luna. A friend who joins takes the first free seat (or stands up and only watches); anyone can **Sit here** on an empty seat or **Stand up**. The host sets seats to Computer or Empty, picks the map, sets the item settings (everybody sees them) and presses **Start game** (2 to 6 players, at least one human). Everybody in the room, also someone who comes late, sees the same game; someone without a seat **watches**.
- **Choosing starting items:** after **Start game** the room first goes to the item window: every person chooses their starting items on their own screen, in secret, with **10 seconds for each item** (30 seconds for 3). The others see who is still choosing. When everybody is ready, or the time is up (what is missing is chosen at random; someone who left or is disconnected gets random items), the game starts. The host can stop it with "Back to the lobby". With 0 starting items the game starts at once.
- **During a game:** each person plays only their own character. The server rolls the dice and decides everything; the pages show it. While someone else (or the computer) plays you see "Waiting for Jake…". A **Leave game** button hands your character to the computer.
- **Disconnects:** the page reconnects by itself (a banner says so) and the server puts the player back into the game, also after a reload (the room code is in the page address). If a player's connection is gone, their turn waits 30 seconds, and then the computer plays for them until they are back. A player who leaves for good is replaced by the computer for the rest of the game. A room nobody is connected to is removed after 10 minutes. (The disconnect rule is a first version: it does not say what the final ranking is for players who quit; see *Deferred decisions*.)
- **After the game:** the ranking is shown; the host takes everybody back to the lobby (seats stay as they were) to play again.
- **Identity:** no accounts yet. The browser keeps a random secret token and a name; the token is how the server recognises the player. `?as=bob` in the page address gives a tab its own identity, so one browser can play against itself.
- **Bonus items online:** a bonus pick has a time limit of 10 seconds per item; when it runs out, an item is chosen at random (a full stash drops it). The timer starts when every screen has shown the offer.
- **Not yet:** accounts and login, a leaderboard, saving finished games, a turn timer for players who are connected but idle, chat.

## Deferred decisions (to define later)

Not needed for the MVP. To be revisited after it.

- [ ] **The Helper:** what is a power-up? Is it the same as a special item, or something different? What power-ups exist?
- [ ] **Good or Bad:** what are the good and bad outcomes? What is the chance of getting an item, and which one?
- [ ] **Tell Me a Joke:**
  - Where do the jokes come from (fixed list, per language)?
  - Is the punchline shown after the vote?
  - Is there a time limit for voting?
  - What happens with a single human player, or when the others are AI (does AI vote)?
  - Does "half or more" mean at least 50%?
- [ ] **The Trap:**
  - What does "can't use the same kind of trap" mean? Can the owner not place the same trap type again after one triggers?
  - Can there be several traps on the board at once?
  - Does a trap affect only the first player who stops on its square?
- [ ] **Shop:** what can be bought with coins and gems (characters, themes, cosmetics, …)?
- [ ] **Ladder and ranking:** which rating system? Seasons? Matchmaking?
- [ ] **Story Collection:** how many stories are there, are they available in all languages, and are they tied to a map or a theme?
- [ ] **Characters:** are they purely cosmetic, or do they have abilities?
- [ ] **Accounts:** what login method will be used?
- [ ] **Finished players in multiplayer:** they keep watching the board for now. And what if a player quits or disconnects mid-game: do they get a rank? (For now the computer plays on in their place and the character gets a normal place.)
- [ ] **Online:** a turn timer for connected but idle players; chat or emotes; spectator rules; what to do with a room that stays open for days.

## MVP / Prototype (draft)

**Goal:** a minimal playable version for testing the core loop: set up a game, roll the dice, move, trigger special squares, and race AI opponents to the finish.

### In scope
- **Platform:** desktop browser only.
- **Board:** three maps, **Map 42** (42 squares, zigzag, with snakes and ladders), **Classic 100** (the long 10 × 10 board) and **Spiral** (49 squares, a 7 × 7 spiral), all loaded from map files (see *Map file* and *The maps* below).
- **Players:** **2 to 6**, any mix of humans and AI, with at least one human (for example 5 humans, or 3 humans + 1 AI, or 1 human + 5 AI).
- **Game setup (the New Game window):** when the player clicks **Start Game** in the start menu, a pop-up window called **New Game** opens over the menu (Esc, Cancel, or a click outside closes it). It sets:
  - **Players:** like in Heroes of Might and Magic III, each of the six character slots (Lila, Luna, May, Jake, Alex, Zoro) is set to **Human**, **AI**, or **Empty**. The game needs 2–6 players and at least one Human. A **Random** button gives the same seats to random characters. Each row shows the **head** of the character (a round portrait with a ring in the character's color) on the left of the name. Characters are cosmetic.
  - **Map:** which map to play. The list shows every file in the `maps` folder by its `name` (the **default map**, Map 42, comes first, and the others follow sorted by name), and a new map file appears there by itself. Under the list, a **hint describes the chosen map**: its size and layout (for example "49 squares · 7 × 7 spiral") and a pill for every kind of square it has with the count (for example "Min Square ×8", "Mice Square ×3"). Hovering a pill says what that square does. The hint is **worked out from the map itself** (every square is asked what it is), so any future map, or any future kind of square, is listed automatically and nobody has to keep a list up to date.
  - **Items:** the item settings (starting items, and the bonus items switch with *Items per bonus*, *Bonus every X turns* and *First bonus on turn*), with a one-line summary of what they mean. See *Choosing items*.
  After **Start game**, every human chooses their starting items (when there are any), then the game starts.
  The window remembers the last choice (also the item settings), so "Change players" on the result screen reopens it as it was.
- **Several humans:** with **Start Game** they play **on the same screen, taking turns** ("hot-seat"). Each human clicks the dice on their own turn. To play on different computers use **Play Online** (see *Online play*).
- **Turn order:** follows the fixed character order (Lila → Luna → May → Jake → Alex → Zoro), whoever is Human or AI.
- **Movement:** D6 dice roll, then the character moves that many squares. AI players roll automatically on their turn (with a short pause so the player can follow).
- **Items:** the 3-slot item stash with the rules above, eight items, **Lucky Eight**, **Timo's Cannon**, **Energy Shield**, **Double Roll**, **Tiny Three**, **Snake Charm**, **Mud Puddle** and **Sticky Fingers** (see *Special items*), chosen by the players before the game and as bonus items during it (see *Choosing items*). There is no way to find items on the board yet, so the browser dev server has a shortcut: press **I** and a window lists the items available on the map. Click one to add it to the stash of the player whose turn it is (**Esc** or Close leaves without adding). This also lets you try the full-stash window. The items available on a map are listed in the map file (`items:`).
- **Special squares:** Min Square, 13 Womp Womp, the Mice Square, the Reroll square, the Gift Box, Quicksand and the Campfire only (behavior as described in Requirements). The 13 Womp Womp is always square 13. Without Little Story in the MVP, the square after a Min Square is a normal square.
- **Snakes and ladders:** as defined in the map file.
- **Square descriptions:** shown in the top left corner when the mouse is over a square (see Requirements).
- **Chain effects:** the limit of 10 effects per turn is implemented (see Requirements), although the MVP map never triggers it.
- **Finishing:** squares are numbered 1–42, the start is position 0, and reaching or passing 42 finishes. The game ends when only one player is left who has not finished (see Requirements).
- **Graphics:** the board has a **wooden board-game look** (see *Visual styles* below), with animations on the squares. The dice are still a simple placeholder.
- **Figures:** each player's figure is a flat round stand (wider than tall, in the character's color) with a paper cut-out of the character standing in it, like the cardboard figures of a board game. The six characters are drawn as anime-style teenagers (see *Character designs* below). The art is drawn in code (SVG) and is a first version that can be replaced by hand-made art later.
- **Figures on a square:** a single figure stands exactly in the center of its square. When several figures share a square, they are spread out equally around the center, and the others make room when one arrives or leaves.
- **Hotkeys:** Space rolls, 1 / 2 / 3 use the items, and all of them can be changed in Settings → Hotkeys (see *Game menus*).
- **Screens:** start menu (→ Settings → Hotkeys) → New Game window → game → result screen (winner, "play again", "change players", "main menu"). The start menu shows Start Game, Play Online, Character, Story Collection and Settings. **Start Game** (opens the New Game window), **Play Online** (entry window → lobby → game, see *Online play*) and **Settings** (Hotkeys only) work; Character and Story Collection are shown greyed out with "Coming soon".

### Out of scope
- Accounts, ladder and ranking (online play with friends exists, see *Online play*)
- All other special squares and all other special items (the eight items above exist). Items are found by choosing them (before the game, as bonus items and at a Gift Box); the Good or Bad square is not built.
- Other maps, themes, languages, and the story collection
- Rewards (coins, gems, wins)
- Sound and music
- Real isometric 3D graphics and visual effects
- Native mobile apps and an installable web app (the page itself works on phones, see *Phones and tablets*)
- Accounts, a database and automatic deploys (the server itself is online, see *Deployment*)

### Character designs
A first version, to be reviewed. Each character keeps the color used for the stand, the ring of the head in the New Game window, and the player list.

| Character | Color | Look |
|---|---|---|
| **Lila** | pink | Girl. Pink twin-tails with white bows, sailor-style school uniform with a pink skirt, big cheerful smile. |
| **Luna** | purple | Girl. Long dark-violet hair with a golden crescent-moon pin, purple cardigan, plaid skirt, black knee socks, calm. |
| **May** | green | Girl. Brown high ponytail with a green hair tie, round green glasses, green jacket with backpack straps, shorts, boots. |
| **Jake** | blue | Boy. Messy dark hair, white headphones, blue hoodie, jeans and white sneakers, relaxed smirk. |
| **Alex** | orange | Boy. Spiky orange hair with a sports headband, a band-aid on the cheek, orange track jacket, shorts, big grin. |
| **Zoro** | teal | Boy. Short dark-green hair, stern look, dark school-style coat with a long teal scarf, a wooden sword on the back. |

The genders and looks are only a proposal: the characters are cosmetic and can be changed freely.

**Taras (switched off for now).** A seventh character, a winged **arbiter** (a radiant guardian in the spirit of a holy judge-knight, but an original design): silver-white hair, golden eyes, a golden halo, big white and blue-grey wings with gold tips, white armor with gold trim and a golden sun on the chest, a navy tabard, and a glowing sword. The first version was thought to **look too feminine**, so he is **not in the game yet**: he cannot be picked, and the game still has six characters and 2 to 6 players. His drawing is kept in the code (`DISABLED_LOOKS` in `figureArt.ts`) and is tested, and the note at `CHARACTERS` in `rules/types.ts` says how to turn him on. He is to be redesigned (for example a more masculine face and build, shorter hair without the long locks) before he is turned on.

### Map file
Maps are defined in a plain-text file, so they can be edited by hand without touching the code. The MVP map lives in `maps/starter-42.yaml` and is called **Map 42** (its `name`). Every `.yaml` file in the `maps` folder is offered in the New Game window (and in the lobby of an online game), so a new map is just a new file (with its own `id` and `name`). The list starts with the **default map**, the one a new game or a new room starts with (the map file that says `default: true`; only one map can), and the others follow sorted by `name`. The page and the server build the list the same way (`parseMapFiles`), so they agree on the default.

**Format: YAML (recommended).** It allows comments (useful for noting why a snake is where it is), is easy to read and edit, and is validated when the game loads, with clear error messages. JSON would also work with exactly the same structure, but has no comments.

```yaml
# maps/starter-42.yaml
id: starter-42
name: Map 42

# The map a new game starts with (only one map can say this).
default: true

# Squares are numbered 1..squares. The start is position 0 and is not a square.
squares: 42

# Board drawing: a zigzag grid. Rows are derived (42 / 7 = 6 rows).
layout:
  type: zigzag        # row 1 runs left to right, row 2 right to left, ...
  columns: 7          # (the other layout is `spiral`, see below)

# A ladder moves the player up, a snake moves the player down.
ladders:
  - { from: 3,  to: 15 }
  - { from: 9,  to: 24 }
  - { from: 26, to: 37 }

snakes:
  - { from: 20, to: 6 }
  - { from: 29, to: 11 }
  - { from: 35, to: 21 }
  - { from: 40, to: 23 }

# Special squares. `type` is the square's ID in the game rules.
special:
  - { square: 7,  type: gift_box }
  - { square: 10, type: mice }
  - { square: 13, type: womp_womp }
  - { square: 18, type: min }
  - { square: 25, type: quicksand }
  - { square: 27, type: reroll }
  - { square: 30, type: mice }
  - { square: 33, type: min }
  - { square: 39, type: campfire }

# The items that can be found on this map (the dev "I" button offers these).
# Leave the list out to allow every item.
# (Map 42 and Classic 100 list all eight; the Spiral has no snakes, so it leaves out the Snake Charm.)
items:
  - lucky_eight
  - timos_cannon
  - energy_shield
  - double_roll
  - tiny_three
  - snake_charm
  - mud_puddle
  - sticky_fingers
```

**Layouts** (`layout.type`):
- `zigzag`: row 1 runs left to right, row 2 right to left, and so on. Rows = squares ÷ columns (rounded up).
- `spiral`: the squares start in the bottom left corner, run along the bottom row, up the right side, along the top, down the left side, and then wind inwards ring by ring. With a square grid of odd size, the last square (the finish) is right in the middle. The squares must **fill the grid**: `squares` must be a multiple of `columns` (49 squares in 7 columns is 7 × 7).

In both layouts the start is just before square 1, outside the grid.

**Walls (spiral only):** so that the path really looks like a spiral, the board draws low dark **walls** with a lighter top (they stand only a little above the squares, and go down to the bottom of the tiles so the sides of the squares along a wall are hidden). A wall stands on every edge between two neighbouring squares that are *not* next to each other along the path (so the path never crosses a wall), and there is a wall all around the board. The start is a **gate**: the wall is open where the start meets square 1. The walls are worked out from the layout (`wallsOf`), so any future spiral map gets them automatically. Walls are only decoration: they change no rule, and a zigzag map has none.

**Item IDs** (used in `items`): `lucky_eight`, `timos_cannon`, `energy_shield`, `double_roll`, `tiny_three`, `snake_charm`, `mud_puddle`, `sticky_fingers`. What an item *does* is defined in the game rules, not in the map file.

**Special square type IDs** (used in the `type` field): `min`, `womp_womp`, `little_story`, `helper`, `good_or_bad`, `the_x`, `reroll`, `tell_a_joke`, `miss_a_turn`, `swap_with_loser`, `mice`, `gift_box`, `quicksand`, `campfire`. What each square *does* (for example Min Square's 1–3 range) is defined in the game rules, not in the map file.

**Checks done when a map is loaded** (the game refuses to start and shows what is wrong):
- Every square number is between 1 and `squares`.
- A ladder's `to` is higher than its `from`, and a snake's `to` is lower.
- A square has only one role: a ladder start, a snake head, or a special square.
- Ladders and snakes do not start on square 0 or end beyond the last square.
- A snake or special square cannot sit on the last square, because reaching it finishes the game (a ladder may end there).
- A spiral fills its grid (`squares` is a multiple of `columns`).
- An item is not listed twice in `items`.
- Only one map of the folder has `default: true` (checked when the set of files is read).
- Unknown keys, unknown special square types and unknown item IDs are rejected, which catches typos.

### The maps

| Map | File | Squares | What is on it |
|---|---|---|---|
| **Map 42** | `maps/starter-42.yaml` | 42, zigzag, 7 × 6 | 3 ladders, 4 snakes, 13 Womp Womp, 2 Min Squares, 2 Mice Squares, 1 Reroll Square (27), **1 Gift Box (7), 1 Quicksand (25), 1 Campfire (39)** |
| **Classic 100** | `maps/classic-100.yaml` | 100, zigzag, 10 × 10 | 8 ladders (the last, 80 → 100, ends on the finish), 8 snakes, 13 Womp Womp, 3 Min Squares (27, 58, 84), 3 Mice Squares (22, 46, 71), 2 Reroll Squares (35, 68), 3 Gift Boxes (7, 41, 77), 3 Quicksand (38, 60, 91), 2 Campfires (31, 66). The long map: about 20 rounds with 2 players and 26 with 6 (Map 42 is about 11 to 16). |
| **Spiral** | `maps/spiral-49.yaml` | 49, spiral, 7 × 7, with walls | **No snakes or ladders.** 1 Womp Womp (square 13), 8 Min Squares (5, 12, 18, 28, 33, 37, 43, 47), 3 Mice Squares (8, 24, 39), 2 Reroll Squares (21, 29). The finish (49) is in the middle. |

**Design notes for the Spiral:** no Min Square has a special square in the 3 squares before it, so a Min Square never pushes a player onto another special square (the Mice Squares are 8, 24 and 39, the Womp Womp is 13). A test checks this and also that the map has exactly the squares listed above.

**Design notes for Classic 100** (a test checks them and the exact squares):
- Ladder tops and snake tails are on plain squares (so nothing chains). The 3 squares before each Min Square (24–26, 55–57, 81–83) have no snake head, ladder bottom or special square.
- Short and long ladders (+18 to +26) and snakes (−11 to −26) are mixed. The last ladder (80 → 100) ends on the finish, and the last snake (97 → 79) drops a player just before its foot.
- **Gift Boxes** (7, 41, 77): one early, one in the middle and one late, so items keep coming in a long game. **Quicksand** (38, 60, 91): 38 is one step after the top of the ladder 16 → 37; 91 is near the end. **Campfires** (31, 66): a rest from Timo's Cannon before the middle snakes, and one before the snake head on 67. The Campfire only matters when several humans play (the computer does not use items).
- Game length (400 computer-only games per size): a median of 20 / 26 / 27 rounds for 2 / 4 / 6 players, 10% to 90% of games between 13 and 35 rounds.

**Design notes for Map 42** (not enforced by the loader):
- Ladder tops and snake tails never sit on a special square or on the bottom of a ladder / head of a snake, so there are no chained effects.
- The 1–3 squares before each Min Square (15–17 and 30–32) contain no ladder bottoms or snake heads. The exception is **square 30, a Mice Square**: when the Min Square on 33 moves a player back 3, they land on 30 and the mouse visits them (a chained effect).
- **The new squares** (a test checks their places and that none of them is in the 3 squares before a Min Square, so a Min push never sets one off):
  - **Gift Box on 7:** early, right after the snake tail on 6: a present after the first setbacks. A first roll cannot reach it, so it is found on the second turn at the earliest.
  - **Quicksand on 25:** next to the ladder top on 24 (the ladder 9 → 24 drops a player one step before it) and right before the ladder bottom on 26 (26 → 37): being stuck there costs a shortcut.
  - **Campfire on 39:** after the ladder 26 → 37 (which lands a player two squares before it) and right before the snake head on 40 (40 → 23): a place to rest from Timo's Cannon before the last stretch.

Later, the same file can also hold per-map settings (for example the background music) and, for the full game, the rule that a Little Story square follows every Min Square.

### Visual styles (themes)

How the squares and the board look is decided by a **theme**, so new styles can be added without touching the game.

**Wooden board game (the default):** the squares are wooden tiles with visible grain, stained a color for the special squares (green ladder, red snake, orange Min Square, purple Womp Womp, grey Mice Square, pink Gift Box, tan Quicksand, stone-grey Campfire, gold Finish). They sit in a wooden tray (with a rim) on a wooden table, lit by warm light with soft shadows. The numbers are plain burned-in text, and every special square has a hand-painted picture:

| Square | Picture |
|---|---|
| Start | a green arrow (with a small deck for the start pad to lie on) |
| Finish | a gold medal with a star, and a flag |
| Ladder / Snake | a wooden ladder / a snake (the target square is written below, e.g. "▲ 15") |
| Min Square | an orange arrow pointing back |
| Womp Womp | a sad purple face |
| Mice Square | a mouse hole, and a wedge of cheese |
| Gift Box | a wrapped present with a ribbon and a bow |
| Quicksand | a swirl of sand with a few bubbles |
| Campfire | a small fire on crossed logs, in a ring of stones |
| Squares that are not working yet | a question mark |

**Where the numbers go (wooden theme):**
- A **plain square** has its number big, in the middle.
- Every **other square** has a picture in the middle, and its number is in the **same place on all of them**: a little way in from the corner nearest the camera (so a figure standing in the middle does not hide it, and the low walls of a spiral do not cut into the digits).
- Where a **ladder or snake leads** ("▲ 15", "▼ 21") is written at the left corner of its square.
- The **Finish has no number** (it is the end). The **Start** has the word START under its arrow.
- The picture on a square is wider than the tile (`FACE_UNITS` in `theme/types.ts`), so that it reaches the corners of the diamond the tile makes on screen. A theme places text with that in mind: a point is inside the tile when |right| + |up| is at most 0.66 tile units.

On a spiral map the walls are dark wood with a light top rail.

**Classic:** the first look of the game (flat colored tiles with the number written on them, no shadows, no tray). It is kept as a second theme, and shows that a theme is only a set of choices. Open the game with `?theme=classic` at the end of the address to see it.

**Animations** (the same in every theme; a theme only chooses the colors):
- **Hover:** the square under the mouse lifts a little and glows (it does not lift while a figure stands on it).
- **Landing:** when a figure lands on a square, the square dips like a pressed key and springs back, and a little dust rises. A figure hopping over squares presses each one lightly.
- **Min Square:** dust is kicked up when a figure is thrown back from it. The arrow on the square nudges backwards every few seconds.
- **Womp Womp:** a swirl of purple smoke when a figure is sent back to the start. The sad face sways and the square glows purple.
- **Mice Square:** now and then a mouse peeks out of the hole and looks around (not while a figure stands on the square). Cheese crumbs fly when a mouse steals an item.
- **Gift Box:** every few seconds the box hops and wiggles and sparkles fly out (not while a figure stands on it). When a player opens it, the square dips and confetti and sparkles fly.
- **Quicksand:** ripples spread over the sand and bubbles rise and pop. A figure that stops on it **sinks** a little into the square (it stays lower while stuck), wobbles and blows bubbles when its roll is too low, and splashes sand when it pulls free.
- **Campfire:** the square glows warm and flickers, sparks rise and a wisp of smoke drifts up.
- **Finish:** the flag waves, the square glows gold and sparkles float up.
- **Start:** the arrow bobs forward.
- **Squares that are not working yet:** a slow golden glow.

**Adding a style later:** a theme is one file (the lights, the tile materials, how the top of a square is painted, the pictures, the base the board sits on, the colors of walls, ladders, snakes and effects) plus one line in the list of themes. Every kind of square must have an entry for its picture (or "none"), so a new kind of square cannot be added without deciding how it looks in every theme. Choosing a theme in the game itself (Settings > Theme) is not built yet.

### Phones and tablets
The game works in a phone or tablet browser (tested in Chrome's phone mode; real devices and Safari still need a try). Desktop is unchanged.
- **Layout:** a narrow window or a tablet held upright puts the board on top and the side panel (players, dice, roll button, log) below it. A phone held sideways keeps the panel on the right, slimmer. The windows (menu, New Game, lobby, result) fit small screens and scroll inside if they are too tall. The page respects the notch and the home bar.
- **Touch controls:** tap the **Roll** button (or a die to keep it after a Double Roll); tap a square to read what it does (shown for a few seconds); **pinch** the board to zoom in and **drag** with one finger to move it (useful on the spiral map); tap an item once to read what it does and **a second time to use it** (so a tap cannot use one by accident); Timo's Cannon: tap a square with a player on it, then tap it again to fire. Hints say "tap" instead of "press"; the hotkey badges are hidden.
- **Lighter 3D on phones:** fewer pixels (pixel ratio at most 1.5) and a smaller shadow map.
- **Sleeping phone:** when the page comes back (unlocked screen, network back), it checks the connection at once (`ping`/`pong`) and reconnects without waiting, instead of staying stuck on a dead connection. The game screen is rebuilt after a reconnect, so the message log and the zoom start fresh.
- **Not done:** installing it as an app (home-screen icon, full screen), haptics, and a screen that stays awake during a game.

### Tech stack
- **Language:** TypeScript everywhere (client and server).
- **Game rules:** a standalone TypeScript module with **no browser code**. It takes the map, the players, and a dice source, and returns the result of each turn. This is the part that later moves to the server. The dice source is injected, so tests can use fixed rolls. The rules handle any number of players (2–6) and the "last player left" ending, and are tested with 3 or more players, even though the MVP only plays with 2.
- **Map files:** YAML, read with a YAML library and validated with a schema (for example zod) when loaded.
- **Client:** Vite + Three.js with an orthographic (isometric-style) camera, using flat boxes as placeholders. This matches the final 3D isometric direction, so graphics can be upgraded without changing the game logic.
- **UI screens** (game setup, result): plain HTML/CSS on top of the canvas.
- **Tests:** Vitest for the rules module.
- **Server:** Node.js with plain HTTP and WebSockets (`ws`), reusing the same rules module and host code (`src/host`). Messages are JSON, checked with zod. Server-side dice use Node's `crypto`, so players cannot predict them. Run with `tsx`, no build step for the server.
- **Dev:** `npm run dev` starts the game server (restarting when its code or a map changes) and the Vite page server together. Vite passes `/ws` to the server.

### Done criteria
The MVP is finished when:
1. The game opens in a desktop browser with a start menu (Start Game works, the other entries are disabled). Start Game opens the New Game window where each character slot can be set to Human, AI, or Empty (2–6 players, at least one Human), with a Random button for the characters.
2. All players start at position 0 and take turns in character order.
3. Each human, on their own turn (also when several humans share the screen), clicks the dice, sees the D6 result, and the token moves that many squares.
4. AI players play their turns automatically.
5. Ladders and snakes move the token correctly, as defined in the map file.
6. Min Square moves the token back 1–3 squares (random), and 13 Womp Womp sends it to the start.
7. The game ends when only one player is left who has not finished, shows the final ranking, and offers "play again".
8. The maps are loaded from the `maps` folder (Map 42, Classic 100 and the Spiral to choose from), and an invalid map gives a clear error.
9. Automated tests cover movement, finishing and ranking, ladders, snakes, both special squares, the chain limit, turn order, and map validation, using fixed dice rolls.

### Questions for the MVP
None at the moment.

## Development

```bash
npm install        # once
npm run dev        # the game server (port 3001) and the page (http://localhost:5173), together
npm test           # all tests (Vitest)
npm run typecheck  # TypeScript, including checks that rules/protocol/host have no browser or Node code, and the server no browser code
npm run build      # production build of the page into dist/
npm start          # one program: the game server also serves the built page (after npm run build) at http://localhost:3001
```

**Playing online on your own computer:** run `npm run dev`, open http://localhost:5173, click **Play Online**, **Create a game**, and send the link to a friend. To try it alone, open the link in a second tab with `&as=bob` added (a second identity). Friends on the same network: start with `HOST=0.0.0.0 npm start` (after `npm run build`) and send them `http://<your-ip>:3001/?room=CODE`. Settings of the server (environment variables): `PORT` (3001), `HOST` (127.0.0.1 = this computer only), `SNAKES_DEV=1` (developer shortcuts such as the **I** key), `MAPS_DIR`, `STATIC_DIR`, `ALLOWED_ORIGINS`.

### Deployment (Fly.io)
The game runs on [Fly.io](https://fly.io) as the app `square-go` in Frankfurt (`fra`; Amsterdam is closed for new machines): https://square-go.fly.dev, and at https://snakes.ibgp.uk (DNS records at Cloudflare, set to "DNS only"; Fly issues and renews the HTTPS certificate).
- **What runs:** one Docker image (`Dockerfile`): the built page plus the server compiled to one JavaScript file (`npm run build:server`, esbuild). One always-on machine, `shared-cpu-1x` with 512 MB (`fly.toml`). Fly ends TLS (HTTPS / `wss://`) and forwards to port 8080; `/health` is the health check.
- **One machine only:** rooms live in the server's memory, so a second machine would be a separate world. Always deploy with `--ha=false`. A deploy restarts the server and ends games that are running.
- **Deploy:** `fly deploy --ha=false --remote-only` (Fly builds the image on its own servers; needs `flyctl` and `fly auth login`). The installer at https://fly.io/install.sh gives a prebuilt `flyctl`.
- **Settings:** in `fly.toml` (`[env]`): `HOST=0.0.0.0`, `PORT=8080`, `ALLOWED_ORIGINS` (pages that may connect; add a new domain here).
- **Domain:** `fly certs add <name>`, then add the `A` and `AAAA` records it prints (`fly ips list`); `fly certs check <name>` shows progress.
- **Look at it:** `fly status`, `fly logs`, `curl https://square-go.fly.dev/health`.
- **Check the image locally:** `docker build -t square-go .` then `docker run --rm -p 8080:8080 square-go` (Podman works too).

## Notes
- Custom icon/model for coins.

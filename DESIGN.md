# Game Design Document — Platformer Improvement

## Game Concept

A 2D side-scrolling platformer where the player navigates a horizontally-scrolling level, collecting coins and two special tools (a key and a cutter) that unlock gated areas of the level. The player must avoid water hazards and reach the flag at the far end of the level. Bushes and a treasure chest act as barriers that become passable only after collecting the corresponding tool.

## Screen & Viewport

| Property | Value |
|----------|-------|
| Game canvas | 1440 × 900 pixels |
| Tile size | 18 × 18 pixels |
| Level dimensions | 120 × 20 tiles (2160 × 360 world pixels) |
| Camera zoom | 3.0× |
| Camera lerp | 0.25 (both X and Y) |
| Camera deadzone | 50 × 50 pixels |
| Camera follows | Player sprite |
| Camera bounds | Full tilemap extents (0, 0) to (widthInPixels, heightInPixels) |
| World physics bounds | Same as camera bounds |
| Player constrained to world bounds | Yes (collideWorldBounds) |

The camera viewport shows approximately a 480×300 pixel window of the world at any given time. The level scrolls horizontally as the player moves right.

## Background

A single parallax background image fills the viewport and scrolls at 30% of the camera speed horizontally (scrollFactor 0.3, 1.0), creating a depth illusion. The background is rendered behind all other objects (depth -1).

## Player Avatar

### Sprite

- **Atlas**: `platformer_characters`
- **Default frame**: `tile_0000.png` (idle/stand frame)
- **Origin**: default (0.5, 0.5) — centered
- **Spawn position**: Tile (3, 15) → world coordinates (54, 270)

### Animations

| Animation | Frames | Frame Rate | Loop | Notes |
|-----------|--------|------------|------|-------|
| idle | `tile_0000.png` | — | yes | Single-frame static pose |
| walk | `tile_0000.png` → `tile_0001.png` | 15 fps | yes | Two-frame walk cycle |
| jump | `tile_0001.png` | — | no | Single-frame midair pose |

Animation priority per frame:
1. If the player is not touching the ground (`body.blocked.down === false`): play **jump** (overrides walk/idle)
2. If left or right arrow is held: play **walk**
3. Otherwise: play **idle**

The player sprite is flipped horizontally to face the direction of movement:
- Moving right: **flipped** (`setFlip(true, false)`)
- Moving left: **not flipped** (`resetFlip()`)

### Movement Physics

| Property | Value | Notes |
|----------|-------|-------|
| Gravity Y | 1000 | Applied every physics step |
| Horizontal acceleration | 200 | Applied while arrow key is held |
| Horizontal drag | 500 | Applied when no arrow key is held (deceleration) |
| Jump velocity | -300 (upward) | Applied instantaneously on jump input |
| Max jumps | 2 | Double-jump; counter resets when landing |
| Jump input | `cursors.up` on-press only | Not held-to-jump; must press each time |

Movement model: When an arrow key is held, the player accelerates at 200 px/s² in that direction. When no key is held, acceleration is set to 0 and a drag of 500 is applied, causing rapid deceleration. Because drag (500) exceeds acceleration (200), the player stops quickly when keys are released — there is no icy-sliding feel.

### Jump System

- The player can jump up to **2 times** before needing to land.
- A `jumps` counter increments on each jump and resets to 0 when the player lands on any solid surface (ground, moving platform, treasure, or bush while it's still solid).
- Landing detection uses `body.blocked.down`, which correctly detects tilemap collisions (as opposed to `body.touching`, which does not).
- Each jump applies the same vertical velocity (-300).

## Level Structure

The level is defined by a Tiled map editor project, exported as JSON (`.tmj`). There is one level in the game.

### Tilemap Properties

| Property | Value |
|----------|-------|
| Format | Tiled JSON export (`.tmj`) |
| Map size | 120 columns × 20 rows |
| Tile size | 18 × 18 pixels |
| Tileset name (in Tiled) | `kenny_tilemap_packed` |
| Tileset image | `tilemap_packed.png` |
| Tileset image size | 360 × 162 pixels |
| Tileset columns | 20 |
| Tileset total tiles | 180 |
| Second tileset | `tilemap_backgrounds` (firstgid 181) — loaded but not used |

### Tile Layers

| Layer Name | Type | Purpose |
|------------|------|---------|
| `back` | Tile layer | Background decoration layer (not rendered in current implementation) |
| `Ground-n-Platforms` | Tile layer | Primary collision layer; contains solid ground, platforms, water, and flag tiles |

### Tile Custom Properties (defined in tileset)

These boolean properties are set on individual tiles in the tileset and drive game behavior:

| Property | Tile IDs (0-based) | Effect |
|----------|-------------------|--------|
| `collides` | 0-3, 20-23, 40-43, 47-50, 60-63, 80-83, 90-92, 100-103, 120-123, 140-143, 153-156 | Player collides with these tiles (solid ground/platforms) |
| `water` | 33, 53, 73 | Kills the player on contact |
| `flag` | 111, 131 | Triggers victory on contact |
| `bushes` | 16-19, 36-39, 56-59, 76-79 | Visual indicator; bushes block the player until the cutter is collected |
| `key` | 27 | Visual indicator; tile 27 represents a key item in the tileset |
| `platform` | 146 | Visual indicator; tile 146 is the moving platform tile graphic |
| `leder` | 51 (false), 71 (true) | Ladder tiles (not used in gameplay) |

**Collision rule**: Tiles with `collides: true` form solid geometry. The ground layer collision is driven entirely by this property — the implementation calls `setCollisionByProperty({ collides: true })` on the tile layer.

### Object Layers

Objects are placed in Tiled as point or rectangle objects on separate object layers. Each object layer populates a category of game entity.

#### `platform` (5 objects) — Moving Platforms

| Property | Value |
|----------|-------|
| Object name | `platform` |
| Sprite | `tilemap_sheet`, frame 146 |
| Physics | Dynamic body, immovable, no gravity |
| Custom property | `height` (integer) — controls oscillation distance |

Each platform oscillates vertically. A platform at world position Y with `height` value H moves from Y to `Y - 18*H` and back. The tween duration is `25 * 18 * H` milliseconds (linear easing, yoyo, infinite repeat). The `height` values in this level are: 3, 4, 4, 5, 6.

**Collision**: The player collides with moving platforms as solid objects. When standing on one, the jump counter resets to 0 (allowing jumps from platforms). **Note**: The platforms move via tween rather than physics velocity, so the player does not ride with the platform — they may slide off horizontally as the platform moves vertically.

#### `coins` (73 objects) — Collectible Coins

| Property | Value |
|----------|-------|
| Object name | `coins` |
| Sprite | `tilemap_sheet`, frame 151 |
| Physics | Static body |
| Collection method | Overlap (not collider — player passes through) |

On overlap with the player:
1. The coin sprite is destroyed
2. A spark particle effect fires at the coin's position
3. The coin sound plays
4. The coin counter increments by 1
5. The HUD text updates

#### `keys` (3 objects) — Key and Cutter Items

| Property | Value |
|----------|-------|
| Object name | `keys` or `cutter` (determines group assignment) |
| Sprite | `tilemap_sheet`, frame from per-object `frame` property |
| Physics | Dynamic body, immovable, no gravity |
| Origin | (0, 1) — bottom-left aligned to Tiled coordinates |

Objects in this layer are split into two groups based on their `name` field:
- **name = `"keys"`** → added to the key group (1 object in this level, frame 27)
- **name = `"cutter"`** → added to the cutter group (2 objects in this level, frame 7)

Each object has a custom `frame` property (integer) that specifies which tilemap_sheet frame to display.

**Key collection** (overlap):
1. The key sprite is destroyed
2. `haveKey` flag is set to true
3. The tool collection sound plays
4. The treasure's solid collider is removed and replaced with an overlap — the treasure can now be collected

**Cutter collection** (overlap):
1. The cutter sprite is destroyed
2. `haveCutter` flag is set to true (only on first cutter collected)
3. The tool collection sound plays
4. The bushes' solid collider is removed and replaced with an overlap — bushes can now be destroyed on contact

#### `treasure` (1 object) — Locked Treasure Chest

| Property | Value |
|----------|-------|
| Object name | `treasure` |
| Sprite | `tilemap_sheet`, frame 28 |
| Physics | Static body |
| Initial behavior | Solid collider (blocks the player; player can stand on it) |
| Behavior after key collected | Overlap (player passes through; treasure is collected) |

On overlap after the key is collected:
1. The treasure sprite is destroyed
2. The coin counter increments by 30
3. The HUD text updates

#### `bushes` (48 objects) — Destructible Bushes

| Property | Value |
|----------|-------|
| Object name | `bush` |
| Sprite | `tilemap_sheet`, frame from per-object `frame` property |
| Physics | Dynamic body, immovable, no gravity |
| Origin | (0, 1) — bottom-left aligned to Tiled coordinates |
| Initial behavior | Solid collider (blocks the player; player can stand on them) |
| Behavior after cutter collected | Overlap (player passes through; bush is destroyed) |

On overlap after the cutter is collected:
1. The bush sprite is destroyed
2. The bush destruction sound plays

Each bush object has a custom `frame` property (integer) specifying which tilemap_sheet frame to display. Frame values used in this level include: 36, 37, 56, and others from the `bushes` tile property range (16-19, 36-39, 56-59, 76-79).

### Water and Flag (Tile-based Detection)

Water and flag are not object layers — they are tiles within the `Ground-n-Platforms` tile layer that have custom properties. Detection is done by checking the tile at the player's current world position each frame.

**Water** (tile IDs 33, 53, 73 → GIDs 34, 54, 74; 136 water tiles in the level):
- When the player's position overlaps a tile with `water: true`, the game-over sequence triggers.
- Water appears as a hazard at the bottom of the level (rows 18-19) and in some pits.

**Flag** (tile IDs 111, 131 → GIDs 112, 132; 2 flag tiles at column 100):
- When the player's position overlaps a tile with `flag: true`, the victory sequence triggers.
- The flag is located near the far right end of the level, at approximately column 100.

## Game Systems

### Collection / Inventory System

The game tracks two inventory flags:

| Flag | Initial | Set By | Unlocks |
|------|---------|--------|---------|
| `haveKey` | false | Collecting any object named `"keys"` | Treasure chest collection |
| `haveCutter` | false | Collecting the first object named `"cutter"` | Bush destruction |

These are boolean flags — collecting additional cutters has no additional effect. There is only one key in the level.

### Coin Counter

- Starts at 0.
- Each coin collected: +1.
- Treasure collected: +30.
- Displayed as HUD text fixed to the top-left corner of the camera viewport.
- The final coin count is shown in the victory message.

### Barrier / Gating System

The level uses a collider-swap pattern to implement gates:

| Barrier | Blocks Player? | Condition to Unlock | After Unlocking |
|---------|---------------|---------------------|-----------------|
| Treasure chest | Yes (solid collider) | Collect the key | Becomes overlap; player collects it for +30 coins |
| Bushes | Yes (solid collider) | Collect the cutter | Become overlap; player destroys them on contact |

Before unlocking, these objects act as walls the player can stand on. After unlocking, they become passable — the player walks through/over them, destroying them.

### Game Over (Death)

Triggered when the player overlaps a water tile. Sequence:
1. `gameOver` flag set to true (prevents re-triggering)
2. "fail" sound plays
3. Background music stops
4. Player velocity set to (0, 0)
5. Player physics body disabled
6. "YOU ARE DEAD" text displayed at camera center
7. Player presses R to restart the scene

### Victory

Triggered when the player overlaps a flag tile. Sequence:
1. `gameEnd` flag set to true (prevents re-triggering)
2. "victory" sound plays
3. Background music stops
4. Player velocity set to (0, 0)
5. Player physics body disabled
6. "YOU'VE REACH THE END / WITH COLLECTING [N] COINS! / PRESS R TO RESTART" text displayed at camera center
7. Player presses R to restart the scene

Once `gameEnd` is true, the `update()` loop short-circuits with an early return, so no further player input is processed except the R key.

### Restart

Pressing R at any time stops the background music and restarts the entire scene from scratch (all state resets: coins, inventory, object positions, etc.).

## Visual Effects

### Coin Collection Burst

- **Emitter**: Single particle emitter, stopped by default
- **Frames**: `spark_06.png` from the `kenny-particles` multi-atlas
- **Scale**: 0.07 → 0.1 (slightly grows)
- **Lifespan**: 1000 ms
- **Alpha**: 1.0 → 0.1 (fades out)
- **Trigger**: `emitParticleAt(coin.x, coin.y)` — fires a burst at the coin's last position when collected

### Walking Dust

- **Emitter**: Single particle emitter, stopped by default
- **Frames**: `smoke_03.png`, `smoke_09.png` from `kenny-particles`
- **Scale**: 0.03 → 0.1 (grows)
- **Lifespan**: 350 ms
- **Alpha**: 1.0 → 0.1 (fades out)
- **Intended behavior**: Start when the player walks, stop when idle; particles follow the player's feet
- **Current status**: The emitter is created but never started/stopped in the update loop — the walking VFX does not actually display in the current implementation

### Water Bubbles

- **Emitter**: One continuous particle emitter per water surface tile
- **Frames**: `circle_02.png`, `circle_03.png` from `kenny-particles`
- **Emit zone**: Random point within a rectangle covering the tile's world position (tile.x×18, row 19×18, width 18, height 18)
- **Scale**: 0.02 → 0.04 (small bubbles that grow slightly)
- **Lifespan**: `170 * waterDepth` ms, where `waterDepth` is the number of consecutive water tiles above the surface tile
- **Frequency**: 600 ms between emissions
- **Alpha**: 1.0 → 0.1 (fades out)
- **Speed Y**: -10 to -50 (bubbles rise upward at random speeds)
- **Runs continuously**: Yes, starts immediately on creation

Water bubble emitters are only created for water tiles at row 19 (the bottom row of the map). For each such tile, the system counts how many water tiles exist above it in the same column to determine `waterDepth`, which scales the bubble lifespan (deeper water = longer-lived bubbles, suggesting they rise from greater depth).

## Audio

| Sound Key | File | Trigger |
|-----------|------|---------|
| `backGround` | `backGround.mp3` | Loops continuously from scene start (volume 0.5) |
| `coinCollects` | `coinCollects.mp3` | Each coin collected |
| `toolsCollects` | `toolsCollect.mp3` | Key or cutter collected |
| `bushes` | `bushesSound.mp3` | Each bush destroyed (after cutter collected) |
| `fail` | `failSound.mp3` | Player touches water |
| `victory` | `victory.mp3` | Player touches flag |

Background music stops on death or victory. It restarts from the beginning on scene restart.

## UI Elements

All text uses white fill, black stroke (thickness 6).

| Element | Font Size | Position | Text | Visible |
|---------|-----------|----------|------|---------|
| Coin counter | 16px | Top-left of camera viewport (fixed scrollFactor 0,0) | `"COINS: [N]"` (updates on collection) | Always |
| Death message | 25px | Center of camera viewport | `"YOU ARE DEAD \n PRESS R TO RESTART"` | Only after death |
| Victory message | 25px | Center of camera viewport | `"YOU'VE REACH THE END \n WITH COLLECTING [N] COINS! \n PRESS R TO RESTART"` | Only after victory |

All text objects have origin set to (0.5, 0.5) — centered anchor — and are positioned at the camera's world-view center when displayed.

## Input

| Input | Action |
|-------|--------|
| Left arrow | Accelerate left |
| Right arrow | Accelerate right |
| Up arrow (press) | Jump (if jumps remaining < 2) |
| R | Restart scene |
| D | Toggle physics debug visualization |

Arrow keys are the only movement controls. There is no gamepad support, no touch controls, and no WASD alternative.

## Art Assets

### Tileset: `tilemap_packed.png`

- Source: Kenney "1-Bit Pack" or similar tilemap pack
- Image: 360 × 162 pixels
- Individual tile size: 18 × 18 pixels
- Layout: 20 columns × 9 rows = 180 tiles
- Used as: tilemap image (for the Ground-n-Platforms layer), spritesheet (for object-layer sprites like coins, keys, platforms, bushes, treasure)
- Tileset name in Tiled: `kenny_tilemap_packed`
- Loaded twice: once as a plain image (`tilemap_tiles` key) for the tilemap renderer, once as a spritesheet (`tilemap_sheet` key, frameWidth 18, frameHeight 18) for individual object sprites

### Character Atlas: `tilemap-characters-packed.png` + `tilemap-characters-packed.json`

- Source: Kenney "Shape Characters" pack
- Texture atlas format (JSON hash)
- 27 frames total, named `tile_0000.png` through `tile_0026.png`
- Frame naming: prefix `tile_`, 4-digit zero-padded index, `.png` suffix
- Player uses frames 0 and 1 only
- The atlas is a multi-frame texture, not individual sprite files

### Particle Atlas: `kenny-particles.json` + `kenny-particles-0.png` through `kenny-particles-4.png`

- Source: Kenney "Particle Pack"
- Multi-atlas format: the JSON references multiple PNG sprite sheets
- 16 frames total: `circle_01.png`–`circle_05.png`, `dirt_01.png`–`dirt_03.png`, `fire_01.png`–`fire_02.png`, `flame_01.png`–`flame_06.png`, `smoke_03.png`, `smoke_09.png`, `spark_05.png`, `spark_06.png`
- Frames used in this game: `spark_06.png` (coin burst), `smoke_03.png` + `smoke_09.png` (walking dust), `circle_02.png` + `circle_03.png` (water bubbles)

### Background: `background.png`

- Sky/cloud background image
- Rendered as a tileSprite at 1640 × 900 pixels
- Parallax: scrolls at 30% of camera speed horizontally, 100% vertically
- Depth: -1 (behind all other objects)

### Audio Files

All audio is MP3 format, located in the `assets/` directory:
- `backGround.mp3` — looping background music
- `coinCollects.mp3` — coin pickup chime
- `toolsCollect.mp3` — key/cutter pickup sound
- `bushesSound.mp3` — bush destruction rustle
- `failSound.mp3` — death sound
- `victory.mp3` — victory fanfare

### Level File: `platformer-level-1.tmj`

- Tiled map editor JSON export
- Contains two tile layers (`back`, `Ground-n-Platforms`) and five object layers (`platform`, `coins`, `bushes`, `keys`, `treasure`)
- Embeds tile property definitions from the `kenny_tilemap_packed` tileset (collides, water, flag, bushes, key, platform, leder properties)
- A second tileset `tilemap_backgrounds` (firstgid 181) is referenced but not used

### Tilemap File (alternate format): `platformer-level-1.tmx`

- An XML-format Tiled export of the same level
- Not used by the game at runtime (the `.tmj` JSON version is loaded instead)

### Tileset Definition: `tilemap_packed.tsx`

- Tiled tileset definition file (XML)
- Defines tile properties (collides, water, flag, etc.)
- Referenced by the `.tmj` file when opened in Tiled
- Not loaded at runtime — the `.tmj` embeds the relevant tile properties directly

## Object-to-Frame Reference

The following frames from `tilemap_sheet` (i.e., `tilemap_packed.png` indexed as a spritesheet with 18×18 frames) are used for game objects:

| Object Type | Frame Index | Notes |
|-------------|-------------|-------|
| Coin | 151 | Gold coin graphic |
| Moving platform | 146 | Platform tile graphic |
| Treasure chest | 28 | Chest graphic |
| Key | 27 | Per-object `frame` property; key objects use frame 27 |
| Cutter | 7 | Per-object `frame` property; cutter objects use frame 7 |
| Bush | varies | Per-object `frame` property; values include 36, 37, 56, etc. (from the `bushes` tile range) |

Frame indices correspond to tile positions in the 20-column spritesheet: `frame = row * 20 + column`.

## Scene Flow

The game has two scenes that run in sequence:

1. **Load scene**: Preloads all assets, creates the three player animations (walk, idle, jump), then immediately transitions to the Platformer scene.
2. **Platformer scene**: The main game. Runs the gameplay loop (`update()`) every frame until the player dies or wins, at which point only the R key is responsive.

There is no title screen, menu, or level-select screen. The game starts directly in the level.

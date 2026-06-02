// Platformer scene: the main gameplay loop. Handles player movement,
// tile-based collision, object-layer entities (coins, keys, bushes,
// platforms, treasure), particle effects, audio, camera, and UI.

class Platformer extends Phaser.Scene {
    constructor() {
        super("platformerScene");
    }

    // ─── CREATE ───────────────────────────────────────────────────
    create() {
        // Game state flags
        this.gameOver = false;
        this.gameEnd = false;
        this.haveKey = false;
        this.haveCutter = false;
        this.coins = 0;
        this.jumps = 0;

        // Input
        this.cursors = this.input.keyboard.createCursorKeys();
        this.rKey = this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.R);
        this.dKey = this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.D);

        // Tilemap & layers
        this.setupTilemap();

        // Background parallax
        this.setupBackground();

        // Player
        this.setupPlayer();

        // Camera
        this.setupCamera();

        // Object-layer entities
        this.setupPlatforms();
        this.setupCoins();
        this.setupKeys();
        this.setupTreasure();
        this.setupBushes();

        // Colliders (must be created after all physics bodies exist)
        this.setupColliders();

        // Particle effects
        this.setupParticles();

        // Water bubbles
        this.setupWaterBubbles();

        // HUD
        this.setupHUD();

        // Audio
        this.setupAudio();
    }

    // ─── TILEMAP & TILE LAYERS ───────────────────────────────────
    setupTilemap() {
        this.map = this.add.tilemap("platformer-level-1", 18, 18);

        // Primary tileset — name must match the tileset name in the Tiled JSON
        this.tileset = this.map.addTilesetImage(
            "kenny_tilemap_packed",  // name in Tiled JSON
            "tilemap_tiles"          // Phaser cache key for tilemap_packed.png
        );

        // The "back" decoration layer exists in the tmj but is not rendered
        // per DESIGN.md (the second tileset tilemap_backgrounds uses 24x24 tiles
        // which don't match the map's 18x18 tile size).

        // Primary collision layer — contains ground, platforms, water, and flag tiles
        this.groundLayer = this.map.createLayer("Ground-n-Platforms", this.tileset, 0, 0);

        // Enable collision on tiles that have the custom property "collides: true"
        this.groundLayer.setCollisionByProperty({ collides: true });

        // Set world physics bounds to the tilemap size
        this.physics.world.setBounds(
            0, 0,
            this.map.widthInPixels,
            this.map.heightInPixels
        );
    }

    // ─── PARALLAX BACKGROUND ─────────────────────────────────────
    setupBackground() {
        // TileSprite fills the viewport; scrolls at 30% of camera horizontally
        this.bgImage = this.add.tileSprite(
            0, 0,
            1640, 900,
            "background"
        );
        this.bgImage.setOrigin(0, 0);
        this.bgImage.setDepth(-1);
        this.bgImage.setScrollFactor(0.3, 1.0);
    }

    // ─── PLAYER SETUP ────────────────────────────────────────────
    setupPlayer() {
        // Spawn at tile (3, 15) → world coords (54, 270)
        this.player = this.physics.add.sprite(54, 270, "platformer_characters", "tile_0000.png");

        // Physics properties per DESIGN.md
        this.player.setGravityY(1000);
        this.player.setCollideWorldBounds(true);

        // Track whether the player was on the ground last frame for landing detection
        this.wasOnGround = false;
    }

    // ─── CAMERA ──────────────────────────────────────────────────
    setupCamera() {
        this.cameras.main.setBounds(
            0, 0,
            this.map.widthInPixels,
            this.map.heightInPixels
        );
        this.cameras.main.startFollow(this.player);
        this.cameras.main.setZoom(3.0);
        this.cameras.main.setLerp(0.25, 0.25);
        this.cameras.main.setDeadzone(50, 50);
    }

    // ─── MOVING PLATFORMS ────────────────────────────────────────
    setupPlatforms() {
        this.platformGroup = this.physics.add.group({ immovable: true, allowGravity: false });

        // Retrieve platform objects from the "platform" object layer
        const platformObjects = this.map.getObjectLayer("platform").objects;

        for (const obj of platformObjects) {
            // Create a sprite using the platform frame (146)
            // GID 147 in Tiled = frame 146 (0-based) because firstgid is 1
            const frame = obj.gid - 1;
            const plat = this.physics.add.sprite(obj.x, obj.y, "tilemap_sheet", frame);
            // Tiled places GID objects by bottom-left corner, so align accordingly
            plat.setOrigin(0, 1);

            // Dynamic body, immovable (so player can stand on it), no gravity
            plat.setImmovable(true);
            plat.body.setAllowGravity(false);

            // Read the custom "height" property controlling oscillation distance
            let heightProp = 4; // default
            if (obj.properties) {
                for (const prop of obj.properties) {
                    if (prop.name === "height") {
                        heightProp = prop.value;
                    }
                }
            }

            // Oscillate vertically from Y to Y - 18*heightProp
            // Duration formula: 25 * 18 * heightProp ms
            const duration = 25 * 18 * heightProp;
            this.tweens.add({
                targets: plat,
                y: obj.y - 18 * heightProp,
                duration: duration,
                ease: "Linear",
                yoyo: true,
                repeat: -1
            });

            this.platformGroup.add(plat);
        }
    }

    // ─── COINS ──────────────────────────────────────────────────
    setupCoins() {
        this.coinGroup = this.physics.add.group();

        const coinObjects = this.map.getObjectLayer("coins").objects;

        for (const obj of coinObjects) {
            // Coins use GID 152 → frame 151
            const frame = obj.gid - 1;
            // Tiled places objects by bottom-left corner when GID is set;
            // Phaser sprites are centered by default, so offset accordingly
            const coin = this.physics.add.sprite(
                obj.x + obj.width / 2,
                obj.y - obj.height / 2,
                "tilemap_sheet",
                frame
            );
            coin.setImmovable(true);
            coin.body.setAllowGravity(false);
            this.coinGroup.add(coin);
        }
    }

    // ─── KEYS & CUTTERS ──────────────────────────────────────────
    setupKeys() {
        this.keyGroup = this.physics.add.group();
        this.cutterGroup = this.physics.add.group();

        // The "key" object layer in the .tmj contains both keys and cutters,
        // distinguished by their "name" field
        const keyObjects = this.map.getObjectLayer("keys").objects;

        for (const obj of keyObjects) {
            const frame = obj.gid - 1;
            const sprite = this.physics.add.sprite(obj.x, obj.y, "tilemap_sheet", frame);
            sprite.setOrigin(0, 1); // Bottom-left aligned to Tiled coordinates
            sprite.setImmovable(true);
            sprite.body.setAllowGravity(false);

            if (obj.name === "key" || obj.name === "keys") {
                this.keyGroup.add(sprite);
            } else if (obj.name === "cutter") {
                this.cutterGroup.add(sprite);
            }
        }
    }

    // ─── TREASURE CHEST ──────────────────────────────────────────
    setupTreasure() {
        this.treasureGroup = this.physics.add.group();

        const treasureObjects = this.map.getObjectLayer("treasure").objects;

        for (const obj of treasureObjects) {
            const frame = obj.gid - 1;
            const treasure = this.physics.add.sprite(obj.x, obj.y, "tilemap_sheet", frame);
            treasure.setOrigin(0, 1);
            treasure.setImmovable(true);
            treasure.body.setAllowGravity(false);
            this.treasureGroup.add(treasure);
        }

        // Initially, the treasure is solid (collider). We'll swap to overlap
        // when the key is collected (see collectKey).
        this.treasureCollider = this.physics.add.collider(
            this.player, this.treasureGroup
        );
    }

    // ─── BUSHES ──────────────────────────────────────────────────
    setupBushes() {
        this.bushGroup = this.physics.add.group({ immovable: true, allowGravity: false });

        const bushObjects = this.map.getObjectLayer("bushes").objects;

        for (const obj of bushObjects) {
            const frame = obj.gid - 1;
            const bush = this.physics.add.sprite(obj.x, obj.y, "tilemap_sheet", frame);
            bush.setOrigin(0, 1);
            bush.setImmovable(true);
            bush.body.setAllowGravity(false);
            this.bushGroup.add(bush);
        }

        // Initially bushes are solid (collider). Swap to overlap when cutter collected.
        this.bushCollider = this.physics.add.collider(
            this.player, this.bushGroup
        );
    }

    // ─── COLLIDERS & OVERLAPS ────────────────────────────────────
    setupColliders() {
        // Player vs. ground tiles
        this.physics.add.collider(this.player, this.groundLayer);

        // Player vs. moving platforms (jump counter resets in handleLanding
        // via body.blocked.down, which detects platform collisions correctly)
        this.physics.add.collider(this.player, this.platformGroup);

        // Player overlaps coins (passes through, collects on contact)
        this.physics.add.overlap(this.player, this.coinGroup, this.collectCoin, null, this);

        // Player overlaps key group
        this.physics.add.overlap(this.player, this.keyGroup, this.collectKey, null, this);

        // Player overlaps cutter group
        this.physics.add.overlap(this.player, this.cutterGroup, this.collectCutter, null, this);

        // Treasure and bush colliders are created in their setup methods above.
        // Overlaps for after-unlock are added dynamically in collectKey/collectCutter.
    }

    // ─── PARTICLE EFFECTS ────────────────────────────────────────
    setupParticles() {
        // Coin collection burst — single spark particle
        this.coinEmitter = this.add.particles(0, 0, "kenny-particles", {
            frame: "spark_06.png",
            scale: { start: 0.07, end: 0.1 },
            lifespan: 1000,
            alpha: { start: 1.0, end: 0.1 },
            emitting: false  // fires on demand via emitParticleAt()
        });

        // Walking dust — smoke puffs at player's feet
        this.dustEmitter = this.add.particles(0, 0, "kenny-particles", {
            frame: ["smoke_03.png", "smoke_09.png"],
            scale: { start: 0.03, end: 0.1 },
            lifespan: 350,
            alpha: { start: 1.0, end: 0.1 },
            emitting: false,
            follow: this.player,
            followOffset: { x: 0, y: this.player.height / 2 }
        });
    }

    // ─── WATER BUBBLES ──────────────────────────────────────────
    setupWaterBubbles() {
        const TILE_SIZE = 18;
        const bottomRow = this.map.height - 1; // Row 19 (0-indexed)

        // Scan every tile in the bottom row for water tiles
        for (let col = 0; col < this.map.width; col++) {
            const tile = this.groundLayer.getTileAt(col, bottomRow);

            if (tile && tile.properties.water) {
                // Count water depth: how many consecutive water tiles exist above
                let waterDepth = 0;
                for (let row = bottomRow; row >= 0; row--) {
                    const aboveTile = this.groundLayer.getTileAt(col, row);
                    if (aboveTile && aboveTile.properties.water) {
                        waterDepth++;
                    } else {
                        break;
                    }
                }

                // Create a continuous bubble emitter at this tile's world position
                this.add.particles(
                    col * TILE_SIZE + TILE_SIZE / 2,  // center X of tile
                    bottomRow * TILE_SIZE + TILE_SIZE / 2,  // center Y of tile
                    "kenny-particles",
                    {
                        frame: ["circle_02.png", "circle_03.png"],
                        emitZone: {
                            type: "random",
                            source: new Phaser.Geom.Rectangle(0, 0, TILE_SIZE, TILE_SIZE)
                        },
                        scale: { start: 0.02, end: 0.04 },
                        lifespan: 170 * waterDepth,
                        frequency: 600,
                        alpha: { start: 1.0, end: 0.1 },
                        speedY: { min: -50, max: -10 },
                        emitting: true
                    }
                );
            }
        }
    }

    // ─── HUD ─────────────────────────────────────────────────────
    setupHUD() {
        // Coin counter fixed to the camera viewport
        this.coinText = this.add.text(
            this.cameras.main.worldView.x + 10,
            this.cameras.main.worldView.y + 10,
            "COINS: 0",
            {
                fontSize: "16px",
                fill: "#FFFFFF",
                stroke: "#000000",
                strokeThickness: 6
            }
        );
        this.coinText.setScrollFactor(0, 0);
        this.coinText.setDepth(100);
    }

    // ─── AUDIO ───────────────────────────────────────────────────
    setupAudio() {
        this.bgMusic = this.sound.add("backGround", { volume: 0.5, loop: true });
        this.bgMusic.play();
    }

    // ─── COLLECTION HANDLERS ────────────────────────────────────

    // Collect a coin: destroy sprite, spark VFX, increment counter, play sound
    collectCoin(player, coin) {
        // Save position before destroying the sprite
        const coinX = coin.x;
        const coinY = coin.y;
        coin.destroy();
        this.coinEmitter.emitParticleAt(coinX, coinY);
        this.sound.play("coinCollects");
        this.coins++;
        this.coinText.setText("COINS: " + this.coins);
    }

    // Collect the key: destroy sprite, set flag, swap treasure collider → overlap
    collectKey(player, key) {
        key.destroy();
        this.haveKey = true;
        this.sound.play("toolsCollects");

        // Remove the solid collider on the treasure and add a passable overlap
        if (this.treasureCollider) {
            this.treasureCollider.destroy();
            this.treasureCollider = null;
        }
        this.treasureOverlap = this.physics.add.overlap(
            this.player, this.treasureGroup, this.collectTreasure, null, this
        );
    }

    // Collect a cutter: destroy sprite, set flag (first only), swap bush collider → overlap
    collectCutter(player, cutter) {
        cutter.destroy();

        // Only process the first cutter collected
        if (!this.haveCutter) {
            this.haveCutter = true;
            this.sound.play("toolsCollects");

            // Remove solid collider on bushes and add passable overlap
            if (this.bushCollider) {
                this.bushCollider.destroy();
                this.bushCollider = null;
            }
            this.bushOverlap = this.physics.add.overlap(
                this.player, this.bushGroup, this.destroyBush, null, this
            );
        }
    }

    // Collect the treasure chest (only reachable after key is collected)
    collectTreasure(player, treasure) {
        treasure.destroy();
        this.coins += 30;
        this.coinText.setText("COINS: " + this.coins);
    }

    // Destroy a bush on contact (only reachable after cutter is collected)
    destroyBush(player, bush) {
        bush.destroy();
        this.sound.play("bushes");
    }

    // ─── TILE-BASED DETECTIONS ────────────────────────────────────

    // Check if the player overlaps a tile with a given custom property
    isOnTileProperty(propName) {
        // Get the tile at the player's center position
        const playerTileX = this.groundLayer.worldToTileX(this.player.x);
        const playerTileY = this.groundLayer.worldToTileY(this.player.y);
        const tile = this.groundLayer.getTileAt(playerTileX, playerTileY);
        return tile && tile.properties[propName];
    }

    // ─── GAME OVER (DEATH) ──────────────────────────────────────
    triggerDeath() {
        this.gameOver = true;

        this.sound.play("fail");
        this.bgMusic.stop();

        // Freeze the player
        this.player.setVelocity(0, 0);
        this.player.body.enable = false;

        // Display death text at camera center
        const cx = this.cameras.main.worldView.centerX;
        const cy = this.cameras.main.worldView.centerY;

        this.deathText = this.add.text(cx, cy, "YOU ARE DEAD\nPRESS R TO RESTART", {
            fontSize: "25px",
            fill: "#FFFFFF",
            stroke: "#000000",
            strokeThickness: 6,
            align: "center"
        });
        this.deathText.setOrigin(0.5, 0.5);
        this.deathText.setScrollFactor(0, 0);
        this.deathText.setDepth(200);
    }

    // ─── VICTORY ─────────────────────────────────────────────────
    triggerVictory() {
        this.gameEnd = true;

        this.sound.play("victory");
        this.bgMusic.stop();

        // Freeze the player
        this.player.setVelocity(0, 0);
        this.player.body.enable = false;

        // Display victory text at camera center
        const cx = this.cameras.main.worldView.centerX;
        const cy = this.cameras.main.worldView.centerY;

        this.victoryText = this.add.text(
            cx, cy,
            "YOU'VE REACH THE END\nWITH COLLECTING " + this.coins + " COINS!\nPRESS R TO RESTART",
            {
                fontSize: "25px",
                fill: "#FFFFFF",
                stroke: "#000000",
                strokeThickness: 6,
                align: "center"
            }
        );
        this.victoryText.setOrigin(0.5, 0.5);
        this.victoryText.setScrollFactor(0, 0);
        this.victoryText.setDepth(200);
    }

    // ─── UPDATE ──────────────────────────────────────────────────
    update() {
        // Early return if the game has ended (death or victory)
        if (this.gameEnd || this.gameOver) {
            // Only the R key is responsive after game end
            if (Phaser.Input.Keyboard.JustDown(this.rKey)) {
                this.bgMusic.stop();
                this.scene.restart();
            }
            return;
        }

        // R key always restarts during normal gameplay too
        if (Phaser.Input.Keyboard.JustDown(this.rKey)) {
            this.bgMusic.stop();
            this.scene.restart();
            return;
        }

        // D key toggles physics debug visualization
        if (Phaser.Input.Keyboard.JustDown(this.dKey)) {
            if (this.physics.world.debugGraphic) {
                this.physics.world.debugGraphic.clear();
                this.physics.world.debugGraphic.setVisible(
                    !this.physics.world.debugGraphic.visible
                );
            } else {
                this.physics.world.createDebugGraphic();
            }
        }

        // --- Player movement ---
        this.handleMovement();

        // --- Jump counter reset on landing ---
        this.handleLanding();

        // --- Player animation ---
        this.handleAnimation();

        // --- Tile-based hazard detection ---
        this.handleTileDetection();

        // --- Walking dust VFX ---
        this.handleDustVFX();
    }

    // ─── MOVEMENT HANDLER ────────────────────────────────────────
    handleMovement() {
        const ACCELERATION = 200;
        const DRAG = 500;
        const JUMP_VELOCITY = -300;
        const MAX_JUMPS = 2;

        // Horizontal movement
        if (this.cursors.left.isDown) {
            this.player.setAccelerationX(-ACCELERATION);
            this.player.resetFlip(); // Facing left = not flipped
        } else if (this.cursors.right.isDown) {
            this.player.setAccelerationX(ACCELERATION);
            this.player.setFlip(true, false); // Facing right = flipped
        } else {
            // No key held: zero acceleration, apply drag for quick stop
            this.player.setAccelerationX(0);
            this.player.setDragX(DRAG);
        }

        // Jump: on-press only (not held), up to MAX_JUMPS times
        if (Phaser.Input.Keyboard.JustDown(this.cursors.up) && this.jumps < MAX_JUMPS) {
            this.player.setVelocityY(JUMP_VELOCITY);
            this.jumps++;
        }
    }

    // ─── LANDING DETECTION ───────────────────────────────────────
    handleLanding() {
        // body.blocked.down correctly detects tilemap collisions
        const onGround = this.player.body.blocked.down;

        if (onGround && !this.wasOnGround) {
            // Just landed — reset jump counter
            this.jumps = 0;
        }
        this.wasOnGround = onGround;
    }

    // ─── ANIMATION HANDLER ──────────────────────────────────────
    handleAnimation() {
        // Priority: jump > walk > idle
        if (!this.player.body.blocked.down) {
            this.player.play("jump", true);
        } else if (this.cursors.left.isDown || this.cursors.right.isDown) {
            this.player.play("walk", true);
        } else {
            this.player.play("idle", true);
        }
    }

    // ─── TILE DETECTION (WATER & FLAG) ──────────────────────────
    handleTileDetection() {
        // Check if player is touching a water tile
        if (this.isOnTileProperty("water") && !this.gameOver) {
            this.triggerDeath();
        }

        // Check if player is touching a flag tile
        if (this.isOnTileProperty("flag") && !this.gameEnd) {
            this.triggerVictory();
        }
    }

    // ─── DUST VFX HANDLER ───────────────────────────────────────
    handleDustVFX() {
        // Walking dust: start emitting when walking on ground, stop otherwise
        const isWalking = this.player.body.blocked.down &&
            (this.cursors.left.isDown || this.cursors.right.isDown);

        if (isWalking) {
            this.dustEmitter.emitting = true;
        } else {
            this.dustEmitter.emitting = false;
        }
    }
}

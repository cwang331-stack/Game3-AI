// Load scene: preloads all game assets and creates player animations,
// then immediately transitions to the Platformer scene.
class Load extends Phaser.Scene {
    constructor() {
        super("loadScene");
    }

    preload() {
        // --- Tilemap assets ---
        // The .tmj file is the Tiled JSON export containing level layout and object layers
        this.load.tilemapTiledJSON("platformer-level-1", "assets/platformer-level-1.tmj");

        // Tileset image loaded as a plain image for the tilemap renderer
        this.load.image("tilemap_tiles", "assets/tilemap_packed.png");

        // Same tileset loaded as a spritesheet for individual object sprites
        // (coins, keys, platforms, bushes, treasure use frames from this sheet)
        this.load.spritesheet("tilemap_sheet", "assets/tilemap_packed.png", {
            frameWidth: 18,
            frameHeight: 18
        });

        // --- Character atlas ---
        // Texture atlas (JSON hash format) for the player avatar
        this.load.atlas(
            "platformer_characters",
            "assets/tilemap-characters-packed.png",
            "assets/tilemap-characters-packed.json"
        );

        // --- Particle atlas (multi-atlas with 5 sprite sheets) ---
        this.load.multiatlas(
            "kenny-particles",
            "assets/kenny-particles.json",
            "assets"
        );

        // --- Background ---
        this.load.image("background", "assets/background.png");

        // --- Audio ---
        this.load.audio("backGround", "assets/backGround.mp3");
        this.load.audio("coinCollects", "assets/coinCollects.mp3");
        this.load.audio("toolsCollects", "assets/toolsCollect.mp3");
        this.load.audio("bushes", "assets/bushesSound.mp3");
        this.load.audio("fail", "assets/failSound.mp3");
        this.load.audio("victory", "assets/victory.mp3");
    }

    create() {
        // Create the three player animations from the character atlas.
        // Frames are named tile_XXXX.png (zero-padded 4-digit index).
        this.animatorCreate("idle", "tile_0000.png", "tile_0000.png", 1, -1);
        this.animatorCreate("walk", "tile_0000.png", "tile_0001.png", 15, -1);
        this.animatorCreate("jump", "tile_0001.png", "tile_0001.png", 1, -1);

        // Transition directly to the gameplay scene
        this.scene.start("platformerScene");
    }

    // Helper to create an animation from a start frame to an end frame
    // in the platformer_characters atlas. Frames are named sequentially:
    // tile_0000.png, tile_0001.png, etc.
    animatorCreate(animKey, startFrame, endFrame, frameRate, repeat) {
        this.anims.create({
            key: animKey,
            frames: this.anims.generateFrameNames("platformer_characters", {
                prefix: "tile_",
                start: parseInt(startFrame.match(/\d+/)[0]),
                end: parseInt(endFrame.match(/\d+/)[0]),
                suffix: ".png",
                zeroPad: 4
            }),
            frameRate: frameRate,
            repeat: repeat
        });
    }
}

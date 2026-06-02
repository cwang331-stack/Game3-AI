// main.js: Phaser game configuration and boot.
// Creates the game instance and registers the Load and Platformer scenes.

const config = {
    type: Phaser.AUTO,
    width: 1440,
    height: 900,
    parent: "phaser-game",
    pixelArt: true,
    physics: {
        default: "arcade",
        arcade: {
            debug: false
        }
    },
    scene: [Load, Platformer]
};

const game = new Phaser.Game(config);

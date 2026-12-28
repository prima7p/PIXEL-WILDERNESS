const express = require('express');
const { createAuthMiddleware } = require('../middleware/auth');
const ITEMS = require('../config/items');
const RECIPES = require('../config/recipes');
const BUILDINGS = require('../config/buildings');
const { MONSTERS } = require('../config/monsters');
const { QUESTS, ACHIEVEMENTS } = require('../config/quests');
const { BIOMES, CHARACTER_CLASSES, SKIN_COLORS, TILE_SIZE, CHUNK_TILES, WORLD_CHUNKS } = require('../config/gameConfig');

function createRoomRoutes(roomManager, repo) {
  const router = express.Router();
  const requireAuth = createAuthMiddleware(repo);

  // Shared read-only game catalog for UI rendering (zero secrets)
  router.get('/catalog', (_req, res) => {
    res.json({
      items: ITEMS,
      recipes: RECIPES,
      buildings: BUILDINGS,
      monsters: MONSTERS,
      quests: QUESTS,
      achievements: ACHIEVEMENTS,
      biomes: BIOMES,
      classes: CHARACTER_CLASSES,
      skins: SKIN_COLORS,
      world: {
        tileSize: TILE_SIZE,
        chunkTiles: CHUNK_TILES,
        worldChunks: WORLD_CHUNKS
      }
    });
  });

  router.get('/rooms', (_req, res) => {
    res.json({ rooms: roomManager.listPublicRooms() });
  });

  router.get('/worlds', requireAuth, (req, res) => {
    res.json({ worlds: repo.listWorldsByHost(req.user.id, 20) });
  });

  return router;
}

module.exports = createRoomRoutes;

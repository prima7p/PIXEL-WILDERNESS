export interface UserInfo {
  id: number;
  username: string;
  isGuest: boolean;
}

export interface PlayerProfile {
  id: number;
  userId: number;
  name: string;
  characterClass: string;
  skinColor: string;
  level: number;
  xp: number;
}

export interface ItemDef {
  id: string;
  name: string;
  category: string;
  rarity: string;
  maxStack: number;
  description: string;
  equipSlot?: 'weapon' | 'armor' | 'tool';
  damage?: number;
  defense?: number;
  maxHpBonus?: number;
  gatherPower?: number;
  hungerRestore?: number;
  thirstRestore?: number;
  hpRestore?: number;
  staminaRestore?: number;
  curePoison?: boolean;
  buildingType?: string;
}

export interface RecipeDef {
  id: string;
  outputItem: string;
  outputQty: number;
  category: string;
  ingredients: Record<string, number>;
}

export interface BuildingDef {
  id: string;
  name: string;
  isTower: boolean;
  solid: boolean;
  passableByPlayers: boolean;
  maxHp: number;
  cost: Record<string, number>;
  upgradeCost?: Record<string, number>;
  maxLevel?: number;
  damage?: number;
  range?: number;
  fireRateMs?: number;
  splashRadius?: number;
  slowFactor?: number;
  slowDurationMs?: number;
  burnDps?: number;
  burnDurationMs?: number;
  chainCount?: number;
  chainRadius?: number;
  evolutionNames?: string[];
  apexSkill?: string;
  description: string;
}

export interface CatalogData {
  items: Record<string, ItemDef>;
  recipes: RecipeDef[];
  buildings: Record<string, BuildingDef>;
  monsters: Record<string, { id: string; name: string; biome: string; isBoss: boolean; maxHp: number }>;
  quests: Array<{ code: string; title: string; description: string }>;
  achievements: Array<{ code: string; title: string; description: string }>;
  biomes: Record<string, { id: string; name: string; difficulty: number; description: string }>;
  classes: Record<string, { id: string; name: string; bonus: string }>;
  skins: Array<{ id: string; name: string; hex: string }>;
}

export interface InventorySlot {
  itemId: string;
  quantity: number;
  metadata?: Record<string, unknown>;
}

export interface InventoryData {
  inventoryId: number;
  capacity: number;
  hotbar: number[];
  slots: Array<InventorySlot | null>;
}

export interface EquipmentState {
  weapon?: string | null;
  armor?: string | null;
  tool?: string | null;
}

export interface PlayerState {
  id: number;
  name: string;
  characterClass: string;
  skinColor: string;
  level: number;
  xp: number;
  xpNeeded: number;
  hp: number;
  maxHp: number;
  stamina: number;
  maxStamina: number;
  hunger: number;
  maxHunger: number;
  thirst: number;
  maxThirst: number;
  temperature: number;
  x: number;
  y: number;
  facing: string;
  anim: string;
  alive: boolean;
  mounted?: boolean;
  mountTier?: number;
  biome: string;
  poisoned: boolean;
  equipment: EquipmentState;
  defense: number;
  stats?: {
    kills?: number;
    bossesKilled?: number;
    built?: number;
    visitedBiomes?: string[];
    discoveredWaystones?: string[];
  };
}

export interface MonsterState {
  uid: string;
  type: string;
  name: string;
  isBoss: boolean;
  disposition?: 'passive' | 'neutral' | 'hostile' | 'tamed';
  tameLabel?: string | null;
  ownerPlayerId?: number | null;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  state: string;
  slowed?: boolean;
  burning?: boolean;
}

export interface BuildingState {
  uid: string;
  type: string;
  name: string;
  isTower: boolean;
  ownerPlayerId: number | null;
  ownerName?: string | null;
  gridX: number;
  gridY: number;
  x: number;
  y: number;
  rotation: number;
  level: number;
  hp: number;
  maxHp: number;
  targetMode?: string;
  kills?: number;
  nextUpgradeCost?: Record<string, number> | null;
  storage?: Array<InventorySlot | null>;
  state?: { ready?: boolean; readyAt?: number };
}

export interface ResourceNodeState {
  uid: string;
  type: string;
  name: string;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  depleted: boolean;
}

export interface LootDropState {
  uid: string;
  x: number;
  y: number;
  itemId: string;
  quantity: number;
}

export interface SurvivalState {
  dayNumber: number;
  timeOfDay: number;
  timeLabel: string;
  phase: string;
  isNight: boolean;
  weather: string;
}

export interface WaveHordeState {
  id: string;
  waveNumber: number;
  portalId: string;
  lane: string;
  biome: string;
  name: string;
  x: number;
  y: number;
  remaining: number;
  maxCount: number;
  state: 'marching' | 'breaching';
  etaSec: number;
}

export interface OverviewMapData {
  size: number;
  step: number;
  biomes: string[];
  mapTiles?: number;
  terrainSize?: number;
  tilesEncoded?: string;
  baseHalfTiles?: number;
  concentricRings?: Array<{ id: string; name: string; minR: number; maxR: number; color: string }>;
  regions?: Array<{ id: string; gx: number; gy: number; name: string; biome: string; lv: string; x: number; y: number }>;
  spawn?: { x: number; y: number };
  chokepoints?: Array<{ id: string; lane: string; name: string; x: number; y: number }>;
  wavePortals?: Array<{
    id: string;
    lane: string;
    name: string;
    biome: string;
    x: number;
    y: number;
    waypoints?: Array<{ x: number; y: number }>;
  }>;
  waystones?: Array<{ id: string; name: string; biome: string; kind: string; x: number; y: number }>;
  bossShrines: Array<{ bossType: string; biome: string; name: string; x: number; y: number }>;
  subBiomes?: Array<{ id: string; name: string; icon: string; color: string; radius: number; x: number; y: number }>;
}

export interface ChunkData {
  chunkX: number;
  chunkY: number;
  biome: string;
  tiles: number[];
}

export interface WorldInitPayload {
  worldId: number;
  worldName: string;
  seed: number;
  selfPlayerId: number;
  overviewMap: OverviewMapData;
  survival: SurvivalState;
  buildings: BuildingState[];
  monsters: MonsterState[];
  loot: LootDropState[];
  players: PlayerState[];
}

export interface WorldSnapshotPayload {
  t: number;
  survival: SurvivalState;
  players: PlayerState[];
  monsters: MonsterState[];
  bosses: Array<{ uid: string; type: string; name: string; x: number; y: number; hp: number; maxHp: number }>;
  hordes?: WaveHordeState[];
}

export interface QuestProgress {
  questId: number;
  code: string;
  title: string;
  description: string;
  category: string;
  targetCount: number;
  rewardXp: number;
  rewardItems: Record<string, number>;
  progress: number;
  completed: boolean;
  claimed: boolean;
}

export interface RoomMember {
  userId: number;
  playerId: number;
  displayName: string;
  characterClass: string;
  skinColor: string;
  isHost: boolean;
}

export interface RoomState {
  code: string;
  name: string;
  worldId: number;
  worldName: string;
  seed: number;
  hostUserId: number;
  maxPlayers: number;
  status: 'lobby' | 'playing';
  settings: { difficulty: string; dayLengthSec: number };
  players: RoomMember[];
}

export interface PublicRoomSummary {
  code: string;
  name: string;
  worldName: string;
  seed: number;
  playerCount: number;
  maxPlayers: number;
  status: string;
  difficulty: string;
}

export interface GameSettings {
  masterVolume: number;
  bgmVolume: number;
  sfxVolume: number;
  muted: boolean;
  showMinimap: boolean;
  showDamageNumbers: boolean;
  shadowsEnabled: boolean;
  uiScale: number;
  vfxIntensity: 'low' | 'medium' | 'high';
  reducedMotion: boolean;
  showPerfOverlay: boolean;
}

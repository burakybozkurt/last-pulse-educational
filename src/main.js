import * as THREE from 'three';
import {
  WORLD,
  VEHICLE,
  VEHICLE_MODELS,
  VEHICLE_UPGRADES,
  VEHICLE_PART_META,
  ECONOMY,
  TRADER_NPC,
  CHECKPOINT_RESTRICTIONS_ENABLED,
  VEHICLE_FIRE_ENABLED,
  CHECKPOINT_GATES,
  FINAL_GOAL_REQUIRED_NPCS,
  PLAYER,
  HORDE,
  ZONES,
  BOTTLE,
  FIRE_RING,
  ZOMBIE_AI,
  DIFFICULTY_PRESETS,
  getDifficultyConfig,
  getLevelConfig as getTerrainLevelConfig,
} from './config.js';
import { SoundFX } from './audio.js';
import { icon } from './ui/icons.js';
import { buildWorld, updateWorldProps, cullWorldByCamera, disposeWorld } from './world/worldBuilder.js';
import { disposeObject3D, markShared } from './utils/dispose.js';
import { RiverAndBridge } from './world/bridge.js';
import { CheckpointGateManager } from './world/checkpoints.js';
import {
  RIVER_CONFIG,
  getDistanceToRoad,
  getRoadCenterX,
  getRoadYaw,
  getTrailHalfWidth,
  getTerrainHeight,
  setBridgeLowered,
} from './world/terrain.js';
import { EscapeVehicle, createDetachedPartMesh } from './entities/vehicle.js';
import { createSurvivorMeshParts } from './entities/characterMeshes.js';
import { PlayerCharacter } from './entities/player.js';
import { ZombieManager } from './entities/zombie.js';
import { SurvivorManager } from './entities/survivor.js';
import { TraderManager } from './entities/trader.js';
import { PetDogManager } from './entities/petDog.js';
import { LuckyHelperManager } from './entities/luckyHelper.js';
import { NpcAISystem } from './systems/npcAI.js';
import { BottleSystem } from './systems/bottle.js';
import { FireRingSystem } from './systems/fireRing.js';
import { ParticleSystem } from './systems/particles.js';
import { TireTrackManager } from './systems/tireTracks.js';
import { CameraRig } from './systems/cameraRig.js';
import { FpMouseLook } from './systems/fpMouseLook.js';
import { OcclusionClearer } from './systems/occlusionClear.js';
import { AdaptiveQuality } from './systems/adaptiveQuality.js';
import { PostFX } from './systems/postFX.js';
import { WeatherSystem } from './systems/weather.js';
import { HordeWall } from './entities/hordeWall.js';
import { Tutorial, isTutorialDone } from './systems/tutorial.js';
import { createSupplyPickup } from './world/props.js';
import { updateFieldGarages } from './world/fieldGarage.js';
import { FieldGaragePanel } from './ui/fieldGaragePanel.js';
import { FinaleDirector } from './systems/finale.js';
import { AchievementManager } from './systems/achievements.js';
import { GamepadInput } from './systems/gamepad.js';
import { AmbientAudio } from './systems/ambientAudio.js';
import { MinimapRadar } from './systems/minimap.js';
import { TimeOfDaySystem, TIME_PRESETS, pickLevelTimeOfDay } from './systems/timeOfDay.js';
import { IntroCinematic } from './systems/introCinematic.js';
import { BaseDiscoveryCinematic } from './systems/baseDiscoveryCinematic.js';
import {
  SkillLoadoutManager,
  SKILL_DEFS,
  getPoolForMode,
  formatKeyLabel,
} from './systems/skillLoadout.js';
import { SaveManager } from './systems/saveManager.js';
import {
  GarageBaseScene,
  BASE_CABIN_DOOR_POS,
  BASE_GARAGE_BENCH_POS,
  BASE_EXIT_GATE_POS,
} from './base/garageScene.js';
import {
  CabinInteriorScene,
  CABIN_EXIT_POS,
  CABIN_SCIENTIST_POS,
} from './base/cabinScene.js';
import {
  MATERIAL_DEFS,
  MATERIAL_IDS,
  BASE_STAGES,
  LEVELS,
  addMaterials,
  canAfford,
  createEmptyMaterials,
  getBaseStage,
  getNextBaseStage,
  getLevelConfig,
  getLevelStatus,
  getUpgradeStatus,
  getVehicleUnlockStatus,
} from './data/progressionCatalog.js';

const GARAGE_SWATCHES = [
  { name: 'Çöl Okra', hex: 0xd97925, css: '#d97925' },
  { name: 'Orman Yeşili', hex: 0x4e731e, css: '#4e731e' },
  { name: 'Kutup Turkuaz', hex: 0x27948d, css: '#27948d' },
  { name: 'Kurtarma Kırmızısı', hex: 0xd64c3b, css: '#d64c3b' },
  { name: 'Taktik Gri', hex: 0x3b444c, css: '#3b444c' },
  { name: 'Kum Beji', hex: 0xc9a96e, css: '#c9a96e' },
];

class VadiKacisiGame {
  constructor() {
    this.container = document.getElementById('canvas-root');
    this.sound = new SoundFX();
    this.ambient = new AmbientAudio(this.sound);

    // Renderer
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.container.appendChild(this.renderer.domElement);

    // Scene & Atmosphere matching moodboard daylight haze
    this.scene = new THREE.Scene();
    this.level = 1;
    this.levelSeed = Math.floor(Math.random() * 0x7fffffff);
    this.levelTimePreset = pickLevelTimeOfDay(this.level, this.levelSeed, null);
    this.timeOfDay = new TimeOfDaySystem(this.levelTimePreset.t);
    this.skyColor = this.timeOfDay.state.skyColor.clone();
    this.fogColor = this.timeOfDay.state.fogColor.clone();
    this.scene.background = this.skyColor.clone();
    this.scene.fog = new THREE.Fog(this.fogColor.getHex(), this.timeOfDay.state.fogNear, this.timeOfDay.state.fogFar);

    // Camera
    this.camera = new THREE.PerspectiveCamera(54, window.innerWidth / window.innerHeight, 0.2, 420);
    this.cameraRig = new CameraRig(this.camera);

    // Warm Daylight + Cool Shadow Lighting
    this.hemiLight = new THREE.HemisphereLight(0xd9ecff, 0x627a34, 0.92);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xfff5dc, 1.55);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.camera.near = 10;
    this.sunLight.shadow.camera.far = 210;
    const d = 64;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0005;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    // Persistent Save / Base Progression
    this.saveManager = new SaveManager();
    this.difficultyId = this.saveManager.state.difficulty || 'normal';
    this.difficultyConfig = getDifficultyConfig(this.difficultyId);
    this.graphicsQuality = this.saveManager.state.graphicsQuality || 'medium';
    this.postFX = new PostFX(this.renderer, { quality: this.graphicsQuality });
    this._beatPhase = 0;
    this.selectedModelId = this.saveManager.state.selectedModelId;
    this.selectedUpgrades = { ...this.saveManager.state.selectedUpgrades };
    this.selectedPaintHex = this.saveManager.state.selectedPaintHex;
    this.selectedLevelId = this.saveManager.state.selectedLevelId;
    this.activeLevelConfig = getLevelConfig(this.selectedLevelId);
    this.level = this.activeLevelConfig?.order || 1;
    this.levelSeed = this.activeLevelConfig?.seed ?? this.levelSeed;
    this.runLoot = createEmptyMaterials();

    this.ownedUpgrades = new Set(this.saveManager.state.unlockedUpgrades || []);

    // Dedicated 3D Base / Garage Hub Scene & Walkable 3D Cabin Workshop Interior (separate from playable Levels!)
    this.garageBase = new GarageBaseScene({
      baseLevel: this.saveManager.state.baseLevel,
      modelId: this.selectedModelId,
      upgrades: this.selectedUpgrades,
      paintHex: this.selectedPaintHex,
    });
    this.cabinInterior = new CabinInteriorScene({
      baseLevel: this.saveManager.state.baseLevel,
    });

    this.radar = new MinimapRadar(document.getElementById('minimap'));
    this.occluder = new OcclusionClearer();
    this._dynResScale = 1;
    this.adaptiveQuality = new AdaptiveQuality({ onDowngrade: (avgMs) => this._autoDowngradeQuality(avgMs) });

    // Pointer aim tracking for bottle throws on foot
    this._raycaster = new THREE.Raycaster();
    this._pointerNdc = new THREE.Vector2();
    this._hasPointerAim = false;
    this._aimTarget = new THREE.Vector3();
    this._aimPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    this._footSplashTimer = 0;

    // Lazily created 3D Opening Cinematic (frees 2048x2048 shadow map, vehicle & forest when not playing!)
    this.introCinematic = null;
    this.baseDiscoveryCinematic = new BaseDiscoveryCinematic({
      garageBase: this.garageBase,
      sound: this.sound,
      onComplete: () => this._enterBaseAfterDiscovery(),
    });
    this._pendingDiscoverySummary = null;
    this._introReturnToRun = false;
    this._introTargetAfter = 'playing';
    this._hasPlayedIntroThisSession = false;

    // Reusable scratch objects & render-loop caches (zero per-frame allocations)
    this._tmpSkyColor = new THREE.Color();
    this._tmpFogColor = new THREE.Color();
    this._tmpTintColor = new THREE.Color();
    this._cullOpts = { encounters: null, zombies: null, bridge: null, checkpoints: null, mirrorRearZ: null };
    this._lastContextPromptHtml = '';
    this._lastCabinModeIcon = false;
    this._activeFlyAnims = new Set();
    this._pauseRendered = false;
    this._boundLoop = () => this._loop();
    this._detachedRingGeo = markShared(new THREE.RingGeometry(0.65, 0.85, 16));
    this._detachedRingMat = markShared(new THREE.MeshBasicMaterial({ color: 0xfacc15, side: THREE.DoubleSide }));

    // Game State: splash | title | base | base_discovery | cabin | cabin_ui | garage | skills | intro | playing | paused | choice | crewChat | trader | luckyHelper | ended
    const splashEl = document.getElementById('lp-splash');
    this.state = splashEl && !splashEl.classList.contains('hidden') ? 'splash' : 'title';
    this._splashOpenedAt = performance.now();
    this.garageReturnState = 'base';
    this.skillsReturnState = 'playing';
    this.skillsActiveTab = 'vehicle';
    this.skillsListeningSlot = null;
    this.skills = new SkillLoadoutManager();
    this.tutorial = new Tutorial(this, {
      spawnRamTargets: () => this._spawnTutorialZombies(),
      spawnLootCrate: () => this._spawnTutorialCrate(),
    });
    this._tutorialPending = false;
    this._forceTutorial = false;
    this.finale = new FinaleDirector(this);
    this.gamepad = new GamepadInput(this);
    this.achievements = new AchievementManager(this.sound);
    this.runStats = this._freshRunStats();
    this.activeFieldGarage = null;
    this.fieldGaragePanel = new FieldGaragePanel({
      onClose: () => this.closeFieldGarage(),
      onSwap: (id) => this._fieldGarageSwap(id),
      onUpgrade: (id) => this._fieldGarageUpgrade(id),
      onService: (id) => this._fieldGarageService(id),
    });
    this._hudSkillCards = [];
    this._renderedSkillMode = null;
    this.cabinTab = 'base';
    this.garagePreviewModelId = this.selectedModelId;
    this.activeTraderOutpost = null;
    this.activeLuckyHelper = null;
    this.traderTab = 'upgrades';
    this.activeCrewNpcId = null;
    this.activeCrewSubmenu = null;
    this.chatterHideTimer = 0;
    this._activeChatterNpcId = null;
    this.subtitleTimer = 0;
    this.proximitySubCooldown = 0;
    this.fireParticleTimer = 0;
    this.goalBlockNotifyCooldown = 0;
    this.savedCheckpoint = null;
    this._dialogueCamLook = new THREE.Vector3();
    this._dialogueCamInit = false;
    this._dialogueHiddenZombies = [];
    this._dialogueFocusActive = false;
    this.dialoguePhase = 'talk';
    this.garageTurntable = true;
    this.garageWideView = false;
    this.garageCockpitPreview = false;
    this.garageOrbitYaw = 0.65;
    this.garageOrbitPitch = 0.28;
    this.garageOrbitDist = 7.8;
    this.garageDragging = false;
    this.garageLastPtr = { x: 0, y: 0 };
    this._confirmResetSave = false;
    this._fpLastMouse = null;
    this.baseInVehicle = false;
    this._cabinCooldown = 0;
    this._cabinDoorCooldown = 0;
    this._gateCooldown = 0;
    this._baseCalloutEls = null;
    this._cabinCalloutEls = null;

    this.inVehicle = true;
    this.doorAnim = null;
    this.repairAnim = null;
    this.extinguishAnim = null;
    this.detachedParts = [];
    this.carryingPart = null;
    this.flipHelpers = [];
    this.footstepTimer = 0;
    this._zombieTagPool = [];
    this._partStripHash = '';
    this._activeFlyTokens = 0;
    this._wasNitroFull = false;
    this._lastComboNitroGain = 0;
    this._lastStealthState = '';
    this._pulseTimers = new WeakMap();
    this.activeEncounter = null;
    this.hordeZ = HORDE.START_Z;
    this.elapsedTime = 0;
    this.runTime = 0;
    this.dustTimer = 0;
    this.footSplashTimer = 0;
    this.smokeTimer = 0;
    this.nitroFlameTimer = 0;
    this.tireSmokeTimer = 0;
    this.trackTimer = 0;
    this.chimneyTimer = 0;
    this.zombieVoiceTimer = 1.8;
    this.waterfallMistTimer = 0;
    this._propWarnCooldown = 0;
    this.currentZoneId = ZONES[0].id;
    this.currentZoneName = ZONES[0].name;
    this.reputation = 50;
    this.passengers = []; // { npcId, name, roleIcon, roleKey, perk, coatColor, hatColor }
    this.perks = new Set();
    this.inventory = { ...ECONOMY.START_INVENTORY };
    this.decisionLog = [];

    // Input State
    this.input = {
      forward: false,
      backward: false,
      left: false,
      right: false,
      lookUp: false,
      lookDown: false,
      lookLeft: false,
      lookRight: false,
      sprint: false,
      drift: false,
      fovIn: false,
      fovOut: false,
    };
    this._bindDOM();
    this._buildLevelScene(this.activeLevelConfig);
    this._mountStaticIcons();
    this._mountShoutCallouts();
    this._renderSeatPips();
    this._renderSkillBarStructure(true);
    this._syncTitleKeyGrid();
    this.skills.onChange(() => {
      this._renderSkillBarStructure(true);
      this._syncTitleKeyGrid();
    });
    this._bindEvents();
    this._applyGraphicsQuality(this.graphicsQuality, false);
    this._syncDifficultyUI();
    this._syncMenuMetaUI();
    this._applyTimeLightingState(this.timeOfDay.state, 1.0);

    this.clock = new THREE.Clock();
    this._loop();
  }

  _bindDOM() {
    this.ui = {
      hud: document.getElementById('hud'),
      splashScreen: document.getElementById('lp-splash'),
      startOverlay: document.getElementById('start-overlay'),
      pauseOverlay: document.getElementById('pause-overlay'),
      endOverlay: document.getElementById('end-overlay'),
      choiceModal: document.getElementById('choice-modal'),
      calloutLayer: document.getElementById('callout-layer'),
      zombieTagLayer: document.getElementById('zombie-tag-layer'),
      popupLayer: document.getElementById('popup-layer'),
      wpEnter: document.getElementById('wp-enter'),
      icoWpEnter: document.getElementById('ico-wp-enter'),
      wpEnterLabel: document.getElementById('wp-enter-label'),
      wpRepair: document.getElementById('wp-repair'),
      wpRepairRing: document.getElementById('wp-repair-ring'),
      wpRepairKey: document.getElementById('wp-repair-key'),
      icoWpRepair: document.getElementById('ico-wp-repair'),
      wpRepairLabel: document.getElementById('wp-repair-label'),
      hudFxLayer: document.getElementById('hud-fx-layer'),
      boostVignette: document.getElementById('boost-vignette'),
      toastBox: document.getElementById('toast-box'),
      npcChatterBox: document.getElementById('npc-chatter-box'),
      npcSubtitleBar: document.getElementById('npc-subtitle-bar'),
      contextPrompt: document.getElementById('context-prompt'),

      btnPause: document.getElementById('btn-pause'),
      icoPause: document.getElementById('ico-pause'),
      pauseBtnLabel: document.getElementById('pause-btn-label'),
      pauseZone: document.getElementById('pause-zone'),
      pauseCrewBox: document.getElementById('pause-crew-box'),
      pauseCrewList: document.getElementById('pause-crew-list'),
      pauseVolMaster: document.getElementById('pause-vol-master'),
      pauseVolMasterVal: document.getElementById('pause-vol-master-val'),
      pauseVolBgm: document.getElementById('pause-vol-bgm'),
      pauseVolBgmVal: document.getElementById('pause-vol-bgm-val'),
      btnEngSample: document.getElementById('btn-eng-sample'),
      btnEngSynth: document.getElementById('btn-eng-synth'),

      icoMode: document.getElementById('ico-mode'),
      modeLabel: document.getElementById('mode-label'),
      seatPips: document.getElementById('seat-pips'),
      valSeats: document.getElementById('val-seats'),
      speedReadout: document.getElementById('speed-readout'),
      batteryRow: document.getElementById('battery-row'),
      barBattery: document.getElementById('bar-battery'),
      valBattery: document.getElementById('val-battery'),
      hullRow: document.getElementById('hull-row'),
      barHull: document.getElementById('bar-hull'),
      valHull: document.getElementById('val-hull'),
      healthRow: document.getElementById('health-row'),
      barHealth: document.getElementById('bar-health'),
      valHealth: document.getElementById('val-health'),
      staminaRow: document.getElementById('stamina-row'),
      barStamina: document.getElementById('bar-stamina'),
      valStamina: document.getElementById('val-stamina'),
      nitroRow: document.getElementById('nitro-row'),
      nitroReadyTag: document.getElementById('nitro-ready-tag'),
      petRow: document.getElementById('pet-row'),
      barPet: document.getElementById('bar-pet'),
      valPet: document.getElementById('val-pet'),
      fireAlertPill: document.getElementById('fire-alert-pill'),
      batTimerPill: document.getElementById('bat-timer-pill'),
      batTimerVal: document.getElementById('bat-timer-val'),
      checkpointPill: document.getElementById('checkpoint-pill'),
      checkpointVal: document.getElementById('checkpoint-val'),
      barNitro: document.getElementById('bar-nitro'),
      valNitro: document.getElementById('val-nitro'),
      icoNitro: document.getElementById('ico-nitro'),
      comboPill: document.getElementById('combo-pill'),
      comboCount: document.getElementById('combo-count'),
      comboGain: document.getElementById('combo-gain'),
      comboBarFill: document.getElementById('combo-bar-fill'),
      repPlate: document.getElementById('rep-plate'),
      runLootPlate: document.getElementById('run-loot-plate'),
      valLootScrap: document.getElementById('val-loot-scrap'),
      valLootMetal: document.getElementById('val-loot-metal'),
      valLootParts: document.getElementById('val-loot-parts'),
      valLootFuel: document.getElementById('val-loot-fuel'),
      btnCrewChat: document.getElementById('btn-crew-chat'),
      icoCrewChat: document.getElementById('ico-crew-chat'),
      crewChatCnt: document.getElementById('crew-chat-cnt'),
      garageOverlay: document.getElementById('garage-overlay'),
      garageBaseLevelTag: document.getElementById('garage-base-level-tag'),
      garageBaseName: document.getElementById('garage-base-name'),
      garageStashBar: document.getElementById('garage-stash-bar'),
      garageVehicleName: document.getElementById('garage-vehicle-name'),
      garageVehicleLockPill: document.getElementById('garage-vehicle-lock-pill'),
      garageVehicleKicker: document.getElementById('garage-vehicle-kicker'),
      garageStatsBox: document.getElementById('garage-stats-box'),
      garageModels: document.getElementById('garage-models'),
      garageUpgrades: document.getElementById('garage-upgrades'),
      garageSwatches: document.getElementById('garage-swatches'),
      garageDeploySummary: document.getElementById('garage-deploy-summary'),
      btnGarageTurntable: document.getElementById('btn-garage-turntable'),
      btnGarageWide: document.getElementById('btn-garage-wide'),
      btnGarageCockpit: document.getElementById('btn-garage-cockpit'),
      btnGarageCopilot: document.getElementById('btn-garage-copilot'),
      btnGarageApply: document.getElementById('btn-garage-apply'),

      cabinOverlay: document.getElementById('cabin-overlay'),
      cabinBaseLevelTag: document.getElementById('cabin-base-level-tag'),
      cabinBaseName: document.getElementById('cabin-base-name'),
      cabinStashBar: document.getElementById('cabin-stash-bar'),
      cabinScientistQuote: document.getElementById('cabin-scientist-quote'),
      cabinTabs: document.getElementById('cabin-tabs'),
      cabinTabBase: document.getElementById('cabin-tab-base'),
      cabinTabLevels: document.getElementById('cabin-tab-levels'),
      cabinDeploySummary: document.getElementById('cabin-deploy-summary'),
      btnCabinClose: document.getElementById('btn-cabin-close'),
      btnCabinExitYard: document.getElementById('btn-cabin-exit-yard'),
      endLootSummary: document.getElementById('end-loot-summary'),
      footStatusStrip: document.getElementById('foot-status-strip'),
      pillStealth: document.getElementById('pill-stealth'),
      pillSurface: document.getElementById('pill-surface'),
      partDamageStrip: document.getElementById('part-damage-strip'),

      valLevel: document.getElementById('val-level'),
      valFriction: document.getElementById('val-friction'),
      valTimeClock: document.getElementById('val-time-clock'),
      valTimePhase: document.getElementById('val-time-phase'),
      timePlate: document.querySelector('.time-plate'),
      pauseTimeBtns: Array.from(document.querySelectorAll('#pause-time-group .time-btn')),
      valRep: document.getElementById('val-rep'),
      btnCam: document.getElementById('btn-cam'),
      icoCam: document.getElementById('ico-cam'),
      camLabel: document.getElementById('cam-label'),

      btnMute: document.getElementById('btn-mute'),
      icoMute: document.getElementById('ico-mute'),
      muteLabel: document.getElementById('mute-label'),
      btnIntroMute: document.getElementById('btn-intro-mute'),
      icoIntroMute: document.getElementById('ico-intro-mute'),
      introMuteLabel: document.getElementById('intro-mute-label'),
      btnIntroSkip: document.getElementById('btn-intro-skip'),

      skillBarPlate: document.getElementById('skill-bar-plate'),
      icoSkillMode: document.getElementById('ico-skill-mode'),
      skillModeTitle: document.getElementById('skill-mode-title'),
      btnOpenSkills: document.getElementById('btn-open-skills'),
      icoSkillCfg: document.getElementById('ico-skill-cfg'),
      skillSlotsRow: document.getElementById('skill-slots-row'),
      cntParts: document.getElementById('cnt-parts'),
      btnToggleCar: document.getElementById('btn-toggle-car'),
      icoDoor: document.getElementById('ico-door'),
      carToggleLabel: document.getElementById('car-toggle-label'),
      titleKeyGrid: document.getElementById('title-key-grid'),

      skillsOverlay: document.getElementById('skills-overlay'),
      btnSkillsClose: document.getElementById('btn-skills-close'),
      tabSkillsVehicle: document.getElementById('tab-skills-vehicle'),
      tabSkillsFoot: document.getElementById('tab-skills-foot'),
      icoTabVeh: document.getElementById('ico-tab-veh'),
      icoTabFoot: document.getElementById('ico-tab-foot'),
      skillsModeNote: document.getElementById('skills-mode-note'),
      skillsFeedback: document.getElementById('skills-feedback'),
      skillsSlotList: document.getElementById('skills-slot-list'),
      btnSkillsPresetNum: document.getElementById('btn-skills-preset-num'),
      btnSkillsPresetRec: document.getElementById('btn-skills-preset-rec'),
      btnSkillsReset: document.getElementById('btn-skills-reset'),

      goalDist: document.getElementById('goal-dist'),
      hordeChip: document.getElementById('horde-chip'),
      hordeDist: document.getElementById('horde-dist'),

      choiceAvatar: document.getElementById('choice-avatar'),
      choiceTitle: document.getElementById('choice-title'),
      choiceRoleTag: document.getElementById('choice-role-tag'),
      choicePerk: document.getElementById('choice-perk'),
      choiceTemperament: document.getElementById('choice-temperament'),
      choiceRepReq: document.getElementById('choice-rep-req'),
      choiceSeatsBadge: document.getElementById('choice-seats-badge'),
      choiceClueStrip: document.getElementById('choice-clue-strip'),
      choiceSpeechWrap: document.getElementById('choice-speech-wrap'),
      choicePlayerPrompt: document.getElementById('choice-player-prompt'),
      choiceStory: document.getElementById('choice-story'),
      choiceNoVehicleWarn: document.getElementById('choice-no-vehicle-warn'),
      choiceInquiryBox: document.getElementById('choice-inquiry-box'),
      choiceInquiryBtns: document.getElementById('choice-inquiry-btns'),
      choiceDecideTitle: document.getElementById('choice-decide-title'),
      choiceDecideSub: document.getElementById('choice-decide-sub'),
      choiceClueSummary: document.getElementById('choice-clue-summary'),
      choiceRepWarn: document.getElementById('choice-rep-warn'),
      choiceConflictBox: document.getElementById('choice-conflict-box'),
      choiceOverloadWarn: document.getElementById('choice-overload-warn'),
      choiceButtons: document.getElementById('choice-buttons'),
      btnChoicePhaseTalk: document.getElementById('btn-choice-phase-talk'),
      btnChoicePhaseDecide: document.getElementById('btn-choice-phase-decide'),
      btnChoiceGoDecide: document.getElementById('btn-choice-go-decide'),
      btnChoiceBackTalk: document.getElementById('btn-choice-back-talk'),

      helperModal: document.getElementById('helper-modal'),
      helperAvatar: document.getElementById('helper-avatar'),
      helperName: document.getElementById('helper-name'),
      helperDecideName: document.getElementById('helper-decide-name'),
      helperQuote: document.getElementById('helper-quote'),
      btnHelperAccept: document.getElementById('btn-helper-accept'),
      btnHelperDecline: document.getElementById('btn-helper-decline'),
      btnHelperPhaseTalk: document.getElementById('btn-helper-phase-talk'),
      btnHelperPhaseDecide: document.getElementById('btn-helper-phase-decide'),
      btnHelperGoDecide: document.getElementById('btn-helper-go-decide'),
      btnHelperBackTalk: document.getElementById('btn-helper-back-talk'),
      btnRespawnCheckpoint: document.getElementById('btn-respawn-checkpoint'),
      respawnCpLabel: document.getElementById('respawn-cp-label'),

      crewChatModal: document.getElementById('crew-chat-modal'),
      crewChatAvatar: document.getElementById('crew-chat-avatar'),
      crewChatMood: document.getElementById('crew-chat-mood'),
      crewChatName: document.getElementById('crew-chat-name'),
      crewChatTrait: document.getElementById('crew-chat-trait'),
      crewChatTabs: document.getElementById('crew-chat-tabs'),
      crewDecideTabs: document.getElementById('crew-decide-tabs'),
      crewChatTrustBar: document.getElementById('crew-chat-trust-bar'),
      crewChatTrustVal: document.getElementById('crew-chat-trust-val'),
      crewPlayerPrompt: document.getElementById('crew-player-prompt'),
      crewChatBubble: document.getElementById('crew-chat-bubble'),
      crewTopicLabel: document.getElementById('crew-topic-label'),
      crewChatOptions: document.getElementById('crew-chat-options'),
      crewChatActionOptions: document.getElementById('crew-chat-action-options'),
      crewDecideName: document.getElementById('crew-decide-name'),
      crewDecideSub: document.getElementById('crew-decide-sub'),
      crewDecideAlert: document.getElementById('crew-decide-alert'),
      crewDecideAlertDot: document.getElementById('crew-decide-alert-dot'),
      crewGoDecideLabel: document.getElementById('crew-go-decide-label'),
      btnCrewPhaseTalk: document.getElementById('btn-crew-phase-talk'),
      btnCrewPhaseDecide: document.getElementById('btn-crew-phase-decide'),
      btnCrewGoDecide: document.getElementById('btn-crew-go-decide'),
      btnCrewBackTalk: document.getElementById('btn-crew-back-talk'),

      traderModal: document.getElementById('trader-modal'),
      traderAvatar: document.getElementById('trader-avatar'),
      traderMood: document.getElementById('trader-mood'),
      traderTitle: document.getElementById('trader-title'),
      traderSubtitle: document.getElementById('trader-subtitle'),
      traderWallet: document.getElementById('trader-wallet'),
      traderPlayerPrompt: document.getElementById('trader-player-prompt'),
      traderDialogue: document.getElementById('trader-dialogue'),
      traderChatOptions: document.getElementById('trader-chat-options'),
      traderShopNote: document.getElementById('trader-shop-note'),
      traderShopQuote: document.getElementById('trader-shop-quote'),
      traderDiscountDot: document.getElementById('trader-discount-dot'),
      btnTraderTabUpgrades: document.getElementById('btn-trader-tab-upgrades'),
      btnTraderTabBarter: document.getElementById('btn-trader-tab-barter'),
      traderShopList: document.getElementById('trader-shop-list'),
      btnTraderPhaseTalk: document.getElementById('btn-trader-phase-talk'),
      btnTraderPhaseDecide: document.getElementById('btn-trader-phase-decide'),
      btnTraderGoDecide: document.getElementById('btn-trader-go-decide'),
      btnTraderBackTalk: document.getElementById('btn-trader-back-talk'),

      endBadge: document.getElementById('end-badge'),
      endTitle: document.getElementById('end-title'),
      endSubtitle: document.getElementById('end-subtitle'),
      esRescued: document.getElementById('es-rescued'),
      esRep: document.getElementById('es-rep'),
      esRank: document.getElementById('es-rank'),
      esTime: document.getElementById('es-time'),
      endLogList: document.getElementById('end-log-list'),
      btnNextLevel: document.getElementById('btn-next-level'),
      nextLevelLabel: document.getElementById('next-level-label'),
      nextLevelLabelO: document.getElementById('next-level-label-o'),
      respawnCpLabelO: document.getElementById('respawn-cp-label-o'),
      muteLabelO: document.getElementById('mute-label-o'),

      // Last Pulse UI extensions
      lpEcgStrip: document.getElementById('lp-ecg-strip'),
      lpBpm: document.getElementById('lp-bpm'),
      lpCompassMark: document.getElementById('lp-compass-mark'),
      lpCompassZone: document.getElementById('lp-compass-zone'),
      lpGoalDist: document.getElementById('lp-goal-dist'),
      hudDiffChip: document.getElementById('hud-diff-chip'),
      pauseDiffBadge: document.getElementById('pause-diff-badge'),
      lpTopDiffChip: document.getElementById('lp-top-diff-chip'),
      lpMenuDiffTag: document.getElementById('lp-menu-diff-tag'),
      lpMenuDiffDesc: document.getElementById('lp-menu-diff-desc'),
      lpMenuStatLevel: document.getElementById('lp-menu-stat-level'),
      lpMenuStatCar: document.getElementById('lp-menu-stat-car'),
      lpMenuStatBase: document.getElementById('lp-menu-stat-base'),
    };
  }

  _mountStaticIcons() {
    this.ui.icoPause.innerHTML = icon('pause', 15);
    this.ui.icoMode.innerHTML = icon('car', 14);
    this._lastInVehicleUI = true;
    document.getElementById('ico-battery').innerHTML = icon('battery', 14);
    document.getElementById('ico-hull').innerHTML = icon('hull', 14);
    document.getElementById('ico-health').innerHTML = icon('health', 13);
    this.ui.icoNitro.innerHTML = icon('nitro', 13);
    document.getElementById('ico-stamina').innerHTML = icon('stamina', 14);
    const icoPet = document.getElementById('ico-pet');
    if (icoPet) icoPet.innerHTML = icon('dog', 14);
    const icoFireAlert = document.getElementById('ico-fire-alert');
    if (icoFireAlert) icoFireAlert.innerHTML = icon('fire', 14);
    const icoBatTimer = document.getElementById('ico-bat-timer');
    if (icoBatTimer) icoBatTimer.innerHTML = icon('bat', 14);
    const icoCp = document.getElementById('ico-checkpoint');
    if (icoCp) icoCp.innerHTML = icon('checkpoint', 14);
    if (this.ui.checkpointPill && !CHECKPOINT_RESTRICTIONS_ENABLED) {
      this.ui.checkpointPill.classList.add('hidden');
    }
    const icoRespawnCp = document.getElementById('ico-respawn-cp');
    if (icoRespawnCp) icoRespawnCp.innerHTML = icon('checkpoint', 16);
    if (this.ui.helperAvatar) this.ui.helperAvatar.innerHTML = icon('bat', 28);

    document.getElementById('ico-rep').innerHTML = icon('reputation', 16);
    document.getElementById('ico-loot-scrap').innerHTML = icon('scrap', 13);
    document.getElementById('ico-loot-metal').innerHTML = icon('armor', 13);
    document.getElementById('ico-loot-parts').innerHTML = icon('wrench', 13);
    document.getElementById('ico-loot-fuel').innerHTML = icon('fuelRack', 13);
    if (this.ui.icoCrewChat) this.ui.icoCrewChat.innerHTML = icon('chat', 15);
    this.ui.icoCam.innerHTML = icon('camera3p', 17);

    this.ui.icoSkillMode.innerHTML = icon('car', 12);
    this.ui.icoSkillCfg.innerHTML = icon('sliders', 11);
    const icoParts = document.getElementById('ico-slot-parts');
    if (icoParts) icoParts.innerHTML = icon('parts', 13);
    if (this.ui.traderAvatar) this.ui.traderAvatar.innerHTML = icon('trader', 28);
    this.ui.icoDoor.innerHTML = icon('doorExit', 17);
    this.ui.icoWpEnter.innerHTML = icon('doorEnter', 12);
    this.ui.icoWpRepair.innerHTML = icon('wrench', 12);
    this._lastWpRepairIco = 'wrench';
    this.ui.icoTabVeh.innerHTML = icon('car', 14);
    this.ui.icoTabFoot.innerHTML = icon('foot', 14);

    document.getElementById('ico-goal').innerHTML = icon('outpost', 13);
    document.getElementById('ico-horde').innerHTML = icon('horde', 13);

    document.getElementById('ico-start').innerHTML = icon('garage', 16);
    const startSkillsIco = document.getElementById('ico-start-skills');
    if (startSkillsIco) startSkillsIco.innerHTML = icon('sliders', 15);
    const labEntryIco = document.getElementById('ico-lab-entry');
    if (labEntryIco) labEntryIco.innerHTML = icon('lab', 16);
    document.getElementById('ico-resume').innerHTML = icon('play', 16);
    const pauseSkillsIco = document.getElementById('ico-pause-skills');
    if (pauseSkillsIco) pauseSkillsIco.innerHTML = icon('sliders', 16);
    this.ui.icoMute.innerHTML = icon('soundOn', 16);
    if (this.ui.icoIntroMute) this.ui.icoIntroMute.innerHTML = icon('soundOn', 14);
    document.getElementById('ico-pause-restart').innerHTML = icon('restart', 16);
    const pauseAbortIco = document.getElementById('ico-pause-abort');
    if (pauseAbortIco) pauseAbortIco.innerHTML = icon('back', 16);
    const nextLvlIco = document.getElementById('ico-next-level');
    if (nextLvlIco) nextLvlIco.innerHTML = icon('play', 16);
    document.getElementById('ico-restart').innerHTML = icon('restart', 16);
    document.getElementById('ico-end-garage').innerHTML = icon('garage', 16);
    document.getElementById('ico-garage-title').innerHTML = icon('garage', 20);
    const cabinSciIco = document.getElementById('ico-cabin-scientist');
    if (cabinSciIco) cabinSciIco.innerHTML = icon('lab', 19);
  }

  _bindEvents() {
    window.addEventListener('resize', () => {
      this.camera.aspect = window.innerWidth / window.innerHeight;
      this.camera.updateProjectionMatrix();
      this.introCinematic?.resize(window.innerWidth, window.innerHeight);
      this.baseDiscoveryCinematic.resize(window.innerWidth, window.innerHeight);
      this.renderer.setSize(window.innerWidth, window.innerHeight);
      this.postFX?.syncSize();
      this._pauseRendered = false;
    });

    window.addEventListener('keydown', (e) => {
      if (this.state === 'splash') {
        const ignoredKeys = [
          'ShiftLeft',
          'ShiftRight',
          'ControlLeft',
          'ControlRight',
          'AltLeft',
          'AltRight',
          'MetaLeft',
          'MetaRight',
          'CapsLock',
          'Tab',
        ];
        if (ignoredKeys.includes(e.code)) return;
        if (performance.now() - this._splashOpenedAt < 250) return;
        e.preventDefault();
        this.dismissSplashScreen();
        return;
      }

      if (this.state === 'skills') {
        if (this.skillsListeningSlot) {
          e.preventDefault();
          if (e.code === 'Escape') {
            this.skillsListeningSlot = null;
            this._showSkillsFeedback('Tuş ataması iptal edildi.', false);
            this._renderSkillsModal();
            return;
          }
          const { mode, index } = this.skillsListeningSlot;
          const res = this.skills.setSlotKey(mode, index, e.code);
          this.skillsListeningSlot = null;
          if (!res.ok) {
            this._showSkillsFeedback(res.reason || 'Bu tuş atanamaz.', true);
          } else if (res.swappedWith) {
            this._showSkillsFeedback(`[${res.label}] atandı (${res.swappedWith} ile yer değiştirildi).`, false);
          } else {
            this._showSkillsFeedback(`Slot ${index + 1} tuşu [${res.label}] olarak güncellendi.`, false);
          }
          this._renderSkillsModal();
          return;
        }
        if (e.code === 'Escape') {
          e.preventDefault();
          this.closeSkillsModal();
        }
        return;
      }

      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
        e.preventDefault();
      }
      this._setKey(e.code, true, e.key);

      if (this.state === 'title' && e.code === 'Enter') {
        this._startWithLoading(this.isBaseUnlocked() ? 'base' : 'level');
        return;
      }
      if (this.state === 'intro') {
        if (e.code === 'Space' || e.code === 'Escape' || e.code === 'Enter') {
          this.introCinematic?.skip();
        } else if (e.code === 'KeyM') {
          this.toggleMute();
        }
        return;
      }
      if (this.state === 'base_discovery') {
        if (e.code === 'Space' || e.code === 'Escape' || e.code === 'Enter') {
          this.baseDiscoveryCinematic.skip();
        } else if (e.code === 'KeyM') {
          this.toggleMute();
        }
        return;
      }
      if (this.state === 'ended' && e.code === 'KeyR') {
        this.restartGame();
        return;
      }
      if (this.state === 'garage' && e.code === 'Escape') {
        this.closeGarage();
        return;
      }
      if (this.state === 'cabin_ui' && e.code === 'Escape') {
        this.closeCabinWorkshop();
        return;
      }
      if (this.state === 'cabin') {
        if (e.code === 'KeyF') this.tryInteractCabinContext();
        else if (e.code === 'KeyC') this.toggleCamera();
        else if (e.code === 'KeyM') this.toggleMute();
        return;
      }
      if (this.state === 'base') {
        if (e.code === 'KeyE') this.toggleBaseVehicle();
        else if (e.code === 'KeyF') this.tryInteractBaseContext();
        else if (e.code === 'KeyC') this.toggleCamera();
        else if (e.code === 'KeyM') this.toggleMute();
        else if (e.code === 'KeyP' || e.code === 'Escape') this.togglePause();
        return;
      }
      if (
        this.state === 'choice' ||
        this.state === 'luckyHelper' ||
        this.state === 'crewChat' ||
        this.state === 'trader'
      ) {
        const modalKey = this.state === 'luckyHelper' ? 'helper' : this.state;
        if (e.code === 'Tab') {
          e.preventDefault();
          this._setDialoguePhase(modalKey, this.dialoguePhase === 'talk' ? 'decide' : 'talk');
          return;
        }
        if ((e.code === 'Space' || e.code === 'Enter') && this.dialoguePhase === 'talk') {
          const activeTag = document.activeElement?.tagName;
          if (activeTag !== 'BUTTON' || e.code === 'Space') {
            e.preventDefault();
            this._setDialoguePhase(modalKey, 'decide');
            return;
          }
        }
        if (e.code === 'Backspace' && this.dialoguePhase === 'decide') {
          e.preventDefault();
          this._setDialoguePhase(modalKey, 'talk');
          return;
        }
        if (this.state === 'choice' && e.code === 'Escape' && this.dialoguePhase === 'decide') {
          this._setDialoguePhase('choice', 'talk');
          return;
        }
      }
      if (this.state === 'crewChat' && (e.code === 'Escape' || e.code === 'KeyB')) {
        this.closeCrewChat();
        return;
      }
      if (this.state === 'trader' && e.code === 'Escape') {
        this.closeTraderModal();
        return;
      }
      if (this.state === 'luckyHelper' && e.code === 'Escape') {
        this.closeLuckyHelperModal();
        return;
      }
      if (this.state === 'fieldGarage') {
        if (e.code === 'Escape' || e.code === 'KeyF' || e.code === 'Enter') this.closeFieldGarage();
        else if (e.code === 'Digit1') this.fieldGaragePanel.setTab('cars');
        else if (e.code === 'Digit2') this.fieldGaragePanel.setTab('mods');
        else if (e.code === 'Digit3') this.fieldGaragePanel.setTab('service');
        return;
      }
      if ((this.state === 'playing' || this.state === 'paused') && (e.code === 'KeyP' || e.code === 'Escape')) {
        this.togglePause();
        return;
      }
      if (this.state !== 'playing') return;

      if (e.code === 'KeyT' && this.tutorial?.active) {
        this.tutorial.skip();
        return;
      }

      const activeMode = this.inVehicle ? 'vehicle' : 'foot';
      const matchedSlot = this.skills.findSlotByKey(activeMode, e.code);
      if (matchedSlot) {
        if (!e.repeat && matchedSlot.def && matchedSlot.def.kind === 'press') {
          this.executeSkill(matchedSlot.skillId);
        }
        return;
      }

      if (e.code === 'KeyE') this.toggleVehicle();
      else if (e.code === 'KeyB') this.openCrewChat();
      else if (e.code === 'KeyR') this.tryVehicleRepairContext();
      else if (e.code === 'KeyC') this.toggleCamera();
      else if (e.code === 'KeyG' && !this.inVehicle) {
        this.placeFireRing();
      }
      else if (e.code === 'KeyM') this.toggleMute();
      else if (e.code === 'KeyF') this.tryInteractContext();
      else if (this.inVehicle && this.cameraRig.mode === 'fp') {
        if (e.code === 'KeyV') {
          this.cameraRig.resetHeadLook();
          this.showToast('Kokpit bakışı ortalandı.', 'centerView');
        } else if (e.key === '+' || e.key === '=' || e.code === 'Equal' || e.code === 'NumpadAdd') {
          const fov = this.cameraRig.adjustCockpitFov(-4);
          this.showToast(`Kokpit Bakışı Yakınlaştırıldı (${fov}°)`, 'camera1p');
        } else if (e.key === '-' || e.key === '_' || e.code === 'Minus' || e.code === 'NumpadSubtract') {
          const fov = this.cameraRig.adjustCockpitFov(4);
          this.showToast(`Kokpit Bakışı Genişletildi (${fov}°)`, 'camera1p');
        }
      }
    });

    window.addEventListener('keyup', (e) => this._setKey(e.code, false, e.key));
    window.addEventListener('blur', () => this._clearInput());

    const canvas = this.renderer.domElement;
    canvas.addEventListener('pointerdown', (e) => {
      this.sound.unlock();
      if (this.state === 'garage' && !this.garageCockpitPreview) {
        this.garageDragging = true;
        this.garageLastPtr = { x: e.clientX, y: e.clientY };
      }
    });
    window.addEventListener('pointermove', (e) => {
      if (this.state === 'garage') {
        if (this.garageCockpitPreview && e.target === canvas) {
          this._applyMouseHeadLook(e);
          return;
        }
        if (this.garageDragging) {
          const dx = e.clientX - this.garageLastPtr.x;
          const dy = e.clientY - this.garageLastPtr.y;
          this.garageWideView = false;
          this.ui.btnGarageWide?.classList.remove('active');
          this.garageOrbitYaw -= dx * 0.008;
          this.garageOrbitPitch = THREE.MathUtils.clamp(this.garageOrbitPitch + dy * 0.006, 0.08, 0.72);
          this.garageLastPtr = { x: e.clientX, y: e.clientY };
        }
        return;
      }
    });
    canvas.addEventListener('pointerleave', () => {
      this._fpLastMouse = null;
    });
    window.addEventListener('pointerup', () => {
      this.garageDragging = false;
    });
    canvas.addEventListener(
      'wheel',
      (e) => {
        if (this.state === 'garage' && !this.garageCockpitPreview) {
          e.preventDefault();
          this.garageWideView = false;
          this.ui.btnGarageWide?.classList.remove('active');
          this.garageOrbitDist = THREE.MathUtils.clamp(this.garageOrbitDist + e.deltaY * 0.012, 4.8, 8.8);
        }
      },
      { passive: false }
    );

    // Oyun, Üs ve Kulübe iç mekanı sırasında ekrana tıklanınca imleç gizlenir & kilitlenir (Pointer Lock), menülerde/ESC ile açılır
    this.fpLook = new FpMouseLook(
      canvas,
      () => this.state === 'playing' || this.state === 'base' || this.state === 'cabin',
      (dx, dy) => this._handleLockedMouseLook(dx, dy)
    );
    canvas.addEventListener('pointermove', (e) => {
      if (this.state !== 'playing' && this.state !== 'base' && this.state !== 'cabin') return;
      const activeInVeh = this.state === 'base' ? this.baseInVehicle : this.state === 'playing' ? this.inVehicle : false;
      if (this.fpLook.locked || this.cameraRig.mode === 'fp') {
        this.fpLook.handleMove(e);
        return;
      }
      if (this.state === 'playing' && !activeInVeh) {
        this._pointerNdc.set((e.clientX / window.innerWidth) * 2 - 1, -(e.clientY / window.innerHeight) * 2 + 1);
        this._hasPointerAim = true;
      }
    });
    canvas.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || (this.state !== 'playing' && this.state !== 'base' && this.state !== 'cabin')) return;
      this.sound.unlock();
      // İlk tıklamada fare imlecini kilitle ve gizle (hem 1. şahıs hem 3. şahıs, araç içi & yaya!)
      if (this.fpLook.handleDown()) return;
      if (this.state === 'playing' && !this.inVehicle) {
        if (this.player.spikedBatTimer > 0) {
          this._triggerSpikedBatSwing();
          return;
        }
        const hasBottle = this.skills.isSkillEquipped('foot', 'foot_bottle');
        const hasSpecial = this.skills.isSkillEquipped('foot', 'foot_special');
        if (this.cameraRig.mode === 'fp') {
          if (hasBottle) this.throwBottle();
          else if (hasSpecial) this.triggerFAbility();
          return;
        }
        if (!hasBottle && !hasSpecial) return;
        this._pointerNdc.set((e.clientX / window.innerWidth) * 2 - 1, -(e.clientY / window.innerHeight) * 2 + 1);
        this._hasPointerAim = true;
        this._updatePointerAim();
        if (hasBottle) this.throwBottle(this._aimTarget);
        else this.triggerFAbility(this._aimTarget);
      }
    });

    if (this.ui.splashScreen) {
      this.ui.splashScreen.addEventListener('click', () => {
        this.dismissSplashScreen();
      });
    }

    document.getElementById('btn-start').addEventListener('click', () => {
      this._startWithLoading(this.isBaseUnlocked() ? 'base' : 'level');
    });
    document.getElementById('btn-start-base-info')?.addEventListener('click', () => {
      if (!this.isBaseUnlocked()) return;
      this._startWithLoading('base');
    });
    document.getElementById('btn-start-direct')?.addEventListener('click', () => this._startWithLoading('level'));
    document.getElementById('btn-start-tutorial')?.addEventListener('click', () => this.startTutorialRun());
    document.getElementById('btn-start-demo')?.addEventListener('click', () => this.startDemoRun());
    const btnStartSkills = document.getElementById('btn-start-skills');
    if (btnStartSkills) btnStartSkills.addEventListener('click', () => this.openSkillsModal('title'));
    document.getElementById('btn-pause-main-menu')?.addEventListener('click', () => this.returnToMainMenu());
    document.getElementById('btn-end-menu')?.addEventListener('click', () => this.returnToMainMenu());

    // Zorluk seçimi (Ana Menü, Ayarlar ve Duraklatma ekranlarında senkronize)
    document.querySelectorAll('#lp-menu-diff button, #lp-set-diff button, #pause-diff-group button').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (btn.dataset.diff) this.setDifficulty(btn.dataset.diff);
      });
    });

    // Ana Menü Ayarları: Ses, Grafik, Kamera, Motor Sesi
    const setMaster = document.getElementById('lp-set-master');
    const setMasterVal = document.getElementById('lp-set-master-val');
    if (setMaster) {
      setMaster.addEventListener('input', (e) => {
        const pct = parseFloat(e.target.value);
        this.sound.unlock();
        this.sound.setVolume(pct / 100);
        if (setMasterVal) setMasterVal.textContent = `${Math.round(pct)}%`;
        this._syncPauseAudioUI();
      });
    }
    const setBgm = document.getElementById('lp-set-bgm');
    const setBgmVal = document.getElementById('lp-set-bgm-val');
    if (setBgm) {
      setBgm.addEventListener('input', (e) => {
        const pct = parseFloat(e.target.value);
        this.sound.unlock();
        this.sound.setBgmVolume(pct / 100);
        if (setBgmVal) setBgmVal.textContent = `${Math.round(pct)}%`;
        this._syncPauseAudioUI();
      });
    }
    document.querySelectorAll('#lp-set-gfx button').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (btn.dataset.gfx) {
          // Kullanıcı elle seçti: otomatik ayarı sıfırla, seçimine saygı duy ama yine de koru
          this._dynResScale = 1;
          this.adaptiveQuality.enabled = true;
          this.adaptiveQuality.reset();
          this._applyGraphicsQuality(btn.dataset.gfx, true);
          this._onGraphicsQualityChanged?.();
        }
      });
    });
    document.querySelectorAll('#lp-set-cam button').forEach((btn) => {
      btn.addEventListener('click', () => {
        const mode = btn.dataset.cam;
        if (!mode) return;
        this.cameraRig.mode = mode;
        this.ui.icoCam.innerHTML = icon(mode === 'top3p' ? 'camera3p' : 'camera1p', 17);
        this.ui.camLabel.textContent = mode === 'top3p' ? '3. KİŞİ' : '1. KİŞİ';
        document.querySelectorAll('#lp-set-cam button').forEach((b) => b.classList.toggle('is-on', b.dataset.cam === mode));
      });
    });
    document.querySelectorAll('#lp-set-eng button').forEach((btn) => {
      btn.addEventListener('click', () => {
        const eng = btn.dataset.eng;
        if (!eng) return;
        this.sound.unlock();
        this.sound.setEngineMode(eng);
        this._syncPauseAudioUI();
      });
    });
    if (this.ui.btnNextLevel) {
      this.ui.btnNextLevel.addEventListener('click', () => this.startNextLevel());
    }
    document.getElementById('btn-restart').addEventListener('click', () => this.restartGame());
    document.getElementById('btn-end-garage').addEventListener('click', () => this.enterBaseMap('ended'));
    if (this.ui.btnRespawnCheckpoint) {
      this.ui.btnRespawnCheckpoint.addEventListener('click', () => this.respawnFromCheckpoint());
    }
    if (this.ui.btnHelperAccept) {
      this.ui.btnHelperAccept.addEventListener('click', () => this.acceptLuckyHelperBat());
    }
    if (this.ui.btnHelperDecline) {
      this.ui.btnHelperDecline.addEventListener('click', () => this.closeLuckyHelperModal());
    }
    // 2-Phase Dialogue Switchers (1. Konuşma <-> 2. Karar)
    this.ui.btnChoicePhaseTalk?.addEventListener('click', () => this._setDialoguePhase('choice', 'talk'));
    this.ui.btnChoicePhaseDecide?.addEventListener('click', () => this._setDialoguePhase('choice', 'decide'));
    this.ui.btnChoiceGoDecide?.addEventListener('click', () => this._setDialoguePhase('choice', 'decide'));
    this.ui.btnChoiceBackTalk?.addEventListener('click', () => this._setDialoguePhase('choice', 'talk'));

    this.ui.btnHelperPhaseTalk?.addEventListener('click', () => this._setDialoguePhase('helper', 'talk'));
    this.ui.btnHelperPhaseDecide?.addEventListener('click', () => this._setDialoguePhase('helper', 'decide'));
    this.ui.btnHelperGoDecide?.addEventListener('click', () => this._setDialoguePhase('helper', 'decide'));
    this.ui.btnHelperBackTalk?.addEventListener('click', () => this._setDialoguePhase('helper', 'talk'));

    this.ui.btnCrewPhaseTalk?.addEventListener('click', () => this._setDialoguePhase('crewChat', 'talk'));
    this.ui.btnCrewPhaseDecide?.addEventListener('click', () => this._setDialoguePhase('crewChat', 'decide'));
    this.ui.btnCrewGoDecide?.addEventListener('click', () => this._setDialoguePhase('crewChat', 'decide'));
    this.ui.btnCrewBackTalk?.addEventListener('click', () => this._setDialoguePhase('crewChat', 'talk'));

    this.ui.btnTraderPhaseTalk?.addEventListener('click', () => this._setDialoguePhase('trader', 'talk'));
    this.ui.btnTraderPhaseDecide?.addEventListener('click', () => this._setDialoguePhase('trader', 'decide'));
    this.ui.btnTraderGoDecide?.addEventListener('click', () => this._setDialoguePhase('trader', 'decide'));
    this.ui.btnTraderBackTalk?.addEventListener('click', () => this._setDialoguePhase('trader', 'talk'));
    this.ui.btnPause.addEventListener('click', () => this.togglePause());
    document.getElementById('btn-resume').addEventListener('click', () => this.togglePause());
    const btnPauseSkills = document.getElementById('btn-pause-skills');
    if (btnPauseSkills) btnPauseSkills.addEventListener('click', () => this.openSkillsModal('paused'));
    document.getElementById('btn-pause-restart').addEventListener('click', () => this.restartGame());
    document.getElementById('btn-pause-abort')?.addEventListener('click', () => this.abortLevelToBase());
    if (this.ui.btnIntroSkip) {
      this.ui.btnIntroSkip.addEventListener('click', () => {
        if (this.state === 'base_discovery') this.baseDiscoveryCinematic.skip();
        else this.introCinematic?.skip();
      });
    }
    if (this.ui.btnIntroMute) this.ui.btnIntroMute.addEventListener('click', () => this.toggleMute());
    if (this.ui.btnCrewChat) this.ui.btnCrewChat.addEventListener('click', () => this.openCrewChat());
    const btnCrewClose = document.getElementById('btn-crew-chat-close');
    if (btnCrewClose) btnCrewClose.addEventListener('click', () => this.closeCrewChat());
    const btnTraderClose = document.getElementById('btn-trader-close');
    if (btnTraderClose) btnTraderClose.addEventListener('click', () => this.closeTraderModal());
    if (this.ui.btnTraderTabUpgrades) {
      this.ui.btnTraderTabUpgrades.addEventListener('click', () => {
        this.traderTab = 'upgrades';
        this._renderTraderModal();
      });
    }
    if (this.ui.btnTraderTabBarter) {
      this.ui.btnTraderTabBarter.addEventListener('click', () => {
        this.traderTab = 'barter';
        this._renderTraderModal();
      });
    }
    if (this.ui.npcChatterBox) {
      this.ui.npcChatterBox.addEventListener('click', () => {
        if (this.state === 'playing' && this.passengers.length > 0) {
          this.openCrewChat(this._activeChatterNpcId);
        }
      });
    }
    this.ui.btnCam.addEventListener('click', () => this.toggleCamera());
    this.ui.btnMute.addEventListener('click', () => this.toggleMute());

    // Pause AudioLab controls (Master Volume, BGM Volume, Engine Source MP3/Synth)
    if (this.ui.pauseVolMaster) {
      this.ui.pauseVolMaster.addEventListener('input', (e) => {
        const v = parseFloat(e.target.value);
        this.sound.unlock();
        this.sound.setVolume(v);
        this.ui.pauseVolMasterVal.textContent = `${Math.round(v * 100)}%`;
      });
    }
    if (this.ui.pauseVolBgm) {
      this.ui.pauseVolBgm.addEventListener('input', (e) => {
        const v = parseFloat(e.target.value);
        this.sound.unlock();
        this.sound.setBgmVolume(v);
        this.ui.pauseVolBgmVal.textContent = `${Math.round(v * 100)}%`;
      });
    }
    if (this.ui.btnEngSample && this.ui.btnEngSynth) {
      this.ui.btnEngSample.addEventListener('click', () => {
        this.sound.unlock();
        this.sound.setEngineMode('sample');
        this._syncPauseAudioUI();
        this.showToast('Motor sesi: Gerçek MP3', 'audio');
      });
      this.ui.btnEngSynth.addEventListener('click', () => {
        this.sound.unlock();
        this.sound.setEngineMode('synth');
        this._syncPauseAudioUI();
        this.showToast('Motor sesi: Prosedürel EV Synth', 'audio');
      });
    }
    if (this.ui.pauseTimeBtns && this.ui.pauseTimeBtns.length > 0) {
      this.ui.pauseTimeBtns.forEach((btn) => {
        btn.addEventListener('click', () => {
          const preset = this.timeOfDay.setPreset(btn.dataset.tod);
          if (!preset) return;
          this.levelTimePreset = preset;
          this._applyTimeLightingState(this.timeOfDay.state, 1.0);
          this._syncPauseTimeUI();
          this._updateHUD(this.inVehicle ? this.vehicle.position : this.player.position);
          this.showToast(`Günün Zamanı: ${preset.label} (${this.timeOfDay.state.clockStr})`, 'sun');
        });
      });
    }
    this.ui.btnToggleCar.addEventListener('click', () => (this.state === 'base' ? this.toggleBaseVehicle() : this.toggleVehicle()));
    if (this.ui.wpEnter) {
      this.ui.wpEnter.addEventListener('click', () => {
        this.sound.unlock();
        if (this.state === 'base') this.toggleBaseVehicle();
        else this.toggleVehicle();
      });
    }
    if (this.ui.wpRepair) {
      this.ui.wpRepair.addEventListener('click', () => {
        this.sound.unlock();
        if (!this.inVehicle && this.vehicle.isFlipped) {
          this._startCrewFlip();
        } else {
          this.tryVehicleRepairContext();
        }
      });
    }
    this.ui.btnOpenSkills.addEventListener('click', () => this.openSkillsModal('playing'));
    this.ui.btnSkillsClose.addEventListener('click', () => this.closeSkillsModal());
    this.ui.tabSkillsVehicle.addEventListener('click', () => {
      this.skillsActiveTab = 'vehicle';
      this.skillsListeningSlot = null;
      this._hideSkillsFeedback();
      this._renderSkillsModal();
    });
    this.ui.tabSkillsFoot.addEventListener('click', () => {
      this.skillsActiveTab = 'foot';
      this.skillsListeningSlot = null;
      this._hideSkillsFeedback();
      this._renderSkillsModal();
    });
    this.ui.btnSkillsPresetNum.addEventListener('click', () => {
      this.skillsListeningSlot = null;
      this.skills.applyNumericPreset(this.skillsActiveTab);
      this._showSkillsFeedback('Aktif modun 4 slotu 1-2-3-4 tuşlarına atandı.', false);
      this._renderSkillsModal();
    });
    this.ui.btnSkillsPresetRec.addEventListener('click', () => {
      this.skillsListeningSlot = null;
      this.skills.applyRecommendedPreset(this.skillsActiveTab);
      this._showSkillsFeedback('Bu mod için önerilen yetenek ve tuş düzeni yüklendi.', false);
      this._renderSkillsModal();
    });
    this.ui.btnSkillsReset.addEventListener('click', () => {
      this.skillsListeningSlot = null;
      this.skills.resetAll();
      this._showSkillsFeedback('Tüm modların yetenek ve tuş atamaları sıfırlandı.', false);
      this._renderSkillsModal();
    });

    // Vehicle Garage overlay controls (Strictly Vehicles!)
    document.getElementById('btn-garage-close').addEventListener('click', () => this.closeGarage());
    this.ui.btnGarageApply.addEventListener('click', () => this.applyAndContinueFromGarage());

    // Cabin Science Workshop overlay controls (Base Upgrades & Levels ONLY!)
    this.ui.btnCabinClose?.addEventListener('click', () => this.closeCabinWorkshop());
    this.ui.btnCabinExitYard?.addEventListener('click', () => this.exitCabinToYard());
    this.ui.cabinTabs?.querySelectorAll('.g-tab').forEach((tabBtn) => {
      tabBtn.addEventListener('click', () => {
        this.cabinTab = tabBtn.dataset.tab;
        this._confirmResetSave = false;
        this._renderCabinWorkshopUI();
      });
    });
    this.ui.btnGarageTurntable.addEventListener('click', () => {
      this.garageTurntable = !this.garageTurntable;
      this.ui.btnGarageTurntable.classList.toggle('active', this.garageTurntable);
    });
    this.ui.btnGarageWide?.addEventListener('click', () => {
      this.garageWideView = !this.garageWideView;
      this.garageCockpitPreview = false;
      this.ui.btnGarageCockpit.classList.remove('active');
      this.ui.btnGarageWide.classList.toggle('active', this.garageWideView);
      this.garageBase.vehicle.setDriverVisible(true);
    });
    this.ui.btnGarageCockpit.addEventListener('click', () => {
      this.garageCockpitPreview = !this.garageCockpitPreview;
      if (this.garageCockpitPreview) {
        this.garageWideView = false;
        this.ui.btnGarageWide?.classList.remove('active');
      }
      this.ui.btnGarageCockpit.classList.toggle('active', this.garageCockpitPreview);
      this.garageBase.vehicle.setDriverVisible(!this.garageCockpitPreview);
      this._fpLastMouse = null;
      if (this.garageCockpitPreview) {
        this.cameraRig.resetHeadLook();
        this.showToast('İç kabin önizleme: Oklar veya Fare ile etrafa bak!', 'camera1p');
      }
    });
    this.ui.btnGarageCopilot.addEventListener('click', () => {
      this.sound.unlock();
      this.sound.playRescue();
      const baseVeh = this.garageBase.vehicle;
      const cap = baseVeh.spec.maxSeats;
      if (baseVeh.passengerRoster.length < cap) {
        const coats = [0xe67e22, 0xf1f5f9, 0xec4899, 0x8b5cf6, 0x16a34a, 0x06b6d4, 0x92400e];
        const hats = [0x3b82f6, 0x10b981, 0xfacc15, 0x38bdf8, 0x854d0e, 0xf59e0b, 0x4d7c0f];
        const roles = ['mechanic', 'medic', 'twins_ece', 'twins_can', 'scout', 'engineer', 'ranger'];
        const idx = baseVeh.passengerRoster.length;
        baseVeh.addPassengerVisual(
          coats[idx % coats.length],
          hats[idx % hats.length],
          roles[idx % roles.length]
        );
        this.showToast(`Test yolcusu bindirildi (${idx + 1}/${cap}). İç kabin veya arkadan gör!`, 'seat');
      } else {
        baseVeh.clearPassengers();
        this.showToast('Test yolcuları sıfırlandı.', 'seat');
      }
    });
  }

  _applyMouseHeadLook(e) {
    if (!this._fpLastMouse) {
      this._fpLastMouse = { x: e.clientX, y: e.clientY };
      return;
    }
    const dx = e.clientX - this._fpLastMouse.x;
    const dy = e.clientY - this._fpLastMouse.y;
    this._fpLastMouse.x = e.clientX;
    this._fpLastMouse.y = e.clientY;
    if (Math.hypot(dx, dy) < 120) {
      this.cameraRig.addHeadLook(-dx * 0.0046, -dy * 0.0036);
    }
  }

  _handleLockedMouseLook(dx, dy) {
    if (this.state !== 'playing' && this.state !== 'base' && this.state !== 'cabin') return;
    const activeInVehicle = this.state === 'base' ? this.baseInVehicle : this.state === 'playing' ? this.inVehicle : false;
    const activePlayer =
      this.state === 'cabin'
        ? this.cabinInterior.player
        : this.state === 'base'
          ? this.garageBase.player
          : this.player;
    if (this.cameraRig.mode === 'fp') {
      if (activeInVehicle) {
        this.cameraRig.addHeadLook(-dx * 0.0026, -dy * 0.0022);
      } else if (activePlayer) {
        activePlayer.applyLookDelta(dx, dy);
      }
      return;
    }
    if (this.state === 'playing' && !activeInVehicle) {
      this._pointerNdc.x = THREE.MathUtils.clamp(
        this._pointerNdc.x + (dx / Math.max(1, window.innerWidth)) * 2.2,
        -0.95,
        0.95
      );
      this._pointerNdc.y = THREE.MathUtils.clamp(
        this._pointerNdc.y - (dy / Math.max(1, window.innerHeight)) * 2.2,
        -0.95,
        0.95
      );
      this._hasPointerAim = true;
    }
  }

  _setKey(code, pressed, key = '') {
    if (code === 'KeyW') this.input.forward = pressed;
    if (code === 'KeyS') this.input.backward = pressed;
    if (code === 'KeyA') this.input.left = pressed;
    if (code === 'KeyD') this.input.right = pressed;

    if (code === 'ArrowUp') this.input.lookUp = pressed;
    if (code === 'ArrowDown') this.input.lookDown = pressed;
    if (code === 'ArrowLeft') this.input.lookLeft = pressed;
    if (code === 'ArrowRight') this.input.lookRight = pressed;

    // Arrow keys serve as movement ONLY when NOT in vehicle FPS cockpit
    const activeInVehicle = this.state === 'base' ? this.baseInVehicle : this.state === 'playing' ? this.inVehicle : false;
    const inVehicleFps = activeInVehicle && this.cameraRig.mode === 'fp';
    if (!inVehicleFps) {
      if (code === 'ArrowUp') this.input.forward = pressed;
      if (code === 'ArrowDown') this.input.backward = pressed;
      if (code === 'ArrowLeft') this.input.left = pressed;
      if (code === 'ArrowRight') this.input.right = pressed;
    }

    if (code === 'ShiftLeft' || code === 'ShiftRight') this.input.sprint = pressed;
    this.skills.setKeyHeld(code, pressed);
    if (key === '+' || key === '=' || code === 'Equal' || code === 'NumpadAdd') this.input.fovIn = pressed;
    if (key === '-' || key === '_' || code === 'Minus' || code === 'NumpadSubtract') this.input.fovOut = pressed;
  }

  _clearInput() {
    this.input.forward = false;
    this.input.backward = false;
    this.input.left = false;
    this.input.right = false;
    this.input.lookUp = false;
    this.input.lookDown = false;
    this.input.lookLeft = false;
    this.input.lookRight = false;
    this.input.sprint = false;
    this.input.drift = false;
    this.input.fovIn = false;
    this.input.fovOut = false;
    if (this.skills) this.skills.clearHeld();
  }

  // ============================================================================
  // Mode-Aware 4-Slot Skill System, HUD Bar & Keybind Customization Modal
  // ============================================================================

  _getRepairHintText() {
    return '[R] Tamir Et';
  }

  _syncTitleKeyGrid() {
    if (!this.ui.titleKeyGrid) return;
    const vehSlots = this.skills.getSlots('vehicle');
    const footSlots = this.skills.getSlots('foot');
    const vehSummary = vehSlots
      .map((s) => `${formatKeyLabel(s.key)}:${SKILL_DEFS[s.skillId]?.label || ''}`)
      .join(' · ');
    const footSummary = footSlots
      .map((s) => `${formatKeyLabel(s.key)}:${SKILL_DEFS[s.skillId]?.label || ''}`)
      .join(' · ');

    this.ui.titleKeyGrid.innerHTML = `
      <div class="key-item"><kbd>W A S D</kbd><span>Sürüş / Yürüyüş</span></div>
      <div class="key-item"><kbd>E / R / F</kbd><span>İn-Bin / Araç Tamiri / Etkileşim</span></div>
      <div class="key-item"><kbd>ARAÇ (4)</kbd><span>${vehSummary}</span></div>
      <div class="key-item"><kbd>YAYA (4)</kbd><span>${footSummary}</span></div>
      <div class="key-item"><kbd>C / G</kbd><span>1./3. Kişi Kamera / Garaj</span></div>
      <div class="key-item"><kbd>P / M</kbd><span>Duraklat / Ses</span></div>
    `;
  }

  executeSkill(skillId) {
    if (this.state !== 'playing') return;
    const def = SKILL_DEFS[skillId];
    if (!def) return;
    const expectedMode = this.inVehicle ? 'vehicle' : 'foot';
    if (def.mode !== expectedMode) return;
    if (!this.skills.isSkillEquipped(expectedMode, skillId)) return;

    switch (skillId) {
      case 'veh_horn':
        this.triggerHorn();
        break;
      case 'veh_battery':
        this.useItem('battery');
        break;
      case 'veh_medkit':
        this.useItem('medkit');
        break;
      case 'veh_wipers': {
        const on = this.vehicle.toggleWipers();
        this.showToast(`Silecekler: ${on ? 'AÇIK' : 'KAPALI'}`, 'wiper');
        break;
      }
      case 'foot_dash':
        this.triggerAbility();
        break;
      case 'foot_bottle':
        this.throwBottle();
        break;
      case 'foot_medkit':
        this.useItem('medkit');
        break;
      case 'foot_special':
        this.triggerFAbility();
        break;
      case 'foot_firering':
        this.placeFireRing();
        break;
      case 'foot_taunt':
        this.triggerTaunt();
        break;
      case 'foot_battery':
        this.useItem('battery');
        break;
      default:
        break;
    }
  }

  _renderSkillBarStructure(force = false) {
    if (!this.ui.skillSlotsRow) return;
    const mode = this.inVehicle ? 'vehicle' : 'foot';
    if (!force && this._renderedSkillMode === mode) return;
    this._renderedSkillMode = mode;

    this.ui.skillBarPlate.classList.toggle('mode-vehicle', mode === 'vehicle');
    this.ui.skillBarPlate.classList.toggle('mode-foot', mode === 'foot');
    this.ui.icoSkillMode.innerHTML = icon(mode === 'vehicle' ? 'car' : 'foot', 12);
    this.ui.skillModeTitle.textContent = mode === 'vehicle' ? 'ARAÇ YETENEKLERİ' : 'YAYA YETENEKLERİ';

    const slots = this.skills.getSlots(mode);
    this.ui.skillSlotsRow.innerHTML = '';
    this._hudSkillCards = [];

    slots.forEach((slot, idx) => {
      const def = SKILL_DEFS[slot.skillId];
      if (!def) return;
      const keyLbl = formatKeyLabel(slot.key);

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `skill-card accent-${def.accent}`;
      btn.title = `${def.fullName} [${keyLbl}] — ${def.desc}`;
      btn.innerHTML = `
        <div class="skill-card-top">
          <span class="skill-keycap">${keyLbl}</span>
          <span class="skill-meta-tag"></span>
        </div>
        <span class="skill-card-ico">${icon(def.icon, 18)}</span>
        <span class="skill-card-lbl">${def.label}</span>
        <div class="skill-cd-overlay hidden"></div>
        ${slot.skillId === 'veh_nitro' ? '<div class="skill-gauge-bar"><div class="skill-gauge-fill" style="width:25%"></div></div>' : ''}
      `;

      if (def.kind === 'hold') {
        btn.addEventListener('pointerdown', (e) => {
          e.preventDefault();
          this.sound.unlock();
          this.skills.setButtonHeld(mode, idx, true);
        });
        const release = () => this.skills.setButtonHeld(mode, idx, false);
        btn.addEventListener('pointerup', release);
        btn.addEventListener('pointerleave', release);
        btn.addEventListener('pointercancel', release);
      } else {
        btn.addEventListener('click', () => {
          this.sound.unlock();
          this.executeSkill(slot.skillId);
        });
      }

      this.ui.skillSlotsRow.appendChild(btn);
      this._hudSkillCards.push({
        mode,
        index: idx,
        skillId: slot.skillId,
        def,
        el: btn,
        metaEl: btn.querySelector('.skill-meta-tag'),
        cdEl: btn.querySelector('.skill-cd-overlay'),
        gaugeFillEl: btn.querySelector('.skill-gauge-fill'),
      });
    });
  }

  _updateSkillBarState(carDist = Infinity) {
    const mode = this.inVehicle ? 'vehicle' : 'foot';
    if (this._renderedSkillMode !== mode) {
      this._renderSkillBarStructure(true);
    }

    for (const card of this._hudSkillCards) {
      let meta = '';
      let cd = 0;
      let isActive = false;
      let isEmpty = false;
      let isOutOfRange = false;

      switch (card.skillId) {
        case 'veh_nitro': {
          const pct = Math.round(this.vehicle.nitro);
          meta = `${pct}%`;
          isActive = this.vehicle.nitroActive;
          isEmpty = !this.vehicle.nitroActive && this.vehicle.nitro < 4;
          if (card.gaugeFillEl) card.gaugeFillEl.style.width = `${pct}%`;
          break;
        }
        case 'veh_drift':
          meta = 'TUT';
          isActive = this.vehicle.isDrifting || this.skills.isSkillHeld('vehicle', 'veh_drift');
          break;
        case 'veh_horn':
          cd = this.vehicle.pulseTimer;
          meta = this.vehicle.isUpgradeActive('policeBeacon') ? 'SİREN' : '';
          break;
        case 'veh_battery':
          meta = `x${this.inventory.battery}`;
          isEmpty = this.inventory.battery <= 0;
          break;
        case 'veh_medkit':
          meta = `x${this.inventory.medkit}`;
          isEmpty = this.inventory.medkit <= 0;
          break;
        case 'veh_wipers':
          meta = this.vehicle.wipersOn ? 'AÇIK' : 'KAPALI';
          isActive = this.vehicle.wipersOn;
          break;
        case 'foot_dash':
          cd = this.player.dashCooldown;
          isActive = this.player.isDashing;
          isEmpty = this.player.staminaExhausted || this.player.stamina < PLAYER.DASH_STAMINA_COST;
          meta = isEmpty ? 'YORGUN' : '';
          break;
        case 'foot_bottle':
          cd = this.player.bottleCooldown;
          meta = `x${this.player.bottleAmmo}`;
          isEmpty = this.player.bottleAmmo <= 0;
          break;
        case 'foot_medkit':
          meta = `x${this.inventory.medkit}`;
          isEmpty = this.inventory.medkit <= 0;
          break;
        case 'foot_special':
          cd = this.player.fAbilityCooldown;
          meta = cd > 0 ? '' : 'HAZIR';
          break;
        case 'foot_firering':
          cd = this.player.fireRingCooldown;
          break;
        case 'foot_taunt':
          cd = this.player.tauntCooldown;
          isActive = this.player.tauntTimer > 0;
          break;
        case 'foot_battery':
          meta = `x${this.inventory.battery}`;
          isEmpty = this.inventory.battery <= 0;
          isOutOfRange = !isEmpty && carDist > 7.2;
          break;
        default:
          break;
      }

      card.metaEl.textContent = meta;
      card.el.classList.toggle('is-active', isActive);
      card.el.classList.toggle('is-cooldown', cd > 0);
      card.el.classList.toggle('is-empty', isEmpty);
      card.el.classList.toggle('is-out-of-range', isOutOfRange);

      if (cd > 0) {
        card.cdEl.textContent = `${cd.toFixed(1)}s`;
        card.cdEl.classList.remove('hidden');
      } else {
        card.cdEl.classList.add('hidden');
      }
    }
  }

  openSkillsModal(fromState) {
    this.sound.unlock();
    this._clearInput();
    this.skillsReturnState = fromState;
    this.skillsActiveTab = fromState === 'playing' || fromState === 'paused' ? (this.inVehicle ? 'vehicle' : 'foot') : 'vehicle';
    this.skillsListeningSlot = null;
    this._hideSkillsFeedback();

    this.state = 'skills';
    this.sound.updateEngine(0, false, false);
    if (fromState === 'playing') {
      this.sound.setBgmDuck(true);
    }

    this.ui.pauseOverlay.classList.add('hidden');
    this.ui.skillsOverlay.classList.remove('hidden');
    this._renderSkillsModal();
  }

  closeSkillsModal() {
    this.skillsListeningSlot = null;
    this.ui.skillsOverlay.classList.add('hidden');
    const ret = this.skillsReturnState;
    if (ret === 'title') {
      this.state = 'title';
      this.ui.startOverlay.classList.remove('hidden');
    } else if (ret === 'paused') {
      this.state = 'paused';
      this.ui.pauseOverlay.classList.remove('hidden');
    } else {
      this.state = 'playing';
      this.sound.setBgmDuck(false);
    }
    this._renderSkillBarStructure(true);
  }

  _showSkillsFeedback(msg, isWarn = false) {
    if (!this.ui.skillsFeedback) return;
    this.ui.skillsFeedback.textContent = msg;
    this.ui.skillsFeedback.classList.toggle('is-warn', isWarn);
    this.ui.skillsFeedback.classList.remove('hidden');
  }

  _hideSkillsFeedback() {
    if (this.ui.skillsFeedback) this.ui.skillsFeedback.classList.add('hidden');
  }

  _renderSkillsModal() {
    const mode = this.skillsActiveTab;
    this.ui.tabSkillsVehicle.classList.toggle('active', mode === 'vehicle');
    this.ui.tabSkillsFoot.classList.toggle('active', mode === 'foot');

    this.ui.skillsModeNote.classList.toggle('is-vehicle', mode === 'vehicle');
    if (mode === 'vehicle') {
      this.ui.skillsModeNote.innerHTML =
        '<strong>Araç Modu (En Fazla 4 Yetenek):</strong> Sürüş sırasında yalnızca bu 4 yetenek aktiftir. ' +
        '<strong>Araç içindeyken araç tamir edilemez</strong> — tamir için araçtan inip aracın yanında <strong>[R]</strong> kullanmalısın.';
    } else {
      const shiftBound = this.skills.isKeyBoundInMode('foot', 'Shift');
      this.ui.skillsModeNote.innerHTML =
        '<strong>Yaya Modu (En Fazla 4 Yetenek):</strong> Araç yanına geldiğinde ekranda <strong>(E) Araca Bin</strong> ve hasar varsa <strong>(R) Tamir Et</strong> dairesi belirir. ' +
        'Vana, kazazede ve ters araç etkileşimleri <strong>[F]</strong> tuşundadır.' +
        (shiftBound ? ' <em>(Not: SHIFT şu an bir yeteneğe atandığı için yaya koşusu devre dışıdır.)</em>' : '');
    }

    const slots = this.skills.getSlots(mode);
    const pool = getPoolForMode(mode);

    this.ui.skillsSlotList.innerHTML = '';
    slots.forEach((slot, idx) => {
      const def = SKILL_DEFS[slot.skillId];
      const isListening =
        this.skillsListeningSlot &&
        this.skillsListeningSlot.mode === mode &&
        this.skillsListeningSlot.index === idx;

      const row = document.createElement('div');
      row.className = 'skill-slot-row';

      const optionsHtml = pool
        .map((id) => {
          const d = SKILL_DEFS[id];
          const selected = id === slot.skillId ? 'selected' : '';
          return `<option value="${id}" ${selected}>${d.fullName}</option>`;
        })
        .join('');

      row.innerHTML = `
        <span class="skill-slot-ico accent-${def.accent}">${icon(def.icon, 18)}</span>
        <div class="skill-slot-info">
          <div class="skill-slot-top">
            <span class="skill-slot-num">SLOT ${idx + 1}</span>
            <select class="skill-select" aria-label="Slot ${idx + 1} yeteneği">${optionsHtml}</select>
            <span class="skill-kind-pill ${def.kind === 'hold' ? 'is-hold' : ''}">
              ${def.kind === 'hold' ? 'BASILI TUT' : 'BAS'}
            </span>
          </div>
          <div class="skill-slot-desc">${def.desc}</div>
        </div>
        <button type="button" class="keybind-btn ${isListening ? 'is-listening' : ''}">
          ${isListening ? 'TUŞA BAS...' : formatKeyLabel(slot.key)}
        </button>
      `;

      const selectEl = row.querySelector('.skill-select');
      selectEl.addEventListener('change', () => {
        this.skillsListeningSlot = null;
        this.skills.setSlotSkill(mode, idx, selectEl.value);
        this._showSkillsFeedback(`Slot ${idx + 1} -> ${SKILL_DEFS[selectEl.value].fullName}`, false);
        this._renderSkillsModal();
      });

      const keyBtn = row.querySelector('.keybind-btn');
      keyBtn.addEventListener('click', () => {
        this.skillsListeningSlot = { mode, index: idx };
        this._showSkillsFeedback(`Slot ${idx + 1} için atamak istediğin tuşa bas (ESC: iptal)...`, false);
        this._renderSkillsModal();
      });

      this.ui.skillsSlotList.appendChild(row);
    });
  }

  setDifficulty(id) {
    if (!DIFFICULTY_PRESETS[id]) return;
    this.difficultyId = id;
    this.difficultyConfig = getDifficultyConfig(id);
    this.saveManager.setDifficulty(id);

    // Anlık aktif sefer/araç/oyuncu çarpanlarını hemen güncelle
    if (this.vehicle) {
      this.vehicle.difficultyDamageMult = this.difficultyConfig.vehicleDamageMult;
      this.vehicle.difficultyBatteryDrainMult = this.difficultyConfig.batteryDrainMult;
    }
    if (this.player) {
      this.player.difficultyDamageMult = this.difficultyConfig.zombieDamageMult;
      this.player.staminaRegenMult = this.difficultyConfig.staminaRegenMult;
    }

    this._syncDifficultyUI();
    if (this.state !== 'title') {
      this.showToast(`Zorluk: ${this.difficultyConfig.label} (${this.difficultyConfig.tag})`, 'sliders');
    }
  }

  _syncDifficultyUI() {
    const diff = this.difficultyConfig || getDifficultyConfig(this.difficultyId);
    const id = diff.id;
    const chipCls = id === 'easy' ? 'lp-chip--easy' : id === 'hard' ? 'lp-chip--hard' : 'lp-chip--normal';

    document.querySelectorAll('#lp-menu-diff button, #lp-set-diff button, #pause-diff-group button').forEach((b) => {
      b.classList.toggle('is-on', b.dataset.diff === id);
    });
    if (this.ui.lpTopDiffChip) {
      this.ui.lpTopDiffChip.textContent = `ZORLUK: ${diff.label}`;
      this.ui.lpTopDiffChip.className = `lp-chip ${chipCls}`;
    }
    if (this.ui.hudDiffChip) {
      this.ui.hudDiffChip.textContent = diff.label;
      this.ui.hudDiffChip.className = `lp-chip ${chipCls}`;
      this.ui.hudDiffChip.title = `Zorluk: ${diff.label} — ${diff.desc}`;
    }
    if (this.ui.pauseDiffBadge) {
      this.ui.pauseDiffBadge.textContent = diff.label;
      this.ui.pauseDiffBadge.className = `lp-chip ${chipCls}`;
    }
    if (this.ui.lpMenuDiffTag) {
      this.ui.lpMenuDiffTag.textContent = diff.tag;
      this.ui.lpMenuDiffTag.className = `lp-diff-badge is-${id}`;
    }
    if (this.ui.lpMenuDiffDesc) {
      this.ui.lpMenuDiffDesc.textContent = diff.desc;
    }
  }

  isBaseUnlocked() {
    return Boolean(this.saveManager?.state?.baseUnlocked);
  }

  _syncMenuMetaUI() {
    const save = this.saveManager.state;
    const baseUnlocked = this.isBaseUnlocked();
    const lvlCfg = getLevelConfig(save.selectedLevelId);
    const vehSpec = VEHICLE_MODELS.find((m) => m.id === save.selectedModelId) || VEHICLE_MODELS[0];
    if (this.ui.lpMenuStatLevel) {
      this.ui.lpMenuStatLevel.textContent = lvlCfg ? `Bölüm ${lvlCfg.order || 1}` : 'Bölüm 1';
    }
    if (this.ui.lpMenuStatCar) {
      this.ui.lpMenuStatCar.textContent = vehSpec ? vehSpec.name.split(' ')[0] : 'KAÇIŞ-35';
    }
    if (this.ui.lpMenuStatBase) {
      this.ui.lpMenuStatBase.textContent = baseUnlocked ? `Lv. ${save.baseLevel || 1}` : 'Keşfedilmedi';
    }
    const btnStartBaseInfo = document.getElementById('btn-start-base-info');
    const btnStartDirect = document.getElementById('btn-start-direct');
    const quickRow = btnStartBaseInfo?.closest('.lp-menu__quick-row');
    if (btnStartBaseInfo) btnStartBaseInfo.classList.toggle('hidden', !baseUnlocked);
    if (btnStartDirect) btnStartDirect.classList.toggle('hidden', !baseUnlocked);
    if (quickRow) quickRow.classList.toggle('hidden', !baseUnlocked);
    // Ayarlar paneli senkronizasyonu
    const setMaster = document.getElementById('lp-set-master');
    const setMasterVal = document.getElementById('lp-set-master-val');
    if (setMaster) {
      setMaster.value = String(Math.round(this.sound.masterVolume * 100));
      if (setMasterVal) setMasterVal.textContent = `${Math.round(this.sound.masterVolume * 100)}%`;
    }
    const setBgm = document.getElementById('lp-set-bgm');
    const setBgmVal = document.getElementById('lp-set-bgm-val');
    if (setBgm) {
      setBgm.value = String(Math.round(this.sound.bgmVolume * 100));
      if (setBgmVal) setBgmVal.textContent = `${Math.round(this.sound.bgmVolume * 100)}%`;
    }
    document.querySelectorAll('#lp-set-cam button').forEach((b) => {
      b.classList.toggle('is-on', b.dataset.cam === this.cameraRig.mode);
    });
    document.querySelectorAll('#lp-set-eng button').forEach((b) => {
      b.classList.toggle('is-on', b.dataset.eng === this.sound.engineMode);
    });
  }

  _applyGraphicsQuality(q, savePref = true) {
    const valid = ['low', 'medium', 'high'].includes(q) ? q : 'medium';
    this.graphicsQuality = valid;
    if (savePref) this.saveManager.setGraphicsQuality(valid);
    this.world?.streetLamps?.setQuality(valid);
    // Cap pixelRatio at 1.5 even on high (with MSAA on, 2x DPR quadruples fill-rate on Retina displays)
    const pr =
      valid === 'low'
        ? this._dynResScale || 1
        : valid === 'high'
          ? Math.min(window.devicePixelRatio, 1.5)
          : Math.min(window.devicePixelRatio, 1.25);
    this.renderer.setPixelRatio(pr);
    const shadowsOn = valid !== 'low';
    this.renderer.shadowMap.enabled = shadowsOn;
    if (this.sunLight) {
      this.sunLight.castShadow = shadowsOn;
      const mapSize = valid === 'high' ? 2048 : 1024;
      const frustumHalf = valid === 'high' ? 56 : 48;
      if (this.sunLight.shadow.mapSize.width !== mapSize) {
        this.sunLight.shadow.mapSize.set(mapSize, mapSize);
        if (this.sunLight.shadow.map) {
          this.sunLight.shadow.map.dispose();
          this.sunLight.shadow.map = null;
        }
      }
      const sc = this.sunLight.shadow.camera;
      if (sc.right !== frustumHalf) {
        sc.left = -frustumHalf;
        sc.right = frustumHalf;
        sc.top = frustumHalf;
        sc.bottom = -frustumHalf;
        sc.updateProjectionMatrix();
      }
    }
    this.renderer.shadowMap.needsUpdate = true;
    this.postFX?.setQuality(valid);
    this._pauseRendered = false;
    document.querySelectorAll('#lp-set-gfx button').forEach((b) => {
      b.classList.toggle('is-on', b.dataset.gfx === valid);
    });
  }

  // AdaptiveQuality geri çağrısı: bir basamak düşürür, düşürülecek basamak kalmadıysa false döner.
  _autoDowngradeQuality(avgMs) {
    const fps = Math.round(1000 / avgMs);
    let label = null;
    if (this.graphicsQuality === 'high') {
      this._applyGraphicsQuality('medium', false);
      label = 'ORTA';
    } else if (this.graphicsQuality === 'medium') {
      this._applyGraphicsQuality('low', false);
      label = 'DÜŞÜK';
    } else if ((this._dynResScale || 1) > 0.7) {
      this._dynResScale = this._dynResScale > 0.85 ? 0.8 : 0.67;
      this._applyGraphicsQuality('low', false);
      label = `DÜŞÜK · %${Math.round(this._dynResScale * 100)} ÇÖZÜNÜRLÜK`;
    }
    if (!label) return false;
    this._onGraphicsQualityChanged?.();
    this.showToast(`Akıcılık için grafik kalitesi otomatik ayarlandı: ${label} (${fps} FPS ölçüldü)`, 'sliders');
    return true;
  }

  _ensureIntroCinematic() {
    if (!this.introCinematic) {
      this.introCinematic = new IntroCinematic({
        sound: this.sound,
        onComplete: () => this._enterGameplayFromIntro(),
      });
      this.introCinematic.resize(window.innerWidth, window.innerHeight);
    }
    return this.introCinematic;
  }

  _disposeIntroCinematic() {
    if (this.introCinematic) {
      this.introCinematic.dispose();
      this.introCinematic = null;
    }
  }

  dismissSplashScreen() {
    if (this.state !== 'splash') return;
    this.sound.unlock();
    this.sound.playSplashEnter?.();
    this._clearInput();
    this.state = 'title';
    if (window.LastPulseUI && typeof window.LastPulseUI.dismissSplash === 'function') {
      window.LastPulseUI.dismissSplash();
    } else {
      this.ui.splashScreen?.classList.add('hidden');
      this.ui.startOverlay?.classList.remove('is-behind-splash');
      this.ui.startOverlay?.removeAttribute('aria-hidden');
    }
  }

  _startWithLoading(target = 'level', { demo = false } = {}) {
    this._demoMode = demo;
    this._demoPending = demo;
    const resolvedTarget = target === 'base' && !this.isBaseUnlocked() ? 'level' : target;
    this.sound.unlock();
    this._clearInput();
    this.ui.startOverlay.classList.add('hidden');
    const label = resolvedTarget === 'level' ? 'SEFER HARİTASI HAZIRLANIYOR' : 'ANA ÜS VE GARAJ HAZIRLANIYOR';
    const hasLoadingUi =
      window.LastPulseUI && typeof window.LastPulseUI.runLoadingTransition === 'function';
    const launch = () => {
      if (resolvedTarget === 'level') {
        this.deployToLevel({ playIntroIfFirst: !demo, deferIntroStart: !!hasLoadingUi && !demo });
      } else {
        this.enterBaseMap('title');
      }
    };
    if (hasLoadingUi) {
      window.LastPulseUI
        .runLoadingTransition({ label, durationMs: 900, onMidpoint: launch })
        .then(() => {
          if (this.state === 'intro' && !this.introCinematic?.active) {
            this._ensureIntroCinematic().start();
          }
        });
    } else {
      launch();
    }
  }

  returnToMainMenu() {
    this.sound.unlock();
    this.sound.updateEngine(0, false, false);
    this.sound.stopSurvivorHelp();
    this.sound.setBgmActive(false);
    this._clearInput();
    this._clearHudFx();
    this.tutorial?.abort();
    this.fieldGaragePanel?.hide();
    this._demoMode = false;
    this.state = 'title';
    this.fpLook?.sync();
    this.ui.hud.classList.add('hidden');
    this.ui.hud.classList.remove('is-base-mode', 'is-cabin-mode');
    this.ui.pauseOverlay.classList.add('hidden');
    this.ui.endOverlay.classList.add('hidden');
    this.ui.choiceModal.classList.add('hidden');
    this.ui.garageOverlay.classList.add('hidden');
    this.ui.cabinOverlay?.classList.add('hidden');
    this.ui.skillsOverlay?.classList.add('hidden');
    this.ui.splashScreen?.classList.add('hidden');
    this.ui.startOverlay.classList.remove('is-behind-splash', 'hidden');
    this.ui.startOverlay.removeAttribute('aria-hidden');
    this._syncDifficultyUI();
    this._syncMenuMetaUI();
    if (window.LastPulseUI) {
      window.LastPulseUI.resetPauseConfirm?.();
      window.LastPulseUI.setMenuPanel('play');
    }
  }

  playTitleCinematic() {
    this.sound.unlock();
    this.sound.stopSurvivorHelp();
    this.sound.setBgmActive(false);
    this._clearInput();
    this._clearHudFx();
    this._introReturnToRun = false;
    this._introTargetAfter = this.isBaseUnlocked() ? 'garage' : 'title';
    this.state = 'intro';
    this.ui.startOverlay.classList.add('hidden');
    this.ui.hud.classList.add('hidden');
    this._ensureIntroCinematic().start();
  }

  startGame() {
    this.deployToLevel({ playIntroIfFirst: true });
  }

  deployToLevel({ playIntroIfFirst = false, deferIntroStart = false } = {}) {
    this.sound.unlock();
    this.sound.stopSurvivorHelp();
    this.sound.setBgmActive(false);
    this._clearInput();

    // Enforce unlocked vehicle & level invariants from SaveManager
    const save = this.saveManager.state;
    const vehStatus = getVehicleUnlockStatus(save.selectedModelId, save);
    this.selectedModelId = vehStatus.unlocked ? save.selectedModelId : 'pickup';
    this.selectedUpgrades = { ...save.selectedUpgrades };
    this.selectedPaintHex = save.selectedPaintHex;
    const lvlStatus = getLevelStatus(save.selectedLevelId, save);
    this.selectedLevelId = lvlStatus.unlocked ? save.selectedLevelId : LEVELS[0].id;
    this.activeLevelConfig = getLevelConfig(this.selectedLevelId);

    this._baseCalloutEls = null;
    this._cabinCalloutEls = null;
    this._buildLevelScene(this.activeLevelConfig);

    this.ui.hud.classList.remove('is-base-mode');
    this.ui.hud.classList.remove('is-cabin-mode');
    this.ui.endOverlay.classList.add('hidden');
    this.ui.pauseOverlay.classList.add('hidden');
    this.ui.choiceModal.classList.add('hidden');
    this.ui.garageOverlay.classList.add('hidden');
    this.ui.cabinOverlay?.classList.add('hidden');
    this.ui.startOverlay.classList.add('hidden');

    const isFirstLevel =
      this.selectedLevelId === LEVELS[0].id || (this.activeLevelConfig && this.activeLevelConfig.order === 1);
    if (playIntroIfFirst && isFirstLevel) {
      this._hasPlayedIntroThisSession = true;
      this._introReturnToRun = false;
      this._introTargetAfter = 'playing';
      this.state = 'intro';
      this.ui.hud.classList.add('hidden');
      this.fpLook?.sync();
      if (!deferIntroStart) {
        this._ensureIntroCinematic().start();
      }
      return;
    }

    this._enterGameplayAfterBuild();
    if (this._demoMode && this._demoPending) {
      this._demoPending = false;
      this._applyDemoSetup();
    }
  }

  _enterGameplayAfterBuild() {
    this._clearInput();
    this.state = 'playing';
    this.ui.hud.classList.remove('is-base-mode');
    this.ui.hud.classList.remove('is-cabin-mode');
    this.ui.hud.classList.remove('hidden');
    this.cameraRig.initialized = false;
    this.fpLook?.sync();
    this.sound.stopSurvivorHelp();
    this.sound.setBgmActive(true, { ducked: false });
    this._lastInVehicleUI = null;
    this._syncPauseButton();
    this._renderSeatPips();
    this._updateHUD(this.vehicle.position);
    this.showToast(
      `${this.activeLevelConfig.name} başladı (${this.vehicle.spec.name}).`,
      'car'
    );
  }

  replayIntro() {
    this.sound.unlock();
    this.sound.stopSurvivorHelp();
    this.sound.setBgmActive(false);
    this._clearInput();
    this._introReturnToRun = true;
    this._introTargetAfter = 'playing';
    this.state = 'intro';
    this.ui.pauseOverlay.classList.add('hidden');
    this.ui.hud.classList.add('hidden');
    this.sound.updateEngine(0, false, false);
    this._ensureIntroCinematic().start();
  }

  _enterGameplayFromIntro() {
    this._clearInput();
    // Free intro scene's 2048x2048 shadow map, textures, vehicle & forest from VRAM right away!
    this._disposeIntroCinematic();
    if (this._introTargetAfter === 'title') {
      this._introTargetAfter = 'playing';
      this.returnToMainMenu();
      return;
    }
    if (this._introTargetAfter === 'garage') {
      this._introTargetAfter = 'playing';
      if (this.isBaseUnlocked()) this.enterBaseMap('title');
      else this.returnToMainMenu();
      return;
    }
    this.state = 'playing';
    this.ui.hud.classList.remove('is-base-mode');
    this.ui.hud.classList.remove('hidden');
    this.cameraRig.initialized = false;
    this.fpLook?.sync();
    this.sound.setBgmActive(true, { ducked: false });
    this._syncPauseButton();
    this._renderSeatPips();
    this._updateHUD(this.inVehicle ? this.vehicle.position : this.player.position);

    if (!this._introReturnToRun) {
      this.vehicle.speed = 7.5;
      const lvCfg = getTerrainLevelConfig(this.level);
      const tod = this.timeOfDay.state;
      this.showToast(
        `${this.activeLevelConfig.name} — ${this.vehicle.spec.name} yolda! (${tod.label} · ${tod.clockStr} · Sürtünme x${lvCfg.frictionMult.toFixed(2)})`,
        'car'
      );
    } else {
      this.showToast('Kaçışa devam ediliyor.', 'car');
    }
    this._introReturnToRun = false;
  }

  startBaseDiscoveryCinematic(summary = null) {
    this.sound.unlock();
    this.sound.updateEngine(0, false, false);
    this.sound.stopSurvivorHelp();
    this.sound.setBgmActive(false);
    this._clearInput();
    this._clearHudFx();

    this._pendingDiscoverySummary = summary;
    this._syncBaseVehicleToSave();

    this.state = 'base_discovery';
    this.fpLook?.sync();
    this.ui.hud.classList.add('hidden');
    this.ui.hud.classList.remove('is-base-mode', 'is-cabin-mode');
    this.ui.startOverlay.classList.add('hidden');
    this.ui.pauseOverlay.classList.add('hidden');
    this.ui.endOverlay.classList.add('hidden');
    this.ui.choiceModal.classList.add('hidden');
    this.ui.garageOverlay.classList.add('hidden');
    this.ui.cabinOverlay?.classList.add('hidden');
    if (this.ui.zombieTagLayer) this.ui.zombieTagLayer.innerHTML = '';

    this.baseDiscoveryCinematic.start();
  }

  _enterBaseAfterDiscovery() {
    const summary = this._pendingDiscoverySummary;
    this._pendingDiscoverySummary = null;
    this.enterBaseMap('ended');

    if (summary) {
      const gainedParts = MATERIAL_DEFS
        .map((m) => {
          const amt = summary.banked?.[m.id] || 0;
          return amt > 0 ? `+${amt} ${m.name}` : '';
        })
        .filter(Boolean)
        .join(' · ');
      const rescuedTxt = summary.rescuedCount > 0 ? ` · ${summary.rescuedCount} kurtulan üsse katıldı` : '';
      this.showToast(
        `Yeni Ana Üs Keşfedildi! Bölüm 1 ganimetleri depoya aktarıldı${gainedParts ? ` (${gainedParts})` : ''}${rescuedTxt}.`,
        'garage'
      );
    }
  }

  abortLevelToBase() {
    if (this.state !== 'paused' && this.state !== 'playing') return;
    this.sound.unlock();
    this.sound.updateEngine(0, false, false);
    this.sound.stopSurvivorHelp();
    this.sound.setBgmActive(false);
    this._clearInput();
    // Abandoning mid-level forfeits unextracted runLoot cleanly!
    this.runLoot = createEmptyMaterials();
    this.ui.pauseOverlay.classList.add('hidden');
    this.ui.hud.classList.add('hidden');
    if (this.isBaseUnlocked()) {
      this.enterBaseMap('title');
      this.showToast('Görev iptal edildi — tahliye edilmeyen sefer ganimeti kaybedildi.', 'horde');
    } else {
      this.returnToMainMenu();
      this.showToast('Görev iptal edildi — ana menüye dönüldü.', 'horde');
    }
  }

  togglePause() {
    if (this.state === 'playing') {
      this.state = 'paused';
      this.fpLook?.sync();
      this._clearInput();
      if (this.ui.boostVignette) this.ui.boostVignette.classList.remove('active');
      this.sound.updateEngine(0, false, false);
      this.sound.setBgmActive(false);
      this.ui.pauseZone.textContent = `Bölge: ${this.currentZoneName}`;
      const btnPauseAbort = document.getElementById('btn-pause-abort');
      if (btnPauseAbort) btnPauseAbort.classList.toggle('hidden', !this.isBaseUnlocked());
      this._renderPauseCrew();
      this._syncPauseAudioUI();
      this._syncPauseTimeUI();
      this.ui.pauseOverlay.classList.remove('hidden');
      this._syncPauseButton();
    } else if (this.state === 'paused') {
      this.state = 'playing';
      this.fpLook?.sync();
      this.sound.setBgmActive(true, { ducked: false });
      this.ui.pauseOverlay.classList.add('hidden');
      this._syncPauseButton();
    }
  }

  _syncPauseButton() {
    const isPaused = this.state === 'paused';
    this.ui.btnPause.classList.toggle('is-paused', isPaused);
    this.ui.icoPause.innerHTML = icon(isPaused ? 'play' : 'pause', 15);
    this.ui.pauseBtnLabel.textContent = isPaused ? 'BAŞLAT' : 'DURDUR';
  }

  _renderPauseCrew() {
    if (this.passengers.length === 0) {
      this.ui.pauseCrewBox.classList.add('hidden');
      return;
    }
    this.ui.pauseCrewBox.classList.remove('hidden');
    this.ui.pauseCrewList.innerHTML = this.passengers
      .map((p) => `<span class="crew-badge">${icon(p.roleIcon, 13)}<span>${p.name}</span></span>`)
      .join('');
  }

  _syncPauseAudioUI() {
    if (this.ui.pauseVolMaster) {
      this.ui.pauseVolMaster.value = String(this.sound.masterVolume);
      this.ui.pauseVolMasterVal.textContent = `${Math.round(this.sound.masterVolume * 100)}%`;
    }
    if (this.ui.pauseVolBgm) {
      this.ui.pauseVolBgm.value = String(this.sound.bgmVolume);
      this.ui.pauseVolBgmVal.textContent = `${Math.round(this.sound.bgmVolume * 100)}%`;
    }
    if (this.ui.btnEngSample && this.ui.btnEngSynth) {
      const isSample = this.sound.engineMode === 'sample';
      this.ui.btnEngSample.classList.toggle('active', isSample);
      this.ui.btnEngSynth.classList.toggle('active', !isSample);
    }
  }

  _syncPauseTimeUI() {
    if (!this.ui.pauseTimeBtns) return;
    const curLabel = this.timeOfDay.state.label;
    this.ui.pauseTimeBtns.forEach((btn) => {
      const p = TIME_PRESETS.find((t) => t.id === btn.dataset.tod);
      btn.classList.toggle('active', !!p && p.label === curLabel);
    });
  }

  _renderSeatPips(animateNewCount = 0) {
    const count = this.passengers.length;
    const maxSeats = this.vehicle ? this.vehicle.spec.maxSeats : VEHICLE.MAX_SEATS;
    const total = Math.max(maxSeats, count);
    const newStartIdx = animateNewCount > 0 ? Math.max(0, count - animateNewCount) : total;
    let html = '';
    for (let i = 0; i < total; i++) {
      let cls = i < count ? (i >= maxSeats ? 'seat-pip overload' : 'seat-pip filled') : 'seat-pip';
      if (i >= newStartIdx && i < count) cls += ' is-new';
      html += `<span class="${cls}"></span>`;
    }
    this.ui.seatPips.innerHTML = html;
    this.ui.valSeats.textContent = `${count}/${maxSeats}`;
  }

  _restoreRealPassengersToVehicle() {
    this.vehicle.clearPassengers();
    this.passengers.forEach((p) => {
      this.vehicle.addPassengerVisual(
        p.coatColor ?? 0x8b5cf6,
        p.hatColor ?? 0x38bdf8,
        p.roleKey || p.roleIcon || 'mechanic',
        p.npcId || null,
        p.phenotype || null,
        !!p.isInfected
      );
    });
  }

  _syncBaseVehicleToSave() {
    const save = this.saveManager.state;
    const vehStatus = getVehicleUnlockStatus(save.selectedModelId, save);
    this.selectedModelId = vehStatus.unlocked ? save.selectedModelId : 'pickup';
    this.selectedUpgrades = { ...save.selectedUpgrades };
    this.selectedPaintHex = save.selectedPaintHex;
    const lvlStatus = getLevelStatus(save.selectedLevelId, save);
    this.selectedLevelId = lvlStatus.unlocked ? save.selectedLevelId : LEVELS[0].id;
    this.activeLevelConfig = getLevelConfig(this.selectedLevelId);

    const baseStage = getBaseStage(save.baseLevel);
    const bonuses = baseStage.functionalBonuses || {};
    this.garageBase.rebuildBaseStage(save.baseLevel);
    this.garageBase.setPreviewVehicle({
      modelId: this.selectedModelId,
      upgrades: this.selectedUpgrades,
      paintHex: this.selectedPaintHex,
      locked: false,
    });
    const baseVeh = this.garageBase.vehicle;
    baseVeh.baseSpeedMult = bonuses.speedMult || 1.0;
    baseVeh.maxHull += bonuses.hullBonus || 0;
    baseVeh.hull = baseVeh.maxHull;
    baseVeh.maxBattery += bonuses.batteryBonus || 0;
    baseVeh.battery = baseVeh.maxBattery;
    baseVeh.clearPassengers();
    return { save, baseStage };
  }

  enterBaseMap(fromState = 'title') {
    if (!this.isBaseUnlocked()) {
      if (fromState === 'title') {
        this.deployToLevel({ playIntroIfFirst: true });
      } else {
        this.returnToMainMenu();
      }
      return;
    }
    if (fromState !== 'title' && fromState !== 'ended') {
      return;
    }
    this.sound.unlock();
    this.sound.updateEngine(0, false, false);
    this.sound.stopSurvivorHelp();
    this.sound.setBgmActive(false);
    this._clearInput();
    this.garageReturnState = fromState;
    this.garageCockpitPreview = false;
    this.garageWideView = false;

    const { baseStage } = this._syncBaseVehicleToSave();
    this.cabinInterior.rebuildStage(baseStage.level);
    this.garageBase.resetVehicleToBay();
    this.garageBase.spawnPlayerInYard();
    this.garageBase.vehicle.setDriverVisible(false);
    this.garageBase.vehicle.setHandsVisible(false);
    this.garageBase.player.group.visible = true;
    if (this.garageBase.player.headGroup) this.garageBase.player.headGroup.visible = this.cameraRig.mode !== 'fp';

    this.baseInVehicle = false;
    this._cabinCooldown = 1.0;
    this._gateCooldown = 1.0;
    this._cabinCalloutEls = null;
    this._lastInVehicleUI = null;
    this._partStripHash = '';
    this.cameraRig.initialized = false;
    this.cameraRig.resetHeadLook();

    this.state = 'base';
    this.ui.startOverlay.classList.add('hidden');
    this.ui.pauseOverlay.classList.add('hidden');
    this.ui.endOverlay.classList.add('hidden');
    this.ui.choiceModal.classList.add('hidden');
    this.ui.garageOverlay.classList.add('hidden');
    this.ui.cabinOverlay?.classList.add('hidden');
    this.ui.partDamageStrip?.classList.add('hidden');
    if (this.ui.zombieTagLayer) this.ui.zombieTagLayer.innerHTML = '';
    this.ui.hud.classList.remove('is-cabin-mode');
    this.ui.hud.classList.add('is-base-mode');
    this.ui.hud.classList.remove('hidden');

    this._mountBaseCallouts();
    this._renderBaseSeatPips();
    this._updateBaseHUD();
    this.fpLook?.sync();

    this.showToast(
      `${baseStage.name} (Üs Lv.${baseStage.level}) — Kulübeye (Dr. Selin) gir, Garaj Tezgahında [F] aracı modifiye et veya [E] ile araca bin.`,
      'garage'
    );
  }

  toggleBaseVehicle() {
    if (this.state !== 'base') return;
    const veh = this.garageBase.vehicle;
    const ply = this.garageBase.player;
    if (this.baseInVehicle) {
      veh.speed = 0;
      const exitPos = veh.getExitPosition(this.garageBase.colliders || []);
      ply.spawnAt(exitPos, veh.yaw);
      ply.group.visible = true;
      if (ply.headGroup) ply.headGroup.visible = this.cameraRig.mode !== 'fp';
      veh.setDriverVisible(false);
      veh.setHandsVisible(false);
      this.baseInVehicle = false;
      this.cameraRig.resetHeadLook();
      this.sound.playDoorToggle(false);
      this.showToast('Araçtan indin. Soldaki Kulübeye veya Garaj Tezgahına yürüyebilirsin.', 'foot');
    } else {
      const dist = Math.hypot(ply.position.x - veh.position.x, ply.position.z - veh.position.z);
      if (dist <= PLAYER.ENTER_EXIT_RADIUS + 0.6) {
        ply.hideInVehicle();
        veh.setDriverVisible(this.cameraRig.mode !== 'fp');
        veh.setHandsVisible(true);
        this.baseInVehicle = true;
        this.cameraRig.resetHeadLook();
        this.sound.playDoorToggle(true);
        this.showToast(`${veh.spec.name} aracına bindin! Kuzey Kapısından sürerek sefere çık.`, 'car');
      } else {
        this.showToast('Araca binmek için biraz daha yaklaş.', 'car');
      }
    }
  }

  tryInteractBaseContext() {
    if (this.state !== 'base') return;
    const ply = this.garageBase.player;
    const veh = this.garageBase.vehicle;
    if (!this.baseInVehicle && (this.garageBase.isNearCabinDoorPrompt(ply.position) || this.garageBase.isPlayerNearCabinDoor(ply.position))) {
      this.enterCabinInterior();
      return;
    }
    if (!this.baseInVehicle && this.garageBase.isNearGarageBenchPrompt(ply.position)) {
      this.openGarage('base');
      return;
    }
    if (this.baseInVehicle && (this.garageBase.isNearExitGatePrompt(veh.position) || this.garageBase.isInExitGate(veh.position))) {
      this.ui.hud.classList.remove('is-base-mode');
      this._baseCalloutEls = null;
      this.deployToLevel({ playIntroIfFirst: true });
      return;
    }
    if (!this.baseInVehicle && this.garageBase.isNearExitGatePrompt(ply.position)) {
      this.showToast('Sefere çıkmak için önce [E] ile garajdaki aracına binmelisin!', 'car');
    }
  }

  _mountBaseCallouts() {
    this.ui.calloutLayer.innerHTML = '';
    const anchors = [
      {
        label: 'BİLİM KULÜBESİ (İÇ MEKAN)',
        ico: 'lab',
        worldPos: new THREE.Vector3(BASE_CABIN_DOOR_POS.x - 1.1, 3.05, BASE_CABIN_DOOR_POS.z),
      },
      {
        label: 'ARAÇ GARAJI (ARABALAR)',
        ico: 'garage',
        worldPos: new THREE.Vector3(BASE_GARAGE_BENCH_POS.x, 2.35, BASE_GARAGE_BENCH_POS.z),
      },
      {
        label: 'SEFER ÇIKIŞ KAPISI',
        ico: 'extract',
        worldPos: new THREE.Vector3(BASE_EXIT_GATE_POS.x, 3.85, BASE_EXIT_GATE_POS.z + 1.2),
      },
    ];
    this._baseCalloutEls = anchors.map((a) => {
      const el = document.createElement('div');
      el.className = 'shout-bubble hidden';
      el.innerHTML = `${icon(a.ico, 13)}<span>${a.label}</span>`;
      this.ui.calloutLayer.appendChild(el);
      return { el, worldPos: a.worldPos };
    });
  }

  _updateBaseCallouts() {
    if (!this._baseCalloutEls) return;
    const active = this.state === 'base';
    const focus = this.baseInVehicle ? this.garageBase.vehicle.position : this.garageBase.player.position;
    for (let i = 0; i < this._baseCalloutEls.length; i++) {
      const item = this._baseCalloutEls[i];
      if (!active) {
        item.el.classList.add('hidden');
        continue;
      }
      const dist = Math.hypot(focus.x - item.worldPos.x, focus.z - item.worldPos.z);
      if (dist > 34) {
        item.el.classList.add('hidden');
        continue;
      }
      const proj = item.worldPos.clone().project(this.camera);
      if (proj.z > 1 || Math.abs(proj.x) > 1.04 || Math.abs(proj.y) > 1.04) {
        item.el.classList.add('hidden');
        continue;
      }
      const x = (proj.x * 0.5 + 0.5) * window.innerWidth;
      const y = (-proj.y * 0.5 + 0.5) * window.innerHeight;
      item.el.style.left = `${x}px`;
      item.el.style.top = `${y + Math.sin(this.elapsedTime * 3.5 + i) * 2.5}px`;
      item.el.style.opacity = `${THREE.MathUtils.clamp(1.2 - dist / 34, 0.4, 1)}`;
      item.el.classList.remove('hidden');
    }
  }

  _renderBaseSeatPips() {
    const veh = this.garageBase.vehicle;
    const maxSeats = veh ? veh.spec.maxSeats : VEHICLE.MAX_SEATS;
    let html = '';
    for (let i = 0; i < maxSeats; i++) {
      html += '<span class="seat-pip"></span>';
    }
    this.ui.seatPips.innerHTML = html;
    this.ui.valSeats.textContent = `0/${maxSeats}`;
  }

  _updateBaseHUD() {
    const veh = this.garageBase.vehicle;
    const ply = this.garageBase.player;
    const save = this.saveManager.state;
    const lvlCfg = getLevelConfig(save.selectedLevelId);
    const shortCarName = veh.spec.name.split(' ')[0];

    if (this._lastInVehicleUI !== this.baseInVehicle) {
      this._lastInVehicleUI = this.baseInVehicle;
      this.ui.icoMode.innerHTML = icon(this.baseInVehicle ? 'car' : 'foot', 14);
      this.ui.icoMode.classList.toggle('is-foot', !this.baseInVehicle);
      this.ui.icoDoor.innerHTML = icon(this.baseInVehicle ? 'doorExit' : 'doorEnter', 17);
      this.ui.carToggleLabel.textContent = this.baseInVehicle ? 'İN' : 'BİN';
    }
    this.ui.modeLabel.textContent = this.baseInVehicle ? shortCarName : 'ÜS / YAYA';

    const kmh = this.baseInVehicle
      ? Math.round(Math.abs(veh.speed) * 3.1)
      : Math.round(ply.currentSpeed * 2.1);
    this.ui.speedReadout.textContent = `${kmh} KM/S`;

    const batPct = Math.round((veh.battery / veh.maxBattery) * 100);
    const hullPct = Math.round((veh.hull / veh.maxHull) * 100);
    const hpPct = Math.round(ply.health);
    this.ui.barBattery.style.width = `${batPct}%`;
    this.ui.valBattery.textContent = `${Math.round(veh.battery)}`;
    this.ui.barHull.style.width = `${hullPct}%`;
    this.ui.barHull.className = 'meter-fill f-ochre';
    this.ui.valHull.textContent = `${Math.round(veh.hull)}`;
    this.ui.valHull.classList.remove('is-broken');
    this.ui.barHealth.style.width = `${hpPct}%`;
    this.ui.valHealth.textContent = `${hpPct}`;
    const stamPct = Math.round(ply.stamina);
    this.ui.staminaRow.classList.toggle('hidden', this.baseInVehicle);
    this.ui.barStamina.style.width = `${stamPct}%`;
    this.ui.valStamina.textContent = `${stamPct}`;
    this.ui.footStatusStrip.classList.add('hidden');

    // In Base Map, display persistent warehouse stash counts in top-right counters
    this.ui.valRep.textContent = `${save.stats?.bestReputation || 50}`;
    if (this.ui.valLootScrap) this.ui.valLootScrap.textContent = `${save.materials.scrap || 0}`;
    if (this.ui.valLootMetal) this.ui.valLootMetal.textContent = `${save.materials.metal || 0}`;
    if (this.ui.valLootParts) this.ui.valLootParts.textContent = `${save.materials.parts || 0}`;
    if (this.ui.valLootFuel) this.ui.valLootFuel.textContent = `${save.materials.fuel || 0}`;

    const carDist = !this.baseInVehicle
      ? Math.hypot(ply.position.x - veh.position.x, ply.position.z - veh.position.z)
      : Infinity;

    if (!this.baseInVehicle && this.garageBase.isNearCabinDoorPrompt(ply.position)) {
      this._setContextPrompt(`${icon('lab', 16)}<span>Bilim Kulübesi (İç Mekan) — [F] veya Kapıdan İçeri Gir</span>`);
    } else if (!this.baseInVehicle && this.garageBase.isNearGarageBenchPrompt(ply.position)) {
      this._setContextPrompt(`${icon('garage', 16)}<span>Araç Garajı Tezgahı — [F] Araç Seç / Kilit Aç / Modifiye Et</span>`);
    } else if (this.baseInVehicle && this.garageBase.isNearExitGatePrompt(veh.position)) {
      this._setContextPrompt(`${icon('extract', 16)}<span>${lvlCfg.name} — [F] veya İleri Sürerek Seferi Başlat</span>`);
    } else if (!this.baseInVehicle && this.garageBase.isNearExitGatePrompt(ply.position)) {
      this._setContextPrompt(`${icon('car', 16)}<span>Kuzey Sefer Kapısı — Sefere çıkmak için önce [E] ile aracına bin</span>`);
    } else if (!this.baseInVehicle && carDist <= PLAYER.ENTER_EXIT_RADIUS + 0.8) {
      this._setContextPrompt(`${icon('car', 16)}<span>${veh.spec.name} aracına binmek için [E] tuşuna bas</span>`);
    } else {
      this._setContextPrompt('');
    }
  }

  enterCabinInterior() {
    if (this.state !== 'base') return;
    this.sound.unlock();
    this.sound.updateEngine(0, false, false);
    this._clearInput();

    const save = this.saveManager.state;
    this.cabinInterior.rebuildStage(save.baseLevel);
    this.cabinInterior.spawnPlayerAtEntrance();
    this.cabinInterior.player.group.visible = true;
    if (this.cabinInterior.player.headGroup) this.cabinInterior.player.headGroup.visible = this.cameraRig.mode !== 'fp';

    this._baseCalloutEls = null;
    this._cabinDoorCooldown = 1.2;
    this.cameraRig.initialized = false;
    this.cameraRig.resetHeadLook();

    this.state = 'cabin';
    this.ui.startOverlay.classList.add('hidden');
    this.ui.pauseOverlay.classList.add('hidden');
    this.ui.garageOverlay.classList.add('hidden');
    this.ui.cabinOverlay?.classList.add('hidden');
    this.ui.hud.classList.remove('is-base-mode');
    this.ui.hud.classList.add('is-cabin-mode');
    this.ui.hud.classList.remove('hidden');

    this._mountCabinCallouts();
    this._updateCabinHUD();
    this.fpLook?.sync();
    this.showToast('Bilim Kulübesine girdin. Dr. Selin Demir tezgahın başında!', 'lab');
  }

  exitCabinToYard() {
    if (this.state !== 'cabin' && this.state !== 'cabin_ui') return;
    this.sound.unlock();
    this._clearInput();
    this.ui.cabinOverlay?.classList.add('hidden');
    this._cabinCalloutEls = null;

    this._syncBaseVehicleToSave();
    this.garageBase.resetVehicleToBay();
    this.garageBase.placePlayerOutsideCabinDoor();
    this.garageBase.vehicle.setDriverVisible(false);
    this.garageBase.vehicle.setHandsVisible(false);
    this.garageBase.player.group.visible = true;
    if (this.garageBase.player.headGroup) this.garageBase.player.headGroup.visible = this.cameraRig.mode !== 'fp';
    this.baseInVehicle = false;
    this._cabinCooldown = 2.0;
    this._gateCooldown = 1.0;
    this._lastInVehicleUI = null;
    this.cameraRig.initialized = false;
    this.cameraRig.resetHeadLook();

    this.state = 'base';
    this.ui.hud.classList.remove('is-cabin-mode');
    this.ui.hud.classList.add('is-base-mode');
    this.ui.hud.classList.remove('hidden');
    this._mountBaseCallouts();
    this._renderBaseSeatPips();
    this._updateBaseHUD();
    this.fpLook?.sync();
    this.showToast('Üs Avlusuna çıktın. Sağdaki Garajda aracını hazırlayıp sefere çıkabilirsin.', 'garage');
  }

  tryInteractCabinContext() {
    if (this.state !== 'cabin') return;
    const ply = this.cabinInterior.player;
    if (this.cabinInterior.isNearWorkbenchPrompt(ply.position)) {
      this.openCabinWorkshop();
      return;
    }
    if (this.cabinInterior.isNearExitDoorPrompt(ply.position) || this.cabinInterior.isAtExitDoor(ply.position)) {
      this.exitCabinToYard();
    }
  }

  openCabinWorkshop() {
    if (this.state !== 'cabin') return;
    this.sound.unlock();
    this._clearInput();
    this._confirmResetSave = false;
    this.state = 'cabin_ui';
    this.fpLook?.sync();
    this.ui.hud.classList.add('hidden');
    this.ui.cabinOverlay?.classList.remove('hidden');
    this._renderCabinWorkshopUI();
  }

  closeCabinWorkshop() {
    if (this.state !== 'cabin_ui') return;
    this.ui.cabinOverlay?.classList.add('hidden');
    this.cabinInterior.player.group.visible = true;
    if (this.cabinInterior.player.headGroup) this.cabinInterior.player.headGroup.visible = this.cameraRig.mode !== 'fp';
    this.cameraRig.initialized = false;
    this.state = 'cabin';
    this.ui.hud.classList.add('is-cabin-mode');
    this.ui.hud.classList.remove('hidden');
    this._mountCabinCallouts();
    this._updateCabinHUD();
    this.fpLook?.sync();
  }

  _mountCabinCallouts() {
    this.ui.calloutLayer.innerHTML = '';
    const anchors = [
      {
        label: 'DR. SELİN · BİLİM ATÖLYESİ',
        ico: 'lab',
        worldPos: new THREE.Vector3(CABIN_SCIENTIST_POS.x, 2.25, CABIN_SCIENTIST_POS.z),
      },
      {
        label: 'AVLÜYA ÇIKIŞ KAPISI',
        ico: 'doorExit',
        worldPos: new THREE.Vector3(CABIN_EXIT_POS.x, 2.1, CABIN_EXIT_POS.z),
      },
    ];
    this._cabinCalloutEls = anchors.map((a) => {
      const el = document.createElement('div');
      el.className = 'shout-bubble hidden';
      el.innerHTML = `${icon(a.ico, 13)}<span>${a.label}</span>`;
      this.ui.calloutLayer.appendChild(el);
      return { el, worldPos: a.worldPos };
    });
  }

  _updateCabinCallouts() {
    if (!this._cabinCalloutEls) return;
    const active = this.state === 'cabin';
    for (let i = 0; i < this._cabinCalloutEls.length; i++) {
      const item = this._cabinCalloutEls[i];
      if (!active) {
        item.el.classList.add('hidden');
        continue;
      }
      const proj = item.worldPos.clone().project(this.camera);
      if (proj.z > 1 || Math.abs(proj.x) > 1.05 || Math.abs(proj.y) > 1.05) {
        item.el.classList.add('hidden');
        continue;
      }
      const x = (proj.x * 0.5 + 0.5) * window.innerWidth;
      const y = (-proj.y * 0.5 + 0.5) * window.innerHeight;
      item.el.style.left = `${x}px`;
      item.el.style.top = `${y + Math.sin(this.elapsedTime * 3.4 + i) * 2.5}px`;
      item.el.style.opacity = '1';
      item.el.classList.remove('hidden');
    }
  }

  _updateCabinHUD() {
    const ply = this.cabinInterior.player;
    const save = this.saveManager.state;
    if (this._lastInVehicleUI !== 'cabin') {
      this._lastInVehicleUI = 'cabin';
      this.ui.icoMode.innerHTML = icon('foot', 14);
      this.ui.icoMode.classList.add('is-foot');
      this.ui.modeLabel.textContent = 'KULÜBE';
    }
    this.ui.speedReadout.textContent = `${Math.round(ply.currentSpeed * 2.1)} KM/S`;

    const hpPct = Math.round(ply.health);
    this.ui.barHealth.style.width = `${hpPct}%`;
    this.ui.valHealth.textContent = `${hpPct}`;
    const stamPct = Math.round(ply.stamina);
    this.ui.staminaRow.classList.remove('hidden');
    this.ui.barStamina.style.width = `${stamPct}%`;
    this.ui.valStamina.textContent = `${stamPct}`;
    this.ui.footStatusStrip.classList.add('hidden');

    this.ui.valRep.textContent = `${save.stats?.bestReputation || 50}`;
    if (this.ui.valLootScrap) this.ui.valLootScrap.textContent = `${save.materials.scrap || 0}`;
    if (this.ui.valLootMetal) this.ui.valLootMetal.textContent = `${save.materials.metal || 0}`;
    if (this.ui.valLootParts) this.ui.valLootParts.textContent = `${save.materials.parts || 0}`;
    if (this.ui.valLootFuel) this.ui.valLootFuel.textContent = `${save.materials.fuel || 0}`;

    if (this.cabinInterior.isNearWorkbenchPrompt(ply.position)) {
      this._setContextPrompt(`${icon('lab', 16)}<span>Dr. Selin Demir — [F] Üs Geliştirme &amp; Sefer Planı</span>`);
    } else if (this.cabinInterior.isNearExitDoorPrompt(ply.position)) {
      this._setContextPrompt(`${icon('doorExit', 16)}<span>Kulübe Çıkış Kapısı — [F] veya Yürüyerek Üs Avlusuna Çık</span>`);
    } else {
      this._setContextPrompt('');
    }
  }

  _renderCabinWorkshopUI() {
    const save = this.saveManager.state;
    const baseStage = getBaseStage(save.baseLevel);
    const nextStage = getNextBaseStage(save.baseLevel);

    this.ui.cabinTabs?.querySelectorAll('.g-tab').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.tab === this.cabinTab);
    });
    this.ui.cabinTabBase?.classList.toggle('hidden', this.cabinTab !== 'base');
    this.ui.cabinTabLevels?.classList.toggle('hidden', this.cabinTab !== 'levels');

    if (this.ui.cabinBaseLevelTag) {
      this.ui.cabinBaseLevelTag.textContent = `ÜS LV.${baseStage.level}/${BASE_STAGES.length}`;
    }
    if (this.ui.cabinBaseName) {
      this.ui.cabinBaseName.textContent = baseStage.name;
    }
    if (this.ui.cabinStashBar) {
      this.ui.cabinStashBar.innerHTML = MATERIAL_DEFS.map(
        (m) =>
          `<span class="stash-pill" title="${m.desc}">${icon(m.icon, 12)}<span>${m.name}: <strong>${save.materials[m.id] || 0}</strong></span></span>`
      ).join('');
    }

    const scientistLines = {
      1: '“Şu an derme çatma bir barakadayız. Bölümlerden hurda, metal ve parça toplarsan hem laboratuvarı hem dışarıdaki araç garajını güçlendirebilirim.”',
      2: '“Güneş enerjisi ve yeni kaynak tezgahı devrede! Artık daha sağlam araç şasileri açabilir ve yeni vadi sektörlerini inceleyebiliriz.”',
      3: '“Sensörler ve laboratuvar analiz raflarımız aktif. Kıyı otoyolu üzerinden daha zengin tahliye malzemeleri çekebiliriz.”',
      4: '“Tam teşekküllü araştırma ve komuta üssüne ulaştık! Dışarıdaki garajdan istediğin zırhlı aracı seçip tahliye hattını başlat.”',
    };
    const lr = save.lastRun;
    if (this.ui.cabinScientistQuote) {
      if (lr && (lr.outcome === 'completed' || lr.outcome === 'extracted')) {
        const tag = lr.outcome === 'completed' ? 'tamamlandı' : 'güvenli tahliye edildi';
        const lvlLabel = lr.levelName || getLevelConfig(lr.levelId).name;
        const rescueTxt =
          lr.rescuedCount > 0
            ? `${lr.rescuedCount} kişi kurtardık${lr.rescuedNames.length ? ` (${lr.rescuedNames.join(', ')})` : ''}`
            : 'ekip kayıpsız döndü';
        this.ui.cabinScientistQuote.textContent = `“${lvlLabel} ${tag}! ${rescueTxt} ve malzemeleri depoya aktardık. Kayıtlar masanda hazır.”`;
      } else if (lr && lr.outcome === 'failed') {
        const lvlLabel = lr.levelName || getLevelConfig(lr.levelId).name;
        this.ui.cabinScientistQuote.textContent = `“${lvlLabel} seferinde sürü yolu kesti; çantadaki malzemeler kayboldu ama üs depomuz ve önceki kayıtlar güvende.”`;
      } else {
        this.ui.cabinScientistQuote.textContent = scientistLines[baseStage.level] || scientistLines[1];
      }
    }

    // TAB 1: BASE PROGRESSION + EXPEDITION / RESCUE REPORT
    if (this.ui.cabinTabBase) {
      const nextCanAfford = nextStage ? canAfford(save.materials, nextStage.upgradeCost) : false;
      const activeFeatures = (baseStage.unlockedFeaturesText || []).map((t) => `<li>${t}</li>`).join('');
      const st = save.stats || {};
      const lrLootChips = lr
        ? MATERIAL_DEFS.map((m) => {
          const v = lr.bankedMaterials?.[m.id] || 0;
          return v > 0 ? `<span class="cost-chip ok">${icon(m.icon, 11)}<span>+${v} ${m.name}</span></span>` : '';
        })
          .filter(Boolean)
          .join('')
        : '';
      const rosterHtml =
        save.rescuedRoster && save.rescuedRoster.length > 0
          ? `<div class="crew-roster-row"><span class="crew-roster-lbl">Kurtarılanlar:</span> ${save.rescuedRoster
            .map((n) => `<span class="crew-badge">${icon('seat', 11)}<span>${n}</span></span>`)
            .join('')}</div>`
          : '';
      const lastRunHtml = lr
        ? `
          <div class="last-run-box ${lr.outcome === 'failed' ? 'is-fail' : 'is-win'}">
            <div class="lr-head">
              <span>SON SEFER: ${lr.levelName || getLevelConfig(lr.levelId).name}</span>
              <span class="lr-tag">${lr.outcome === 'completed' ? 'TAMAMLANDI' : lr.outcome === 'extracted' ? 'TAHLİYE' : 'KESİLDİ'}</span>
            </div>
            <div class="lr-meta">
              Kurtarılan: <strong>${lr.rescuedCount} Kişi</strong>${lr.rescuedNames.length ? ` (${lr.rescuedNames.join(', ')})` : ''} · İtibar: <strong>${lr.reputation}</strong>
            </div>
            ${lrLootChips ? `<div class="cost-row">${lrLootChips}</div>` : '<div class="lr-meta">Malzeme aktarımı yok</div>'}
          </div>`
        : '<div class="lr-empty">Henüz tamamlanan veya tahliye edilen bir sefer yok. Aracınla Kuzey Kapısından çıkarak ilk raporu getir!</div>';

      const reportHtml = `
        <div class="base-stage-card is-report">
          <div class="bsc-head">
            <span class="bsc-title">SEFER &amp; KURTARMA KAYDI</span>
            <span class="bsc-badge">${save.completedLevels.length}/${LEVELS.length} BÖLÜM</span>
          </div>
          <div class="report-metrics-grid">
            <div class="rm-tile"><span class="rm-val">${st.totalRescued || 0}</span><span class="rm-lbl">Kurtarılan Kişi</span></div>
            <div class="rm-tile"><span class="rm-val">${(st.totalCompletions || 0) + (st.totalExtractions || 0)}</span><span class="rm-lbl">Başarılı Dönüş</span></div>
            <div class="rm-tile"><span class="rm-val">${st.bestReputation || 50}</span><span class="rm-lbl">En İyi İtibar</span></div>
          </div>
          ${lastRunHtml}
          ${rosterHtml}
        </div>`;

      const nextHtml = nextStage
        ? `
        <div class="base-stage-card is-next">
          <div class="bsc-head">
            <span class="bsc-title">SONRAKİ AŞAMA: ${nextStage.name}</span>
            <span class="bsc-badge">LV.${nextStage.level}</span>
          </div>
          <div class="bsc-desc">${nextStage.description}</div>
          <ul class="bsc-list">${nextStage.unlockedFeaturesText.map((t) => `<li>${t}</li>`).join('')}</ul>
          <div class="cost-row">${this._formatCostChips(nextStage.upgradeCost, save.materials)}</div>
          <button id="btn-upgrade-base" class="cta-btn cta-primary" ${nextCanAfford ? '' : 'disabled'}>
            <span>${nextCanAfford ? `ÜSSÜ GELİŞTİR (LV.${nextStage.level})` : 'YETERSİZ MALZEME'}</span>
          </button>
        </div>`
        : `
        <div class="base-stage-card is-max">
          <div class="bsc-head">
            <span class="bsc-title">ÜS MAKSİMUM SEVİYEDE!</span>
            <span class="bsc-badge">LV.${baseStage.level}</span>
          </div>
          <div class="bsc-desc">Kulübe laboratuvarı, araç hangarı, güneş enerjisi ve tahkimatlar tamamlandı.</div>
        </div>`;

      const roadmapHtml = BASE_STAGES.map((st) => {
        const done = save.baseLevel > st.level;
        const curr = save.baseLevel === st.level;
        return `
          <div class="roadmap-row ${done ? 'done' : curr ? 'current' : ''}">
            <span>LV.${st.level} · ${st.name}</span>
            <span>${done ? 'TAMAM ✓' : curr ? 'AKTİF' : 'KİLİTLİ'}</span>
          </div>`;
      }).join('');

      this.ui.cabinTabBase.innerHTML = `
        ${reportHtml}
        <div class="base-stage-card">
          <div class="bsc-head">
            <span class="bsc-title">${baseStage.name}</span>
            <span class="bsc-badge">AKTİF · LV.${baseStage.level}</span>
          </div>
          <div class="bsc-desc">${baseStage.description}</div>
          <ul class="bsc-list">${activeFeatures}</ul>
        </div>
        ${nextHtml}
        <div class="garage-sec-title">ÜS GELİŞİM AŞAMALARI</div>
        ${roadmapHtml}
        <button id="btn-reset-save" class="reset-save-btn">
          ${this._confirmResetSave ? 'EMİN MİSİN? TÜM İLERLEMEYİ SIFIRLAMAK İÇİN TEKRAR TIKLA' : 'KAYDI SIFIRLA (YENİDEN BAŞLA)'}
        </button>
      `;

      document.getElementById('btn-upgrade-base')?.addEventListener('click', () => {
        const res = this.saveManager.upgradeBase();
        if (!res.ok) {
          this.showToast('Üs geliştirmek için yeterli malzeme yok.', 'horde');
          return;
        }
        this.sound.unlock();
        this.sound.playGarageInstall();
        this.sound.playVictory();
        this.cabinInterior.rebuildStage(res.stage.level);
        this.garageBase.rebuildBaseStage(res.stage.level);
        this.cabinInterior.spawnUpgradeCelebration();
        this.showToast(`Üs ve Kulübe Seviye ${res.stage.level} oldu: ${res.stage.name}!`, 'lab');
        this._renderCabinWorkshopUI();
      });

      document.getElementById('btn-reset-save')?.addEventListener('click', () => {
        if (!this._confirmResetSave) {
          this._confirmResetSave = true;
          this._renderCabinWorkshopUI();
          return;
        }
        this._confirmResetSave = false;
        const fresh = this.saveManager.reset();
        this.selectedModelId = fresh.selectedModelId;
        this.selectedUpgrades = { ...fresh.selectedUpgrades };
        this.selectedPaintHex = fresh.selectedPaintHex;
        this.selectedLevelId = fresh.selectedLevelId;
        this.garagePreviewModelId = this.selectedModelId;
        this.cabinInterior.rebuildStage(fresh.baseLevel);
        this.garageBase.rebuildBaseStage(fresh.baseLevel);
        this.garageBase.setPreviewVehicle({
          modelId: this.selectedModelId,
          upgrades: this.selectedUpgrades,
          paintHex: this.selectedPaintHex,
          locked: false,
        });
        this.returnToMainMenu();
        this.showToast('Kayıt sıfırlandı — Bölüm 1 ile yeniden başlayabilirsin.', 'restart');
      });
    }

    // TAB 2: EXPEDITION LEVELS
    if (this.ui.cabinTabLevels) {
      this.ui.cabinTabLevels.innerHTML = LEVELS.map((lvl) => {
        const st = getLevelStatus(lvl.id, save);
        const active = save.selectedLevelId === lvl.id;
        const rewardChips = MATERIAL_DEFS.map((m) => {
          const v = lvl.completionReward?.[m.id] || 0;
          return v > 0 ? `<span class="cost-chip ok">${icon(m.icon, 11)}<span>+${v} ${m.name}</span></span>` : '';
        })
          .filter(Boolean)
          .join('');
        return `
        <button class="level-card ${active ? 'active' : ''} ${st.unlocked ? '' : 'locked'}" data-level="${lvl.id}" ${st.unlocked ? '' : 'disabled'}>
          <div class="g-card-row">
            <span class="g-card-name">${st.unlocked ? (st.completed ? icon('check', 13) : icon('play', 12)) : icon('lock', 12)} ${lvl.name}</span>
            <span class="g-card-badge ${st.unlocked ? '' : 'is-locked'}">${active ? 'SEÇİLİ' : st.completed ? 'TAMAMLANDI' : st.unlocked ? 'AÇIK' : 'KİLİTLİ'}</span>
          </div>
          <div class="g-card-desc">${lvl.description}</div>
          <div class="req-row">
            <span class="req-pill ok">Sürü x${lvl.hordeSpeedMult.toFixed(2)}</span>
            <span class="req-pill ok">Ganimet x${lvl.lootRichness.toFixed(2)}</span>
            ${!st.minBaseMet ? `<span class="req-pill missing">Üs Lv.${lvl.minBaseLevel} Gerekli</span>` : ''}
            ${st.missingLevels.map((reqId) => `<span class="req-pill missing">${getLevelConfig(reqId).name.split(':')[0]} Tamamla</span>`).join('')}
          </div>
          <div class="cost-row">${rewardChips}</div>
        </button>`;
      }).join('');

      this.ui.cabinTabLevels.querySelectorAll('.level-card[data-level]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const res = this.saveManager.selectLevel(btn.dataset.level);
          if (!res.ok) return;
          this.selectedLevelId = this.saveManager.state.selectedLevelId;
          this.sound.unlock();
          this.sound.playPickup();
          this._renderCabinWorkshopUI();
        });
      });
    }

    const activeLvl = getLevelConfig(save.selectedLevelId);
    const activeVehSpec = VEHICLE_MODELS.find((m) => m.id === save.selectedModelId) || VEHICLE_MODELS[0];
    if (this.ui.cabinDeploySummary) {
      this.ui.cabinDeploySummary.textContent = `Sefer Planı: ${activeLvl.name} · Garajdaki Araç: ${activeVehSpec.name}`;
    }
  }

  openGarage(fromState) {
    // Hard architectural guard: Vehicle Garage can NEVER be entered mid-level (only from title, ended, or walkable Base Map)
    if (fromState !== 'title' && fromState !== 'ended' && fromState !== 'base') {
      return;
    }
    this.sound.unlock();
    this._clearInput();
    if (this.ui.boostVignette) this.ui.boostVignette.classList.remove('active');
    this.garageReturnState = fromState;
    this.garageCockpitPreview = false;
    this.garageWideView = false;
    this.ui.btnGarageCockpit.classList.remove('active');
    this.ui.btnGarageWide?.classList.remove('active');
    this.ui.btnGarageTurntable.classList.toggle('active', this.garageTurntable);

    const save = this.saveManager.state;
    this.selectedModelId = save.selectedModelId;
    this.selectedUpgrades = { ...save.selectedUpgrades };
    this.selectedPaintHex = save.selectedPaintHex;
    this.selectedLevelId = save.selectedLevelId;
    this.garagePreviewModelId = this.selectedModelId;

    this.garageBase.rebuildBaseStage(save.baseLevel);
    this.garageBase.resetVehicleToBay();
    this.garageBase.setPreviewVehicle({
      modelId: this.garagePreviewModelId,
      upgrades: this.selectedUpgrades,
      paintHex: this.selectedPaintHex,
      locked: false,
    });
    this.garageBase.vehicle.clearPassengers();
    this.garageBase.vehicle.setDriverVisible(true);
    this._fpLastMouse = null;

    this.state = 'garage';
    this.fpLook?.sync();
    this.sound.updateEngine(0, false, false);
    this.sound.setBgmActive(false);
    this.ui.startOverlay.classList.add('hidden');
    this.ui.pauseOverlay.classList.add('hidden');
    this.ui.endOverlay.classList.add('hidden');
    this.ui.hud.classList.add('hidden');
    this.ui.hud.classList.remove('is-base-mode');
    this.ui.hud.classList.remove('is-cabin-mode');
    this.ui.cabinOverlay?.classList.add('hidden');
    this.ui.garageOverlay.classList.remove('hidden');

    this._renderGarageUI();
  }

  closeGarage() {
    this.occluder?.restoreAll();
    this.garageCockpitPreview = false;
    this.garageWideView = false;
    this.ui.garageOverlay.classList.add('hidden');
    this.cameraRig.initialized = false;
    this.cameraRig.resetHeadLook();
    this._syncBaseVehicleToSave();
    this.garageBase.resetVehicleToBay();
    this.garageBase.player.resetState();
    this.garageBase.player.spawnAt(
      new THREE.Vector3(BASE_GARAGE_BENCH_POS.x - 0.3, 0, BASE_GARAGE_BENCH_POS.z + 1.8),
      -Math.PI / 2
    );
    this.garageBase.vehicle.setDriverVisible(false);
    this.garageBase.vehicle.setHandsVisible(false);
    this.garageBase.player.group.visible = true;
    if (this.garageBase.player.headGroup) this.garageBase.player.headGroup.visible = this.cameraRig.mode !== 'fp';
    this.baseInVehicle = false;
    this._cabinCooldown = 1.2;
    this._gateCooldown = 1.0;
    this._lastInVehicleUI = null;

    this.state = 'base';
    this.ui.hud.classList.remove('is-cabin-mode');
    this.ui.hud.classList.add('is-base-mode');
    this.ui.hud.classList.remove('hidden');
    this._mountBaseCallouts();
    this._renderBaseSeatPips();
    this._updateBaseHUD();
    this.fpLook?.sync();
    this.showToast('Araç garajından avluya çıktın. [E] ile aracına binip Kuzey Kapısından sefere çıkabilirsin.', 'garage');
  }

  applyAndContinueFromGarage() {
    const previewStatus = getVehicleUnlockStatus(this.garagePreviewModelId, this.saveManager.state);
    if (!previewStatus.unlocked) {
      this.showToast('Önce kilidi açık bir araç seç veya bu aracın kilidini aç!', 'horde');
      return;
    }
    this.garageCockpitPreview = false;
    this.garageWideView = false;
    this._baseCalloutEls = null;
    this.ui.hud.classList.remove('is-base-mode');
    this.ui.garageOverlay.classList.add('hidden');
    this.deployToLevel({ playIntroIfFirst: true });
  }

  _formatCostChips(cost, stash) {
    return MATERIAL_DEFS.map((m) => {
      const need = Number(cost?.[m.id]) || 0;
      if (need <= 0) return '';
      const have = Number(stash?.[m.id]) || 0;
      const ok = have >= need;
      return `<span class="cost-chip ${ok ? 'ok' : 'missing'}" title="${m.name}">${icon(m.icon, 11)}<span>${m.name} ${have}/${need}</span></span>`;
    })
      .filter(Boolean)
      .join('');
  }

  _renderGarageUI() {
    const save = this.saveManager.state;
    const baseStage = getBaseStage(save.baseLevel);
    const previewStatus = getVehicleUnlockStatus(this.garagePreviewModelId, save);

    // Top-left Hangar Status & Warehouse Stash
    if (this.ui.garageBaseLevelTag) {
      this.ui.garageBaseLevelTag.textContent = `HANGAR LV.${baseStage.level}`;
    }
    if (this.ui.garageBaseName) {
      this.ui.garageBaseName.textContent = 'Araç Garajı & Modifiye';
    }
    if (this.ui.garageStashBar) {
      this.ui.garageStashBar.innerHTML = MATERIAL_DEFS.map(
        (m) =>
          `<span class="stash-pill" title="${m.desc}">${icon(m.icon, 12)}<span>${m.name}: <strong>${save.materials[m.id] || 0}</strong></span></span>`
      ).join('');
    }

    const baseVeh = this.garageBase.vehicle;
    const bonuses = baseStage.functionalBonuses || {};
    baseVeh.baseSpeedMult = bonuses.speedMult || 1.0;
    const spec = baseVeh.spec;
    const stats = baseVeh.getEffectiveStats();
    const effectiveHull = stats.maxHull + (bonuses.hullBonus || 0);
    const effectiveBat = stats.maxBattery + (bonuses.batteryBonus || 0);

    this.ui.garageVehicleName.textContent = spec.name;
    this.ui.garageVehicleLockPill?.classList.toggle('hidden', previewStatus.unlocked);
    this.ui.garageVehicleKicker.textContent = previewStatus.unlocked
      ? `${spec.kicker} · Sürükle: Döndür`
      : `KİLİTLİ · ${previewStatus.rule.unlockHint}`;

    this.ui.garageStatsBox.classList.remove('hidden');
    const pct = (val, max) => Math.min(100, Math.round((val / max) * 100));
    this.ui.garageStatsBox.innerHTML = `
      <div class="g-stat-item">
        <div class="g-stat-top"><span>HIZ</span><span>${Math.round(stats.maxSpeed * 3.1)} KM/S</span></div>
        <div class="g-stat-track"><div class="g-stat-fill" style="width:${pct(stats.maxSpeed, 35)}%;background:var(--ochre)"></div></div>
      </div>
      <div class="g-stat-item">
        <div class="g-stat-top"><span>DAYANIKLILIK</span><span>${effectiveHull}${bonuses.hullBonus ? ` (+${bonuses.hullBonus})` : ''}</span></div>
        <div class="g-stat-track"><div class="g-stat-fill" style="width:${pct(effectiveHull, 240)}%;background:var(--pine)"></div></div>
      </div>
      <div class="g-stat-item">
        <div class="g-stat-top"><span>KAPASİTE</span><span>${stats.maxSeats} KİŞİ</span></div>
        <div class="g-stat-track"><div class="g-stat-fill" style="width:${pct(stats.maxSeats, 7)}%;background:var(--teal)"></div></div>
      </div>
      <div class="g-stat-item">
        <div class="g-stat-top"><span>BATARYA &amp; ARAZİ</span><span>${effectiveBat} / x${stats.mudMult.toFixed(2)}</span></div>
        <div class="g-stat-track"><div class="g-stat-fill" style="width:${pct(stats.mudMult * 100, 175)}%;background:#0ea5e9"></div></div>
      </div>
    `;

    // VEHICLES & MODS ONLY (Base & Levels live inside Cabin Scientist Workshop!)
    this.ui.garageModels.innerHTML = VEHICLE_MODELS.map((m) => {
      const st = getVehicleUnlockStatus(m.id, save);
      const isSelected = m.id === this.selectedModelId;
      const isPreviewing = m.id === this.garagePreviewModelId;
      if (st.unlocked) {
        return `
        <button class="g-card-btn ${isSelected ? 'active' : ''}" data-model="${m.id}">
          <div class="g-card-row">
            <span class="g-card-name">${icon('check', 13)} ${m.name}</span>
            <span class="g-card-badge">${isSelected ? 'SEÇİLİ' : `${m.maxSeats} KİŞİ · ${Math.round(m.maxSpeed * 3.1)} KM/S`}</span>
          </div>
          <div class="g-card-desc">${m.desc} (Dayanıklılık: ${m.maxHull})</div>
        </button>`;
      }

      const reqPills = [];
      if (st.rule.minBaseLevel > 1) {
        reqPills.push(`<span class="req-pill ${st.minBaseMet ? 'ok' : 'missing'}">Üs Lv.${st.rule.minBaseLevel} ${st.minBaseMet ? '✓' : '✗'}</span>`);
      }
      (st.rule.requiredCompletedLevels || []).forEach((lvlId) => {
        const lvl = getLevelConfig(lvlId);
        const ok = !st.missingLevels.includes(lvlId);
        reqPills.push(`<span class="req-pill ${ok ? 'ok' : 'missing'}">${lvl.name.split(':')[0]} ${ok ? '✓' : '✗'}</span>`);
      });

      return `
      <div class="g-card-btn locked ${isPreviewing ? 'previewing' : ''}" data-model="${m.id}">
        <div class="g-card-row">
          <span class="g-card-name">${icon('lock', 13)} ${m.name}</span>
          <span class="g-card-badge is-locked">KİLİTLİ · ${m.maxSeats} KİŞİ</span>
        </div>
        <div class="g-card-desc">${m.desc}</div>
        <div class="req-row">${reqPills.join('')}</div>
        <div class="cost-row">${this._formatCostChips(st.rule.cost, save.materials)}</div>
        <button class="g-unlock-btn" data-unlock-model="${m.id}" ${st.canUnlock ? '' : 'disabled'}>
          ${st.canUnlock ? 'MALZEME HARCA &amp; KİLİDİ AÇ' : !st.minBaseMet ? `Üs Lv.${st.rule.minBaseLevel} Gerekli` : st.missingLevels.length > 0 ? 'Önce Gerekli Bölümü Tamamla' : 'Yetersiz Malzeme'}
        </button>
      </div>`;
    }).join('');

    const formatCostText = (cost) => {
      if (!cost) return '';
      const out = [];
      if (cost.parts) out.push(`${cost.parts} Hurda`);
      if (cost.scrap) out.push(`${cost.scrap} Tamir`);
      if (cost.battery) out.push(`${cost.battery} Enerji`);
      if (cost.medkit) out.push(`${cost.medkit} Medkit`);
      return out.join(' + ');
    };

    this.ui.garageUpgrades.innerHTML = VEHICLE_UPGRADES.map((u) => {
      const st = getUpgradeStatus(u.id, save);
      const on = st.unlocked && !!save.selectedUpgrades[u.id];
      if (st.unlocked) {
        return `
        <button class="g-up-btn ${on ? 'active' : ''}" data-up="${u.id}">
          <span class="g-up-ico">${icon(u.icon, 15)}</span>
          <span class="g-up-body">
            <div class="g-card-name">${u.name}</div>
            <div class="g-card-desc">${u.desc}</div>
          </span>
          <span class="g-up-tag">${on ? 'TAKILI' : 'TAK'}</span>
        </button>`;
      }
      return `
      <div class="g-up-btn locked">
        <span class="g-up-ico">${icon('lock', 15)}</span>
        <span class="g-up-body">
          <div class="g-card-name">${u.name} <small>(Üs Lv.${st.rule.minBaseLevel})</small></div>
          <div class="g-card-desc">${u.desc}</div>
          <div class="cost-row">${this._formatCostChips(st.rule.cost, save.materials)}</div>
        </span>
        <div class="g-up-right">
          <button class="g-unlock-btn" data-craft-up="${u.id}" ${st.canCraft ? '' : 'disabled'}>
            ${st.canCraft ? 'ÜRET' : !st.minBaseMet ? `LV.${st.rule.minBaseLevel}` : 'EKSİK'}
          </button>
        </div>
      </div>`;
    }).join('');

    this.ui.garageSwatches.innerHTML = GARAGE_SWATCHES.map(
      (sw) =>
        `<button class="g-swatch ${sw.hex === this.selectedPaintHex ? 'active' : ''}" data-hex="${sw.hex}" style="background:${sw.css}" title="${sw.name}"></button>`
    ).join('');

    this.ui.garageModels.querySelectorAll('[data-model]').forEach((card) => {
      card.addEventListener('click', (e) => {
        if (e.target.closest('[data-unlock-model]')) return;
        const modelId = card.dataset.model;
        const st = getVehicleUnlockStatus(modelId, save);
        this.sound.unlock();
        this.garagePreviewModelId = modelId;
        if (st.unlocked) {
          this.saveManager.selectVehicle(modelId);
          this.selectedModelId = this.saveManager.state.selectedModelId;
          this.selectedPaintHex = this.saveManager.state.selectedPaintHex;
          this.sound.playGarageInstall();
        }
        this.garageBase.setPreviewVehicle({
          modelId,
          upgrades: this.saveManager.state.selectedUpgrades,
          paintHex: st.unlocked ? this.selectedPaintHex : undefined,
          locked: !st.unlocked,
        });
        this.garageBase.vehicle.setDriverVisible(!this.garageCockpitPreview);
        this._renderGarageUI();
      });
    });

    this.ui.garageModels.querySelectorAll('[data-unlock-model]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const modelId = btn.dataset.unlockModel;
        const res = this.saveManager.unlockVehicle(modelId);
        if (!res.ok) return;
        this.sound.unlock();
        this.sound.playGarageInstall();
        this.sound.playRescue();
        this.selectedModelId = this.saveManager.state.selectedModelId;
        this.selectedPaintHex = this.saveManager.state.selectedPaintHex;
        this.garagePreviewModelId = this.selectedModelId;
        this.garageBase.setPreviewVehicle({
          modelId: this.selectedModelId,
          upgrades: this.saveManager.state.selectedUpgrades,
          paintHex: this.selectedPaintHex,
          locked: false,
        });
        this.garageBase.spawnUpgradeCelebration();
        this.showToast(`${this.garageBase.vehicle.spec.name} kilidi açıldı ve seçildi!`, 'garage');
        this._renderGarageUI();
      });
    });

    this.ui.garageUpgrades.querySelectorAll('.g-up-btn[data-up]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const key = btn.dataset.up;
        const res = this.saveManager.toggleUpgrade(key);
        if (!res.ok) return;
        this.sound.unlock();
        this.sound.playGarageInstall();
        this.selectedUpgrades = { ...this.saveManager.state.selectedUpgrades };
        this.garageBase.setPreviewVehicle({
          modelId: this.garagePreviewModelId,
          upgrades: this.selectedUpgrades,
          paintHex: this.selectedPaintHex,
          locked: !getVehicleUnlockStatus(this.garagePreviewModelId, this.saveManager.state).unlocked,
        });
        this.garageBase.vehicle.setDriverVisible(!this.garageCockpitPreview);
        this._renderGarageUI();
      });
    });

    this.ui.garageUpgrades.querySelectorAll('[data-craft-up]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const key = btn.dataset.craftUp;
        const res = this.saveManager.craftUpgrade(key);
        if (!res.ok) return;
        this.sound.unlock();
        this.sound.playGarageInstall();
        this.ownedUpgrades.add(key);
        this.selectedUpgrades = { ...this.saveManager.state.selectedUpgrades };
        this.garageBase.setPreviewVehicle({
          modelId: this.garagePreviewModelId,
          upgrades: this.selectedUpgrades,
          paintHex: this.selectedPaintHex,
          locked: !getVehicleUnlockStatus(this.garagePreviewModelId, this.saveManager.state).unlocked,
        });
        this.garageBase.spawnUpgradeCelebration();
        this.showToast(`${VEHICLE_PART_META[key] || key} üretildi ve takıldı!`, 'garage');
        this._renderGarageUI();
      });
    });

    this.ui.garageSwatches.querySelectorAll('.g-swatch').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.selectedPaintHex = parseInt(btn.dataset.hex, 10);
        this.saveManager.setPaintColor(this.selectedPaintHex);
        this.garageBase.vehicle.setPaintColor(this.selectedPaintHex);
        this._renderGarageUI();
      });
    });

    // Sticky Deploy Footer (Vehicle Garage deploys selected vehicle)
    const activeLvl = getLevelConfig(save.selectedLevelId);
    const activeVehSpec = VEHICLE_MODELS.find((m) => m.id === save.selectedModelId) || VEHICLE_MODELS[0];
    if (this.ui.garageDeploySummary) {
      this.ui.garageDeploySummary.textContent = `Sefer: ${activeLvl.name} · Araç: ${activeVehSpec.name}`;
    }
    this.ui.btnGarageApply.disabled = !previewStatus.unlocked;
    this.ui.btnGarageApply.textContent = previewStatus.unlocked
      ? 'BU ARAÇLA BÖLÜME ÇIK'
      : 'KİLİTLİ ARAÇ — ÖNCE KİLİDİ AÇ VEYA AÇIK ARAÇ SEÇ';
  }

  _setContextPrompt(html) {
    if (!html) {
      if (this._lastContextPromptHtml !== '') {
        this._lastContextPromptHtml = '';
        this.ui.contextPrompt.classList.add('hidden');
      }
      return;
    }
    if (this._lastContextPromptHtml !== html) {
      this._lastContextPromptHtml = html;
      this.ui.contextPrompt.innerHTML = html;
    }
    this.ui.contextPrompt.classList.remove('hidden');
  }

  _buildLevelScene(levelConfig) {
    this._clearDetachedParts();
    this._clearFlipHelpers();
    this.vehicle?.dispose?.();
    this.player?.dispose?.();
    this.particles?.dispose?.();
    this.tireTracks?.dispose?.();
    this.zombies?.dispose?.();
    this.survivors?.dispose?.();
    this.traders?.dispose?.();
    this.checkpoints?.dispose?.();
    this.petDogs?.dispose?.();
    this.luckyHelpers?.dispose?.();
    this.bottles?.dispose?.();
    this.fireRings?.dispose?.();
    this.weather?.dispose?.();
    this.weather = null;
    this.hordeWall?.dispose?.();
    this.hordeWall = null;
    this.finale?.dispose();
    if (this.bridge) this.bridge.dispose();
    disposeWorld(this.scene, this.world);
    while (this.scene.children.length > 0) {
      const ch = this.scene.children[this.scene.children.length - 1];
      this.scene.remove(ch);
      if (ch !== this.hemiLight && ch !== this.sunLight && ch !== this.sunLight.target) {
        disposeObject3D(ch);
      }
    }
    this.scene.add(this.hemiLight);
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    setBridgeLowered(false);

    this.level = Math.max(1, Math.floor(levelConfig?.order || 1));
    this.levelSeed = levelConfig?.seed !== undefined ? levelConfig.seed : Math.floor(Math.random() * 0x7fffffff);

    const diffCfg = this.difficultyConfig || getDifficultyConfig(this.difficultyId);
    const buildOpts = {
      ...(levelConfig || {}),
      level: this.level,
      seed: this.levelSeed,
      zombieDensityMult: (levelConfig?.zombieDensityMult ?? 1.0) * (diffCfg.zombieDensityMult ?? 1.0),
      quality: this.graphicsQuality,
    };

    this.world = buildWorld(this.scene, buildOpts);
    this.postFX?.setGrade(levelConfig?.id || 'level_1', true);
    this.weather = new WeatherSystem(this.scene, {
      quality: this.graphicsQuality,
      onLightning: ({ distance, intensity }) => {
        this.ambient.thunder(intensity, 0.25 + distance / 340);
      },
    });
    this._stormAnnounced = false;
    this._applyWeatherSchedule(0, true);
    this.hordeWall = new HordeWall(this.scene, {
      getTerrainHeight,
      getRoadCenterX,
      getTrailHalfWidth,
      quality: this.graphicsQuality,
    });
    // Bölüm başında sürüyü gösteren kısa kamera dönüşü (ilk oynanabilir karede başlar)
    this._hordeRevealPending = true;
    this._hordeRevealT = -1;
    this._borrowedModels = new Set();
    this.runStats = this._freshRunStats();
    this.activeFieldGarage = null;
    this.fieldGaragePanel?.hide();
    this.tutorial?.abort();
    this._tutorialPending =
      (levelConfig?.order ?? 1) === 1 && !this._demoMode && (this._forceTutorial || !isTutorialDone());
    this._forceTutorial = false;
    this.bridge = new RiverAndBridge(this.scene, this.world.colliders);
    this.particles = new ParticleSystem(this.scene);
    this.tireTracks = new TireTrackManager(this.scene);

    const baseStage = getBaseStage(this.saveManager.state.baseLevel);
    const bonuses = baseStage.functionalBonuses || {};

    this.ownedUpgrades = new Set(this.saveManager.state.unlockedUpgrades || []);
    this.selectedUpgrades = { ...this.saveManager.state.selectedUpgrades };

    this.vehicle = new EscapeVehicle(this.scene, null, {
      modelId: this.selectedModelId,
      upgrades: this.selectedUpgrades,
      paintHex: this.selectedPaintHex,
      baseSpeedMult: bonuses.speedMult || 1.0,
    });
    this.vehicle.maxHull += bonuses.hullBonus || 0;
    this.vehicle.hull = this.vehicle.maxHull;
    this.vehicle.maxBattery += bonuses.batteryBonus || 0;
    this.vehicle.battery = this.vehicle.maxBattery;
    this.vehicle.setPose(getRoadCenterX(WORLD.START_Z), WORLD.START_Z, getRoadYaw(WORLD.START_Z));
    this._attachVehicleCallbacks();

    this.player = new PlayerCharacter(this.scene);
    this.checkpoints = new CheckpointGateManager(this.scene, this.world.colliders);
    this.survivors = new SurvivorManager(this.scene, this.world.colliders);
    this.traders = new TraderManager(this.scene, this.world.colliders);
    this.petDogs = new PetDogManager(this.scene);
    this.luckyHelpers = new LuckyHelperManager(this.scene);
    this.npcAI = new NpcAISystem();
    this.zombies = new ZombieManager(this.scene, this.world.colliders, { autoSpawn: false });
    this.zombies.spawnValleyZombies(this.world.colliders, buildOpts);
    this.bottles = new BottleSystem(this.scene);
    this.fireRings = new FireRingSystem(this.scene);
    this._spawnOutpostFireRing();
    this._mountShoutCallouts();
    this._clearDetachedParts();
    this._clearFlipHelpers();
    this._clearHudFx();
    if (this.ui.zombieTagLayer) this.ui.zombieTagLayer.innerHTML = '';
    this._zombieTagPool = [];
    this._partStripHash = '';
    if (this.ui.partDamageStrip) {
      this.ui.partDamageStrip.innerHTML = '';
      this.ui.partDamageStrip.classList.add('hidden');
    }

    this.inVehicle = true;
    this.doorAnim = null;
    this.repairAnim = null;
    this.extinguishAnim = null;
    this.footstepTimer = 0;
    this.activeEncounter = null;
    this.activeTraderOutpost = null;
    this.activeLuckyHelper = null;
    this.activeCrewNpcId = null;
    this.activeCrewSubmenu = null;
    this.chatterHideTimer = 0;
    this._activeChatterNpcId = null;
    this.subtitleTimer = 0;
    this.proximitySubCooldown = 0;
    this.fireParticleTimer = 0;
    this.goalBlockNotifyCooldown = 0;
    this.savedCheckpoint = null;
    this._dialogueCamInit = false;
    this._exitDialogueFocus(false);
    this.hordeZ = HORDE.START_Z;
    this.runTime = 0;
    this._ejectGraceTimer = 0;
    this._carSiegeBudget = 14;
    this.zombieVoiceTimer = 1.8;
    this.waterfallMistTimer = 0;
    this._propWarnCooldown = 0;
    this.currentZoneId = ZONES[0].id;
    this.levelTimePreset = pickLevelTimeOfDay(this.level, this.levelSeed, this.levelTimePreset ? this.levelTimePreset.id : null);
    this.timeOfDay.setTime01(this.levelTimePreset.t);
    this._applyTimeLightingState(this.timeOfDay.state, 1.0);
    if (levelConfig?.skyTint) {
      this.skyColor.lerp(new THREE.Color(levelConfig.skyTint), 0.32);
      this.scene.background.copy(this.skyColor);
    }
    if (levelConfig?.fogTint) {
      this.fogColor.lerp(new THREE.Color(levelConfig.fogTint), 0.32);
      this.scene.fog.color.copy(this.fogColor);
    }
    this.currentZoneName = ZONES[0].name;
    this.reputation = 50;
    this.passengers = [];
    this.perks.clear();
    this.inventory = {
      battery: bonuses.startConsumables?.battery ?? ECONOMY.START_INVENTORY.battery ?? 1,
      scrap: bonuses.startConsumables?.scrap ?? ECONOMY.START_INVENTORY.scrap ?? 1,
      medkit: bonuses.startConsumables?.medkit ?? ECONOMY.START_INVENTORY.medkit ?? 1,
      parts: ECONOMY.START_INVENTORY.parts ?? 0,
    };
    this.runLoot = createEmptyMaterials();
    this.decisionLog = [];
    this._applyDifficultyToRun({ fresh: true });
    this.cameraRig.initialized = false;
    if (this.ui.helperModal) this.ui.helperModal.classList.add('hidden');
    if (this.ui.crewChatModal) this.ui.crewChatModal.classList.add('hidden');
    if (this.ui.traderModal) this.ui.traderModal.classList.add('hidden');
    if (this.ui.npcChatterBox) this.ui.npcChatterBox.classList.add('hidden');
    if (this.ui.npcSubtitleBar) this.ui.npcSubtitleBar.classList.add('hidden');
    if (this.ui.btnRespawnCheckpoint) this.ui.btnRespawnCheckpoint.classList.add('hidden');
  }

  // Canlı pusula (yönelime göre kayan B/K/D/G şeridi + hedef işareti) ve "Last Pulse" nabız monitörü.
  // this.tension (0..1) sürü mesafesi, yakın zombiler ve can durumundan türetilir; ses ve ekran
  // efektleri de bu değeri okur.
  _updateCompassAndPulse(focusPos, distToGoal, hordeGap, goalTargetZ) {
    const now = performance.now();
    const dt = Math.min(0.1, Math.max(0, (now - (this._pulseLastT || now)) / 1000));
    this._pulseLastT = now;

    // --- Pusula ---
    if (this.ui.lpGoalDist) {
      const txt = `${distToGoal}m`;
      if (this.ui.lpGoalDist.textContent !== txt) this.ui.lpGoalDist.textContent = txt;
    }
    if (this.ui.lpCompassZone && this._lastCompassZone !== this.currentZoneName) {
      this._lastCompassZone = this.currentZoneName;
      this.ui.lpCompassZone.textContent = 'TAHLİYE TEPESİ';
    }
    const yaw = this.inVehicle ? this.vehicle.yaw : this.player.yaw;
    const headingDeg = THREE.MathUtils.radToDeg(-yaw);
    const wrap = (a) => ((((a + 180) % 360) + 360) % 360) - 180;
    const FIELD = 100; // pusula şeridi ±100° gösterir
    if (!this._compassTicks) {
      const ticksEl = this.ui.lpCompassMark?.parentElement?.querySelector('.lp-compass__ticks');
      if (ticksEl) {
        ticksEl.classList.add('is-live');
        const spans = Array.from(ticksEl.children);
        const angles = [270, 315, 0, 45, 90, 135, 180]; // B · K · D · G
        this._compassTicks = spans.map((el, i) => ({ el, ang: angles[i] ?? 0, lastLeft: '' }));
      } else {
        this._compassTicks = [];
      }
    }
    for (const t of this._compassTicks) {
      const rel = wrap(t.ang - headingDeg);
      const visible = Math.abs(rel) <= FIELD - 6;
      const left = visible ? `${(50 + (rel / FIELD) * 50).toFixed(1)}%` : '-20%';
      if (left !== t.lastLeft) {
        t.el.style.left = left;
        t.lastLeft = left;
      }
    }
    if (this.ui.lpCompassMark) {
      const gx = getRoadCenterX(goalTargetZ);
      const goalBearing = THREE.MathUtils.radToDeg(Math.atan2(gx - focusPos.x, -(goalTargetZ - focusPos.z)));
      const rel = wrap(goalBearing - headingDeg);
      const clamped = THREE.MathUtils.clamp(rel, -FIELD + 4, FIELD - 4);
      this.ui.lpCompassMark.style.left = `${(50 + (clamped / FIELD) * 50).toFixed(1)}%`;
      this.ui.lpCompassMark.classList.toggle('is-behind', Math.abs(rel) > FIELD - 4);
    }

    // --- Gerilim & Nabız ---
    let nearDist = 99;
    const zs = this.zombies?.zombies || [];
    for (let i = 0; i < zs.length; i++) {
      const z = zs[i];
      if (z.state !== 'chase' && z.state !== 'search' && z.state !== 'howl' && z.state !== 'flame') continue;
      const d = Math.hypot(z.pos.x - focusPos.x, z.pos.z - focusPos.z);
      if (d < nearDist) nearDist = d;
    }
    const s01 = (e0, e1, x) => {
      const t = THREE.MathUtils.clamp((x - e0) / (e1 - e0), 0, 1);
      return t * t * (3 - 2 * t);
    };
    const hordeT = 1 - s01(18, 95, hordeGap);
    const nearT = 1 - s01(4, 22, nearDist);
    const hpRatio = this.inVehicle
      ? this.vehicle.hull / Math.max(1, this.vehicle.maxHull)
      : this.player.health / Math.max(1, this.player.maxHealth || PLAYER.MAX_HEALTH);
    const lowT = 1 - s01(0.15, 0.6, hpRatio);
    const effMax = this.vehicle.getEffectiveStats?.().maxSpeed || 25;
    const speedT = this.inVehicle ? THREE.MathUtils.clamp(Math.abs(this.vehicle.speed) / effMax, 0, 1) : 0;
    const target = THREE.MathUtils.clamp(
      Math.max(hordeT * 0.85, nearT * 0.8, lowT * (this.inVehicle ? 0.7 : 1.0)) + speedT * 0.15,
      0,
      1
    );
    const k = target > (this.tension || 0) ? 2.2 : 0.6; // hızlı yüksel, yavaş sakinleş
    this.tension = THREE.MathUtils.lerp(this.tension || 0, target, 1 - Math.exp(-k * dt));
    this.lowHealth = this.inVehicle ? 0 : lowT;

    const bpm = Math.round((66 + this.tension * 96) / 3) * 3;
    if (bpm !== this._lastBpm) {
      this._lastBpm = bpm;
      if (this.ui.lpBpm) this.ui.lpBpm.textContent = `${bpm}`;
      const strip = this.ui.lpBpm?.closest('.lp-ecg-strip');
      if (strip) {
        strip.style.setProperty('--beat', `${(60 / bpm).toFixed(3)}s`);
        strip.style.setProperty('--ecg', `${(120 / bpm).toFixed(3)}s`);
        strip.classList.toggle('is-danger', bpm >= 130);
        strip.classList.toggle('is-warn', bpm >= 100 && bpm < 130);
      }
    }
  }

  // Zorluk ön ayarını aktif sefere uygular. Araç ve oyuncu her bölüm/checkpoint dönüşünde yeniden
  // oluşturulduğu için bu çağrılmazsa zorluk seçimi sessizce "Normal"e döner.
  _applyDifficultyToRun({ fresh = false } = {}) {
    const diff = this.difficultyConfig || getDifficultyConfig(this.difficultyId);
    if (this.vehicle) {
      this.vehicle.difficultyDamageMult = diff.vehicleDamageMult ?? 1.0;
      this.vehicle.difficultyBatteryDrainMult = diff.batteryDrainMult ?? 1.0;
      this.vehicle.maxHull = Math.round(this.vehicle.maxHull * (diff.hullMult ?? 1.0));
      this.vehicle.hull = this.vehicle.maxHull;
      this.vehicle.maxBattery = Math.round(this.vehicle.maxBattery * (diff.batteryMult ?? 1.0));
      this.vehicle.battery = this.vehicle.maxBattery;
    }
    if (this.player) {
      this.player.difficultyDamageMult = diff.zombieDamageMult ?? 1.0;
      this.player.staminaRegenMult = diff.staminaRegenMult ?? 1.0;
      this.player.maxHealth = PLAYER.MAX_HEALTH + (diff.maxHealthBonus || 0);
      this.player.health = this.player.maxHealth;
      if (fresh) {
        this.player.bottleAmmo = Math.max(1, BOTTLE.MAX_AMMO + (diff.bottleAmmoBonus || 0));
      }
    }
    if (fresh && diff.bonusConsumables) {
      for (const [k, v] of Object.entries(diff.bonusConsumables)) {
        if (v) this.inventory[k] = (this.inventory[k] || 0) + v;
      }
    }
  }

  _getDifficultyMult(key) {
    const diff = this.difficultyConfig || getDifficultyConfig(this.difficultyId);
    return diff[key] ?? 1.0;
  }

  _attachVehicleCallbacks() {
    this.vehicle.onTreeBreak = (tree, broke) => {
      this.sound.playTreeCrash();
      this.sound.playCarCrash(0.82);
      this.particles.spawnWoodSplinters(new THREE.Vector3(tree.x, tree.initialY + 1.0, tree.z), 14);
      this.cameraRig.shake(0.36, 0.2);
      this.spawnComicPopup(new THREE.Vector3(tree.x, tree.initialY + 2.0, tree.z), 'ÇATIR!', '#e8c47a');
      this._triggerCrewEventSubtitle('crash');
      if (broke) this._handleVehicleBreakdown();
    };
  }

  restartGame() {
    if (this._demoMode) this._demoPending = true;
    this.deployToLevel({ playIntroIfFirst: false });
  }

  startNextLevel() {
    this.sound.unlock();
    this._clearInput();
    const curIdx = LEVELS.findIndex((l) => l.id === this.activeLevelConfig?.id);
    const nextLvl = curIdx >= 0 && curIdx + 1 < LEVELS.length ? LEVELS[curIdx + 1] : null;
    if (!nextLvl) {
      this.enterBaseMap('ended');
      return;
    }
    const status = getLevelStatus(nextLvl.id, this.saveManager.state);
    if (!status.unlocked) {
      this.enterBaseMap('ended');
      this.showToast(`${nextLvl.name} için Ana Üssü Seviye ${nextLvl.minBaseLevel}'e yükselt!`, 'outpost');
      return;
    }
    this.saveManager.selectLevel(nextLvl.id);
    this.selectedLevelId = nextLvl.id;
    this.deployToLevel({ playIntroIfFirst: false });
  }

  _saveCheckpointSnapshot(gateCfg) {
    this.savedCheckpoint = {
      level: gateCfg.level,
      z: gateCfg.z - 8,
      reputation: this.reputation,
      inventory: { ...this.inventory },
      runLoot: { ...this.runLoot },
      passengers: this.passengers.map((p) => ({
        ...p,
        phenotype: p.phenotype ? { ...p.phenotype, build: p.phenotype.build ? { ...p.phenotype.build } : undefined } : null,
      })),
      ownedUpgrades: Array.from(this.ownedUpgrades),
      selectedUpgrades: { ...this.selectedUpgrades },
      petDog: this.petDogs ? this.petDogs.getSnapshot() : null,
    };
  }

  respawnFromCheckpoint() {
    if (!this.savedCheckpoint) {
      this.restartGame();
      return;
    }
    this.sound.unlock();
    this._clearInput();

    const cp = this.savedCheckpoint;
    const spawnZ = cp.z;
    const spawnX = getRoadCenterX(spawnZ);
    const spawnYaw = getRoadYaw(spawnZ);

    this.ownedUpgrades = new Set(cp.ownedUpgrades);
    this.selectedUpgrades = { ...cp.selectedUpgrades };

    const baseStage = getBaseStage(this.saveManager.state.baseLevel);
    const bonuses = baseStage.functionalBonuses || {};

    this.vehicle?.dispose?.();
    this.scene.remove(this.vehicle.group);
    this.vehicle = new EscapeVehicle(this.scene, null, {
      modelId: this.selectedModelId,
      upgrades: this.selectedUpgrades,
      paintHex: this.selectedPaintHex,
      baseSpeedMult: bonuses.speedMult || 1.0,
    });
    this.vehicle.maxHull += bonuses.hullBonus || 0;
    this.vehicle.hull = this.vehicle.maxHull;
    this.vehicle.maxBattery += bonuses.batteryBonus || 0;
    this.vehicle.battery = this.vehicle.maxBattery;
    this._attachVehicleCallbacks();
    this.vehicle.setPose(spawnX, spawnZ, spawnYaw);
    this.vehicle.clearFire();

    this.player.resetState();
    this.player.setExtinguishAnim(false);
    this.player.setRepairAnim(false);
    this.player.hideInVehicle();
    this._applyDifficultyToRun({ fresh: false });
    this._clearDetachedParts();
    this._clearFlipHelpers();
    this._exitDialogueFocus(false);

    this.reputation = cp.reputation;
    this.inventory = { ...cp.inventory };
    if (cp.runLoot) this.runLoot = { ...cp.runLoot };
    this.passengers = cp.passengers.map((p) => ({ ...p }));
    this.npcAI.reset();
    this.passengers.forEach((p) => {
      this.npcAI.registerCrewNpc(
        {
          npcId: p.npcId,
          name: p.fullName || p.name,
          shortName: p.name,
          roleIcon: p.roleIcon,
          claimedRole: p.claimedRole || 'Kurtulan',
          actualPerk: p.actualPerk,
          claimedPerk: p.claimedPerk,
          isBluffer: p.isBluffer,
          isInfected: p.isInfected,
          temperament: p.temperament,
          temperamentLabel: p.temperamentLabel,
          voiceGender: p.voiceGender,
        },
        { hasConflict: p.hasConflict }
      );
    });
    this._restoreRealPassengersToVehicle();
    this._recomputePerks();

    if (cp.petDog && this.petDogs) {
      this.petDogs.restoreSnapshot(cp.petDog, this.vehicle.position);
    }

    // Çevredeki zombileri güvenli mesafeye temizle ve sürüyü geriye al
    this.zombies.zombies.forEach((z) => {
      if (Math.hypot(z.pos.x - spawnX, z.pos.z - spawnZ) < 22) {
        z.state = 'dead';
        z.mesh.visible = false;
      }
    });
    this.hordeZ = spawnZ + 62;
    this.inVehicle = true;
    this.doorAnim = null;
    this.repairAnim = null;
    this.extinguishAnim = null;
    this.cameraRig.initialized = false;

    this.ui.endOverlay.classList.add('hidden');
    this.ui.hud.classList.remove('hidden');
    this.state = 'playing';
    this.fpLook?.sync();
    this.sound.setBgmActive(true, { ducked: false });
    this._lastInVehicleUI = null;
    this._renderSeatPips();
    this.showToast(`Kontrol Noktası ${cp.level} üzerinden devam ediliyor!`, 'checkpoint');
  }
  toggleCamera() {
    const mode = this.cameraRig.toggleMode();
    const activeInVeh = this.state === 'base' ? this.baseInVehicle : this.state === 'playing' ? this.inVehicle : false;
    const activeVeh = this.state === 'base' ? this.garageBase.vehicle : this.state === 'playing' ? this.vehicle : null;
    const activePly =
      this.state === 'cabin'
        ? this.cabinInterior.player
        : this.state === 'base'
          ? this.garageBase.player
          : this.player;
    if (activeVeh) activeVeh.setDriverVisible(activeInVeh && mode !== 'fp');
    if (activePly && !activeInVeh) {
      activePly.group.visible = true;
      if (activePly.headGroup) activePly.headGroup.visible = mode !== 'fp';
    }
    this.ui.icoCam.innerHTML = icon(mode === 'top3p' ? 'camera3p' : 'camera1p', 17);
    this.ui.camLabel.textContent = mode === 'top3p' ? '3. KİŞİ' : '1. KİŞİ';
    this.showToast(mode === 'top3p' ? '3. Kişi kamera bakışı' : '1. Kişi göz hizası bakışı', mode === 'top3p' ? 'camera3p' : 'camera1p');
    if (mode === 'fp' && !activeInVeh && this.fpLook.supported) {
      this.showToast('Fareyle bakmak için ekrana tıkla (ESC: imleci serbest bırak).', 'camera1p');
    }
    this.fpLook.sync();
  }

  toggleMute() {
    this.sound.setMuted(!this.sound.muted);
    this.ui.icoMute.innerHTML = icon(this.sound.muted ? 'soundOff' : 'soundOn', 16);
    const muteText = this.sound.muted ? 'SES: KAPALI' : 'SES: AÇIK';
    this.ui.muteLabel.textContent = muteText;
    if (this.ui.muteLabelO) this.ui.muteLabelO.textContent = muteText;
    if (this.ui.icoIntroMute) {
      this.ui.icoIntroMute.innerHTML = icon(this.sound.muted ? 'soundOff' : 'soundOn', 14);
    }
    if (this.ui.introMuteLabel) {
      this.ui.introMuteLabel.textContent = this.sound.muted ? 'KAPALI' : 'SES';
    }
  }

  toggleVehicle() {
    if (this.state !== 'playing' || this.doorAnim || this.repairAnim || this.extinguishAnim || this.vehicle.flipAnim) return;

    if (this.inVehicle) {
      this.vehicle.speed *= 0.2;
      const exitPos = this.vehicle.getExitPosition(this.world.colliders);
      if (this.vehicle.isFlipped) {
        // Quick safe step-out when vehicle is upside down
        this.player.spawnAt(exitPos, this.vehicle.yaw);
        this.player.group.visible = true;
        this.vehicle.setDriverVisible(false);
        this.vehicle.setHandsVisible(false);
        this.inVehicle = false;
        this.sound.playDoorToggle(false);
        this.showToast('Ters araçtan çıktın! Yanında [F] veya [V] ile ekibinle çevir.', 'flip');
        return;
      }
      const poses = this.vehicle.getDoorEntryPoses();
      this.player.spawnAt(poses.thresholdEye.clone().setY(exitPos.y), this.vehicle.yaw);
      this.player.group.visible = this.cameraRig.mode !== 'fp';
      this.vehicle.setDriverVisible(false);
      this.vehicle.setHandsVisible(false);
      this.sound.playDoorToggle(false);
      this.doorAnim = {
        type: 'exit',
        t: 0,
        duration: 0.72,
        startPos: poses.thresholdEye.clone().setY(exitPos.y),
        endPos: exitPos.clone(),
        poses,
      };
    } else {
      const dist = Math.hypot(
        this.player.position.x - this.vehicle.position.x,
        this.player.position.z - this.vehicle.position.z
      );
      if (this.vehicle.isFlipped) {
        if (dist <= PLAYER.ENTER_EXIT_RADIUS + 1.5) {
          this.showToast('Araç ters dönmüş! Önce [F] veya [V] ile tekerleklerine çevir.', 'flip');
        } else {
          this.showToast(`Ters dönen araç ${Math.round(dist)}m uzakta.`, 'flip');
        }
        return;
      }
      if (this.vehicle.broken) {
        if (dist <= PLAYER.ENTER_EXIT_RADIUS + 1.5) {
          this.showToast(`Araç arızalı! [F] ile bijon tamiri yap veya ${this._getRepairHintText()} kullan.`, 'scrap');
        } else {
          this.showToast(`Arızalı araç ${Math.round(dist)}m uzakta. Yaya devam edebilir veya dönüp tamir edebilirsin.`, 'horde');
        }
        return;
      }
      if (dist <= PLAYER.ENTER_EXIT_RADIUS) {
        if (this.carryingPart) {
          this.showToast(`Elinde ${this.carryingPart.label} var! Önce [F] ile araca tak.`, 'wrench');
          return;
        }
        const poses = this.vehicle.getDoorEntryPoses();
        this.sound.playDoorToggle(true);
        this.doorAnim = {
          type: 'enter',
          t: 0,
          duration: 0.68,
          startPos: this.player.position.clone(),
          endPos: poses.thresholdEye.clone().setY(this.vehicle.position.y),
          poses,
        };
      } else {
        this.showToast(`Araca binmek için biraz daha yaklaş (${Math.round(dist)}m).`, 'car');
      }
    }
  }

  _spawnDetachedPart(partKey, dropPos) {
    const mesh = createDetachedPartMesh(partKey, this.vehicle.paintHex);
    const ring = new THREE.Mesh(this._detachedRingGeo, this._detachedRingMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.08;
    const holder = new THREE.Group();
    holder.add(mesh, ring);
    const floorY = getTerrainHeight(dropPos.x, dropPos.z);
    const pos = new THREE.Vector3(dropPos.x, floorY + 0.65, dropPos.z);
    holder.position.copy(pos);
    this.scene.add(holder);

    const label = VEHICLE_PART_META[partKey] || partKey;
    this.detachedParts.push({
      partKey,
      label,
      holder,
      mesh,
      pos,
      vel: new THREE.Vector3((Math.random() - 0.5) * 7.2, 4.6 + Math.random() * 2.2, (Math.random() - 0.5) * 7.2),
      rotVel: (Math.random() - 0.5) * 7,
    });
    this.spawnComicPopup(pos, `${label.toUpperCase()} KOPTU!`, '#f28b7c');
    this.showToast(`${label} koptu! Araçtan inip [F] ile alıp takabilirsin.`, 'horde');
  }

  _clearDetachedParts() {
    if (this.detachedParts) {
      for (let i = 0; i < this.detachedParts.length; i++) {
        const dp = this.detachedParts[i];
        this.scene.remove(dp.holder);
        disposeObject3D(dp.holder);
      }
      this.detachedParts = [];
    }
    if (this.carryingPart && this.player) {
      this.player.setCarriedPart(null);
      this.carryingPart = null;
    }
  }

  _applyImpactPartDamage(severity, zone = 'front') {
    const res = this.vehicle.applyDirectionalCrash(zone, severity, {
      onPartDetach: (pk, pos) => this._spawnDetachedPart(pk, pos),
    });
    res.hits.forEach((h) => {
      if (!h.detached) {
        const st = this.vehicle.getAllPartStatus().find((s) => s.key === h.key);
        if (st && st.hp < 75) {
          this.showToast(`${VEHICLE_PART_META[h.key] || h.key} hasar aldı (%${Math.round(st.hp)}).`, 'scrap');
        }
      }
    });
    if (res.broke) {
      this._handleVehicleBreakdown();
    }
  }

  _createCrewFlipHelper(coatColor, hatColor, roleKey = 'mechanic') {
    const parts = createSurvivorMeshParts(coatColor, hatColor, 0.96, 'peek', roleKey);
    const g = parts.group;
    // Rotate arms forward (+Z is forward for survivor mesh parts) in pushing stance
    parts.armL.rotation.z = 0;
    parts.armR.rotation.z = 0;
    parts.armL.rotation.x = -1.35;
    parts.armR.rotation.x = -1.35;
    g.userData = { armL: parts.armL, armR: parts.armR };
    return g;
  }

  _clearFlipHelpers() {
    if (this.flipHelpers) {
      for (let i = 0; i < this.flipHelpers.length; i++) {
        const h = this.flipHelpers[i];
        this.scene.remove(h);
        disposeObject3D(h);
      }
      this.flipHelpers = [];
    }
    if (this.player) this.player.setPushAnim(false);
  }

  _startCrewFlip() {
    if (this.inVehicle) {
      this.showToast('Aracı çevirmek için önce [E] ile araçtan in!', 'doorExit');
      return false;
    }
    if (!this.vehicle.isFlipped && Math.abs(this.vehicle.rollAngle) < 0.4) return false;
    const carDist = Math.hypot(
      this.player.position.x - this.vehicle.position.x,
      this.player.position.z - this.vehicle.position.z
    );
    if (carDist > 5.8) {
      this.showToast('Aracı çevirmek için yanına yaklaş.', 'flip');
      return true;
    }
    if (this.vehicle.flipAnim) return true;

    const crewCount = 1 + this.passengers.length;
    this.vehicle.flipUpright(crewCount);

    const dx = this.vehicle.position.x - this.player.position.x;
    const dz = this.vehicle.position.z - this.player.position.z;
    this.player.yaw = Math.atan2(-dx, -dz);
    this.player.group.rotation.y = this.player.yaw;
    this._clearFlipHelpers();
    this.player.setPushAnim(true);

    const encMap = new Map();
    this.survivors.encounters.forEach((e) => encMap.set(e.cfg.perk, e.cfg));
    const cosY = Math.cos(this.vehicle.yaw);
    const sinY = Math.sin(this.vehicle.yaw);

    this.passengers.forEach((p, i) => {
      const coat = p.coatColor ?? 0x10b981;
      const hat = p.hatColor ?? 0xfacc15;
      const helper = this._createCrewFlipHelper(coat, hat, p.roleKey || p.roleIcon || 'mechanic');
      const side = i % 2 === 0 ? -1 : 1;
      const lx = side * (this.vehicle.halfW + 0.85);
      const lz = -0.9 + Math.floor(i / 2) * 1.15;
      const hx = this.vehicle.position.x + lx * cosY + lz * sinY;
      const hz = this.vehicle.position.z - lx * sinY + lz * cosY;
      const hy = getTerrainHeight(hx, hz);
      helper.position.set(hx, hy, hz);
      // Survivor mesh faces +Z locally, so atan2(dx, dz) points face directly toward vehicle
      helper.rotation.y = Math.atan2(this.vehicle.position.x - hx, this.vehicle.position.z - hz);
      this.scene.add(helper);
      this.flipHelpers.push(helper);
    });

    this.showToast(
      this.passengers.length > 0
        ? `Araç çevriliyor (${crewCount} kişi birlikte itiyor)...`
        : 'Araç tek başına çevriliyor (yolcu ekibiyle daha hızlı olur)...',
      'flip'
    );
    return true;
  }

  _getRepairDuration(baseSec) {
    if (!this.perks.has('mechanic')) return baseSec;
    const mult = this.perks.has('conflict_penalty') ? 0.65 : 0.42;
    return Math.max(0.45, baseSec * mult);
  }

  _tryExtinguishVehicleFire() {
    if (!VEHICLE_FIRE_ENABLED) return false;
    if (this.inVehicle || this.doorAnim || this.repairAnim || this.extinguishAnim || !this.vehicle.onFire) return false;
    const carDist = Math.hypot(
      this.player.position.x - this.vehicle.position.x,
      this.player.position.z - this.vehicle.position.z
    );
    if (carDist > 5.8) return false;

    const dx = this.vehicle.position.x - this.player.position.x;
    const dz = this.vehicle.position.z - this.player.position.z;
    this.player.yaw = Math.atan2(-dx, -dz);
    const hasFirefighter = this.perks.has('firefighter');
    const duration = hasFirefighter ? (this.perks.has('conflict_penalty') ? 1.35 : 0.85) : 2.4;

    this.extinguishAnim = {
      t: 0,
      duration,
      sprayTimer: 0,
    };
    this.player.setExtinguishAnim(true);
    this.sound.playExtinguishSpray();
    this.showToast(
      hasFirefighter
        ? 'İtfaiyeci desteğiyle yangın hızla söndürülüyor...'
        : 'Yangın tüpüyle araçtaki alevler söndürülüyor...',
      'extinguisher'
    );
    return true;
  }

  _tryVehiclePartInteraction(allowAttachedRepair = true) {
    if (this.inVehicle || this.doorAnim || this.repairAnim || this.extinguishAnim || this.vehicle.flipAnim) return false;
    const carDist = Math.hypot(
      this.player.position.x - this.vehicle.position.x,
      this.player.position.z - this.vehicle.position.z
    );

    // 1. Carrying a fallen part & near vehicle -> kneel & attach with bijon anahtarı!
    if (this.carryingPart && carDist <= 5.6) {
      const dx = this.vehicle.position.x - this.player.position.x;
      const dz = this.vehicle.position.z - this.player.position.z;
      this.player.yaw = Math.atan2(-dx, -dz);
      this.repairAnim = {
        partKey: this.carryingPart.partKey,
        fromCarry: true,
        t: 0,
        duration: this._getRepairDuration(1.3),
        sparkTimer: 0,
      };
      this.player.setCarriedPart(null);
      this.player.setRepairAnim(true);
      this.sound.playGarageInstall();
      this.showToast(`${this.carryingPart.label} takılıyor ve bijon anahtarıyla sıkılıyor...`, 'wrench');
      return true;
    }

    // 2. Pick up nearby fallen part on the ground
    if (!this.carryingPart && this.detachedParts.length > 0) {
      let bestIdx = -1;
      let bestD = 3.6;
      for (let i = 0; i < this.detachedParts.length; i++) {
        const dp = this.detachedParts[i];
        const d = Math.hypot(this.player.position.x - dp.pos.x, this.player.position.z - dp.pos.z);
        if (d < bestD) {
          bestD = d;
          bestIdx = i;
        }
      }
      if (bestIdx !== -1) {
        const dp = this.detachedParts[bestIdx];
        this.scene.remove(dp.holder);
        dp.holder.remove(dp.mesh);
        disposeObject3D(dp.holder);
        this.detachedParts.splice(bestIdx, 1);
        this.player.setCarriedPart(dp.mesh);
        this.carryingPart = { partKey: dp.partKey, label: dp.label };
        this.sound.playPickup();
        this.showToast(`${dp.label} alındı! Aracın yanına götürüp [F] ile tak.`, 'wrench');
        return true;
      }
    }

    // 3. Flipped vehicle -> crew-assisted rollover flip
    if (carDist <= 5.8 && this.vehicle.isFlipped) {
      return this._startCrewFlip();
    }

    // 4. Kneeling lug-wrench repair of damaged attached part when standing right beside vehicle
    if (allowAttachedRepair && carDist <= 5.4) {
      const worstAttached = this.vehicle.getMostDamagedAttachedPart();
      if (worstAttached) {
        const dx = this.vehicle.position.x - this.player.position.x;
        const dz = this.vehicle.position.z - this.player.position.z;
        this.player.yaw = Math.atan2(-dx, -dz);
        this.repairAnim = {
          partKey: worstAttached.key,
          fromCarry: false,
          t: 0,
          duration: this._getRepairDuration(1.45),
          sparkTimer: 0,
        };
        this.player.setRepairAnim(true);
        this.sound.playGarageInstall();
        this.showToast(`${VEHICLE_PART_META[worstAttached.key] || 'Parça'} bijon anahtarıyla tamir ediliyor...`, 'wrench');
        return true;
      }
      if (this.detachedParts.length > 0) {
        this.showToast(`Kopan ${this.detachedParts[0].label} yerde! Gidip [F] ile alıp getir.`, 'horde');
        return true;
      }
      const missingFallback = this.vehicle.getFirstDetachedPart();
      if (missingFallback) {
        this.repairAnim = {
          partKey: missingFallback.key,
          fromCarry: false,
          t: 0,
          duration: this._getRepairDuration(1.55),
          sparkTimer: 0,
        };
        this.player.setRepairAnim(true);
        this.sound.playGarageInstall();
        this.showToast(`${VEHICLE_PART_META[missingFallback.key] || 'Parça'} yeniden takılıyor...`, 'wrench');
        return true;
      }
    }
    return false;
  }

  _handleVehicleBreakdown() {
    this.sound.playNegativeChoice();
    this.cameraRig.shake(0.65, 0.35);

    const hoodPos = this.vehicle.getHoodWorldPosition();
    for (let i = 0; i < 4; i++) {
      this.particles.spawnSmoke(hoodPos, true);
    }

    if (this.inVehicle) {
      const exitPos = this.vehicle.getExitPosition(this.world.colliders);
      this.player.spawnAt(exitPos, this.vehicle.yaw);
      this.vehicle.setDriverVisible(false);
      this.inVehicle = false;
      // Acil çıkış: sürünün ortasına atılan oyuncuya kaçma şansı ver (şok dalgası + kısa dokunulmazlık)
      this.zombies.applyRepulseWave(this.vehicle.position, 9.5, 11, null);
      this.particles.spawnSonicRing?.(this.vehicle.position, 9.5, 0xf5c056);
      this._ejectGraceTimer = 2.5;
    }

    this.spawnComicPopup(this.vehicle.position, 'ARAÇ BOZULDU!', '#f28b7c');
    this.showToast(`${this.vehicle.spec.name} bozuldu! Hemen uzaklaş, sonra aracın yanında ${this._getRepairHintText()} kullan.`, 'horde');
  }

  triggerHorn() {
    if (this.state !== 'playing' || !this.inVehicle) return;
    if (this.vehicle.pulseTimer > 0) return;
    this.vehicle.pulseTimer = 0.45;
    const hasBeacon = this.vehicle.isUpgradeActive('policeBeacon');
    this.sound.playCarHorn(hasBeacon);
    this.spawnComicPopup(this.vehicle.position, hasBeacon ? 'VİU-BİİP!' : 'BİP-BİİP!', '#f5c056');
  }

  triggerAbility() {
    if (this.state !== 'playing') return;
    if (this.inVehicle) {
      this.triggerHorn();
      return;
    }
    const res = this.player.triggerDash(this.input, this.cameraRig.mode);
    if (!res.ok) {
      if (res.reason === 'no_stamina') {
        this.showToast(`Kaçınma için yeterli stamina yok (%${PLAYER.DASH_STAMINA_COST}).`, 'stamina');
      }
      return;
    }
    this.sound.playDash();
    this.particles.spawnDust(this.player.position, 4, 0xe2e8f0);
    this.spawnComicPopup(this.player.position, 'KAÇINMA!', '#7ae6de');
  }

  triggerFAbility(targetPos = null) {
    if (this.state !== 'playing' || this.inVehicle) return;
    if (!this.player.consumeFAbilityCooldown(PLAYER.F_ABILITY_COOLDOWN)) {
      this.showToast(`Özel atış beklemede (${this.player.fAbilityCooldown.toFixed(1)}s).`, 'target');
      return;
    }
    const aim =
      targetPos ||
      (this._hasPointerAim && this.cameraRig.mode !== 'fp'
        ? this._aimTarget
        : new THREE.Vector3(
          this.player.position.x - Math.sin(this.player.yaw) * 10.5,
          this.player.position.y,
          this.player.position.z - Math.cos(this.player.yaw) * 10.5
        ));
    this.player.throwAnimTimer = 0.26;
    this.sound.playBottleThrow();
    this.bottles.throwBottle(this.player.position, aim);
  }

  _spawnOutpostFireRing() {
    if (!this.world || !this.world.goalPos || !this.fireRings) return;
    const gateZ = this.world.militaryBase ? this.world.militaryBase.gateZ + 4 : this.world.goalPos.z + 10;
    this.fireRings.createRing({
      x: this.world.goalPos.x,
      z: gateZ,
      radius: FIRE_RING.RADIUS + 2.5,
      permanent: true,
      isMapZone: true,
    });
  }

  triggerTaunt() {
    if (this.state !== 'playing' || this.inVehicle) return;
    if (!this.player.triggerTaunt()) return;
    this.sound.playTaunt();
    this.particles.spawnSonicRing(this.player.position, PLAYER.TAUNT_RADIUS, 0xf97316);
    const lured = this.zombies.applyTaunt(
      this.player.position,
      PLAYER.TAUNT_RADIUS,
      ZOMBIE_AI.TAUNT_AGGRO_DURATION
    );
    this.spawnComicPopup(this.player.position, lured > 0 ? `TAUNT x${lured}!` : 'HEY!', '#f97316', lured > 0 ? 'is-combo' : '');
    if (lured > 0) {
      this._pulseSkillTarget('foot_taunt', `x${lured} ÇEKİLDİ`, 'hull');
    }
  }

  _updatePointerAim() {
    const canAimThrow =
      this.skills.isSkillEquipped('foot', 'foot_bottle') ||
      this.skills.isSkillEquipped('foot', 'foot_special');
    if (this.inVehicle || !this._hasPointerAim || this.cameraRig.mode === 'fp' || !canAimThrow) {
      this.player.setAimWorldPos(null);
      this.bottles.updateAimReticle(null, false, false);
      return;
    }
    this._aimPlane.constant = -this.player.position.y;
    this._raycaster.setFromCamera(this._pointerNdc, this.camera);
    const hit = new THREE.Vector3();
    if (!this._raycaster.ray.intersectPlane(this._aimPlane, hit)) {
      this.bottles.updateAimReticle(null, false, false);
      return;
    }
    this.player.setAimWorldPos(hit);
    const clamped = this.bottles.computeClampedTarget(this.player.position, hit);
    let targetZ = null;
    let bestD = Infinity;
    for (const z of this.zombies.zombies) {
      if (z.state === 'dead' || z.state === 'ko') continue;
      const d = Math.hypot(clamped.x - z.pos.x, clamped.z - z.pos.z);
      if (d <= z.radius + BOTTLE.HIT_RADIUS + 0.35 && d < bestD) {
        bestD = d;
        targetZ = z;
      }
    }
    if (targetZ) {
      this._aimTarget.set(targetZ.pos.x, targetZ.pos.y, targetZ.pos.z);
    } else {
      this._aimTarget.copy(clamped);
    }
    this.bottles.updateAimReticle(this._aimTarget, !!targetZ, true, this.player.position);
  }

  throwBottle(targetPos = null) {
    if (this.state !== 'playing' || this.inVehicle) return;
    if (this.player.bottleCooldown > 0) return;
    if (this.player.bottleAmmo <= 0) {
      this.showToast('Şişe kalmadı.', 'bottle');
      return;
    }
    const aim =
      targetPos ||
      (this._hasPointerAim && this.cameraRig.mode !== 'fp'
        ? this._aimTarget
        : new THREE.Vector3(
          this.player.position.x - Math.sin(this.player.yaw) * 10.5,
          this.player.position.y,
          this.player.position.z - Math.cos(this.player.yaw) * 10.5
        ));
    if (!this.player.consumeBottle(false)) return;
    this.sound.playBottleThrow();
    this.bottles.throwBottle(this.player.position, aim);
  }

  placeFireRing() {
    if (this.state !== 'playing' || this.inVehicle) return;
    if (!this.player.consumeFireRingCooldown()) {
      this.showToast(`Ateş çemberi beklemede (${this.player.fireRingCooldown.toFixed(1)}s).`, 'fire');
      return;
    }
    const ring = this.fireRings.createRing({
      x: this.player.position.x,
      z: this.player.position.z,
      radius: FIRE_RING.RADIUS,
      duration: FIRE_RING.DURATION,
      permanent: false,
      isMapZone: false,
    });
    this.zombies.repulseFromFireZone(ring);
    this.sound.playFireIgnite();
    this.particles.spawnSonicRing(this.player.position, FIRE_RING.RADIUS, 0xf97316);
    this.spawnComicPopup(this.player.position, 'ATEŞ ÇEMBERİ!', '#fb923c', 'is-combo');
    this._pulseSkillTarget('foot_firering', 'GÜVENLİ ALAN', 'hull');
  }

  useItem(type) {
    if (this.state !== 'playing') return;
    if (this.inventory[type] <= 0) {
      this.showToast('Bu malzemeden kalmadı.', 'horde');
      return;
    }

    if (type === 'battery') {
      if (!this.inVehicle) {
        const dCar = Math.hypot(
          this.player.position.x - this.vehicle.position.x,
          this.player.position.z - this.vehicle.position.z
        );
        if (dCar > 7.2) {
          this.showToast('Bataryayı şarj etmek için pickup\'ın yanına yaklaş.', 'battery');
          return;
        }
      }
      if (this.vehicle.battery >= this.vehicle.maxBattery - 1) {
        this.showToast('Batarya zaten dolu.', 'battery');
        return;
      }
      this.inventory.battery--;
      this.vehicle.battery = Math.min(this.vehicle.maxBattery, this.vehicle.battery + 45);
      this.sound.playUseItem();
      this.particles.spawnBurst(this.vehicle.position, 0x38f2ff, 8);
      this.spawnComicPopup(this.vehicle.position, '+45% ŞARJ', '#7ae6de', 'is-combo');
      this._pulseMeter('battery', '+45%');
    } else if (type === 'scrap') {
      if (this.inVehicle) {
        this.showToast('Araç içindeyken araç tamir edilemez! Önce [E] ile araçtan in.', 'doorExit');
        return;
      }
      const dCar = Math.hypot(
        this.player.position.x - this.vehicle.position.x,
        this.player.position.z - this.vehicle.position.z
      );
      if (dCar > 7.2) {
        this.showToast('Aracı tamir etmek için pickup\'ın yanına yaklaş.', 'scrap');
        return;
      }
      const hasDamagedPart = !!this.vehicle.getMostDamagedAttachedPart() || !!this.vehicle.getFirstDetachedPart();
      if (this.vehicle.hull >= this.vehicle.maxHull - 1 && !hasDamagedPart) {
        this.showToast('Araç gövdesi ve tüm parçalar zaten sağlam.', 'hull');
        return;
      }
      const wasBroken = this.vehicle.broken;
      this.inventory.scrap--;
      this.vehicle.repair(45);
      const worstPart = this.vehicle.getMostDamagedAttachedPart() || this.vehicle.getFirstDetachedPart();
      if (worstPart) {
        this.vehicle.repairPart(worstPart.key, 100);
        // Remove matching ground part if emergency kit replaced it
        const dpIdx = this.detachedParts.findIndex((dp) => dp.partKey === worstPart.key);
        if (dpIdx !== -1) {
          this.scene.remove(this.detachedParts[dpIdx].holder);
          disposeObject3D(this.detachedParts[dpIdx].holder);
          this.detachedParts.splice(dpIdx, 1);
        }
      }
      if (wasBroken) {
        this.vehicle.resetAllParts();
        this._clearDetachedParts();
      }
      this.sound.playUseItem();
      this.particles.spawnBurst(this.vehicle.position, 0xfbbf24, 8);
      this.spawnComicPopup(this.vehicle.position, wasBroken ? 'ONARILDI!' : '+45% TAMİR', '#f5c056', wasBroken ? 'is-big' : 'is-combo');
      this._pulseMeter('hull', wasBroken ? 'ONARILDI!' : '+45');
      if (wasBroken) {
        this.showToast('Araç tekrar çalışır durumda! [E] ile binebilirsin.', 'car');
      }
    } else if (type === 'medkit') {
      if (this.player.health >= (this.player.maxHealth || PLAYER.MAX_HEALTH) - 1) {
        this.showToast('Canın zaten tam.', 'health');
        return;
      }
      this.inventory.medkit--;
      this.player.health = Math.min(this.player.maxHealth || PLAYER.MAX_HEALTH, this.player.health + 45);
      this.player.stamina = PLAYER.MAX_STAMINA;
      this.sound.playUseItem();
      const pos = this.inVehicle ? this.vehicle.position : this.player.position;
      this.particles.spawnBurst(pos, 0x4ade80, 8);
      this.spawnComicPopup(pos, '+45 CAN', '#a7de63', 'is-combo');
      this._pulseMeter('health', '+45 CAN');
    }
  }

  _findNearbyEVStation(pos) {
    if (!this.world.evStations) return null;
    for (const st of this.world.evStations) {
      if (st.used) continue;
      const dist = Math.hypot(pos.x - st.x, pos.z - st.z);
      if (dist <= st.interactRadius) return st;
    }
    return null;
  }

  _findNearbyGasStation(pos) {
    if (!this.world.gasStations) return null;
    for (const gs of this.world.gasStations) {
      if (gs.used) continue;
      const dist = Math.hypot(pos.x - gs.x, pos.z - gs.z);
      if (dist <= gs.interactRadius) return gs;
    }
    return null;
  }

  _findNearbyExtractionZone(pos) {
    if (!this.world.extractionZones) return null;
    for (const ex of this.world.extractionZones) {
      const dist = Math.hypot(pos.x - ex.x, pos.z - ex.z);
      if (dist <= ex.radius) return ex;
    }
    return null;
  }

  _countNearbyActiveThreats(pos, radius = 11.5) {
    if (!this.zombies || !this.zombies.zombies) return 0;
    let count = 0;
    for (const z of this.zombies.zombies) {
      if (z.state === 'dead' || z.state === 'ko' || z.state === 'stunned') continue;
      const d = Math.hypot(z.pos.x - pos.x, z.pos.z - pos.z);
      if (d <= radius) count++;
    }
    return count;
  }

  _addRunLoot(rawDelta) {
    const baseStage = getBaseStage(this.saveManager.state.baseLevel);
    const mult =
      (this.activeLevelConfig?.lootRichness || 1.0) *
      (baseStage.functionalBonuses?.lootYieldMult || 1.0);
    const gained = {};
    for (const id of MATERIAL_IDS) {
      const baseVal = Number(rawDelta?.[id]) || 0;
      if (baseVal > 0) {
        const amt = Math.max(1, Math.round(baseVal * mult));
        this.runLoot[id] = (this.runLoot[id] || 0) + amt;
        gained[id] = amt;
      }
    }
    return gained;
  }

  tryVehicleRepairContext() {
    if (this.state !== 'playing') return;
    if (this.inVehicle) {
      this.showToast('Araç içindeyken araç tamir edilemez! Önce [E] ile inip [R] ile tamir et.', 'doorExit');
      return;
    }
    if (this.doorAnim || this.repairAnim || this.vehicle.flipAnim) return;

    const carDist = Math.hypot(
      this.player.position.x - this.vehicle.position.x,
      this.player.position.z - this.vehicle.position.z
    );

    // 1. Carrying a fallen part near vehicle OR standing over a fallen part on ground -> pick up / attach
    if (this._tryVehiclePartInteraction(false)) return;

    // 2. Near the vehicle -> use Tamir Kiti if available, otherwise free lug-wrench repair
    if (carDist <= 7.2) {
      const needsRepair =
        this.vehicle.broken ||
        this.vehicle.hull < this.vehicle.maxHull - 1 ||
        !!this.vehicle.getMostDamagedAttachedPart() ||
        !!this.vehicle.getFirstDetachedPart();

      if (!needsRepair) {
        this.showToast('Araç gövdesi ve tüm parçalar zaten sağlam.', 'hull');
        return;
      }

      if (this.inventory.scrap > 0) {
        this.useItem('scrap');
        return;
      }

      if (carDist <= 5.6 && this._tryVehiclePartInteraction(true)) {
        return;
      }

      if (carDist > 5.6) {
        this.showToast('Bijon tamiri için araca biraz daha yaklaş.', 'wrench');
      } else {
        this.showToast('Tamir Kiti kalmadı ve tamir edilecek parça yok.', 'scrap');
      }
      return;
    }

    this.showToast('Aracı tamir etmek için aracın yanına yaklaş.', 'wrench');
  }

  tryInteractContext() {
    // 0. Burning vehicle extinguish priority on foot!
    if (!this.inVehicle && this._tryExtinguishVehicleFire()) return;

    // 1. River drawbridge valve interaction (on foot)
    if (!this.inVehicle && this.bridge.isPlayerNearValve(this.player.position)) {
      const started = this.bridge.startLowering(() => {
        this.showToast('Köprü yerine oturdu! Artık karşı kıyıya geçebilirsin.', 'car');
        this.spawnComicPopup(this.bridge.valvePos, 'KÖPRÜ AÇIK!', '#4ade80');
      });
      if (started) {
        this.sound.playValveTurn();
        this.sound.playBridgeLower();
        this.cameraRig.shake(0.28, 0.25);
        this.spawnComicPopup(this.bridge.valvePos, 'KÖPRÜ İNİYOR!', '#38f2ff');
        this.showToast('Vana çevrildi! Asma köprü nehir üstüne iniyor...', 'outpost');
      }
      return;
    }

    const focusPos = this.inVehicle ? this.vehicle.position : this.player.position;

    // 1b. Saha Garajı (kontrol noktası önü)
    const fGarage = this._findNearbyFieldGarage(focusPos);
    if (fGarage) {
      this.openFieldGarage(fGarage);
      return;
    }

    // 2. Safe Extraction Pad (only way to return to Base mid-route with collected loot!)
    const extZone = this._findNearbyExtractionZone(focusPos);
    if (extZone) {
      const threats = this._countNearbyActiveThreats(focusPos, 11.5);
      if (threats > 0) {
        this.showToast(`Tahliye için çevredeki ${threats} zombiyi temizle veya uzaklaştır!`, 'horde');
        this.sound.playAlert();
        return;
      }
      this.endGame(
        'extracted',
        this.isBaseUnlocked()
          ? `${extZone.name} üzerinden güvenli tahliye sağlandı. Topladığın tüm malzemeler Ana Üs Garajına aktarıldı.`
          : `${extZone.name} üzerinden güvenli tahliye sağlandı. Topladığın malzemeler saklandı; Bölüm 1'i tamamladığında keşfedeceğin Ana Üs deposuna aktarılacak.`
      );
      return;
    }

    // 3. Roadside EV Charging Station quick-charge
    const evStation = this._findNearbyEVStation(focusPos);
    if (evStation) {
      if (this.vehicle.battery >= this.vehicle.maxBattery - 1) {
        this.showToast('Araç bataryası zaten dolu.', 'battery');
        return;
      }
      evStation.used = true;
      if (evStation.neonMat) {
        evStation.neonMat.color.setHex(0x4b5563);
        evStation.neonMat.emissive.setHex(0x1f2937);
        evStation.neonMat.emissiveIntensity = 0.2;
      }
      this.vehicle.battery = Math.min(this.vehicle.maxBattery, this.vehicle.battery + evStation.chargeAmount);
      const gained = this._addRunLoot({ fuel: 1 });
      this.sound.playUseItem();
      const fxPos = new THREE.Vector3(evStation.x, evStation.y + 1.4, evStation.z);
      this.particles.spawnBurst(fxPos, 0x38f2ff, 12);
      this.spawnComicPopup(fxPos, `+${evStation.chargeAmount}% ŞARJ · +${gained.fuel || 1} YAKIT`, '#38f2ff', 'is-big');
      this._flyWorldGainToHud(fxPos, this.ui.batteryRow, {
        color: '#38f2ff',
        glow: 'rgba(56,242,255,0.85)',
        count: 3,
        onArrive: () => this._pulseMeter('battery', `+${evStation.chargeAmount}%`),
      });
      this.showToast(`EV İstasyonu: +%${evStation.chargeAmount} şarj & +${gained.fuel || 1} Yakıt!`, 'battery');
      return;
    }

    // 2b. Classic Gas Station salvage (+1 Tamir Kiti, +35% Nitro & +25% Batarya)
    const gasStation = this._findNearbyGasStation(focusPos);
    if (gasStation) {
      gasStation.used = true;
      if (gasStation.neonMat) {
        gasStation.neonMat.color.setHex(0x4b5563);
        gasStation.neonMat.emissive.setHex(0x1f2937);
        gasStation.neonMat.emissiveIntensity = 0.2;
      }
      this.inventory.scrap += 1;
      this.vehicle.addNitro(35);
      this.vehicle.battery = Math.min(this.vehicle.maxBattery, this.vehicle.battery + 25);
      this.sound.playPickup();
      const fxPos = new THREE.Vector3(gasStation.x, gasStation.y + 1.5, gasStation.z);
      this.particles.spawnBurst(fxPos, 0xfacc15, 12);
      this.spawnComicPopup(fxPos, '+1 TAMİR · +35 NİTRO', '#facc15');
      this.showToast('Benzinlikten yakıt katkısı ve tamir kiti toplandı!', 'scrap');
      return;
    }
    if (!this.inVehicle && this._tryVehiclePartInteraction(false)) return;

    // 4. Stray Pet Dog adoption
    const strayDog = this.petDogs ? this.petDogs.getNearestAdoptable(focusPos, 8.5) : null;
    if (strayDog) {
      const pet = this.petDogs.adoptDog(strayDog);
      if (pet) {
        this.reputation += 8;
        this.sound.playDogBark(false);
        this.sound.playRescue();
        this.particles.spawnBurst(pet.pos, 0xfbbf24, 10);
        this.spawnComicPopup(pet.pos, `${pet.name.toUpperCase()} KATILDI! +8 İTİBAR`, '#fde047');
        this.showToast(`${pet.name} yanına katıldı! Yakındaki zombilere saldırarak seni koruyacak.`, 'dog');
        this.decisionLog.push(`Sadık köpek ${pet.name} sahiplenildi (+8 İtibar).`);
        this._triggerCrewEventSubtitle('pet_joined', { petName: pet.name });
      }
      return;
    }

    // 5. Lucky Helper NPC (10-second Spiked Bat)
    const luckyHelper = this.luckyHelpers ? this.luckyHelpers.getNearestAvailable(focusPos, 9.2) : null;
    if (luckyHelper) {
      this.openLuckyHelperModal(luckyHelper);
      return;
    }

    // 6. Hurdacı Kaya Trader Outpost interaction
    const nearTrader = this.traders.findNearbyOutpost(focusPos, 16);
    if (nearTrader) {
      this.openTraderModal(nearTrader);
      return;
    }

    // 7. Survivor shelter encounter interaction
    const enc = this.survivors.findNearbyEncounter(focusPos, 17);
    if (enc) {
      this.openEncounterChoice(enc);
      return;
    }

    // 8. On-foot lug-wrench repair of damaged attached vehicle parts
    if (!this.inVehicle && this._tryVehiclePartInteraction(true)) return;

    // 9. On-foot Spiked Bat swing if active, else F-ability fallback
    if (!this.inVehicle && this.player.spikedBatTimer > 0) {
      this._triggerSpikedBatSwing();
      return;
    }
    if (!this.inVehicle) this.triggerFAbility();
  }

  _resolveEncounterVoiceGender(enc) {
    const g = enc && enc.cfg ? enc.cfg.voiceGender : 'male';
    if (g === 'both') {
      enc._twinsToggle = (enc._twinsToggle || 0) + 1;
      return enc._twinsToggle % 2 === 1 ? 'female' : 'male';
    }
    return g === 'female' ? 'female' : 'male';
  }

  _getEncounterVehicleStatus(enc) {
    if (this.inVehicle && !this.vehicle.broken && !this.vehicle.isFlipped) {
      return { usable: true, dist: 0, reason: '' };
    }
    const dist = Math.hypot(this.vehicle.position.x - enc.pos.x, this.vehicle.position.z - enc.pos.z);
    if (this.vehicle.isFlipped) {
      return {
        usable: false,
        dist,
        reason: 'Araç ters dönmüş! Önce aracı tekerleklerine çevirmeden kimseyi araca alamazsın.',
      };
    }
    if (this.vehicle.broken) {
      return {
        usable: false,
        dist,
        reason: 'Araç arızalı/hareketsiz! Önce aracı tamir etmeden kurtulan kişiyi araca bindiremezsin.',
      };
    }
    if (dist > 15.5) {
      return {
        usable: false,
        dist,
        reason: `Aracın şu an yanında değil (${Math.round(dist)}m uzakta)! Aracı getirmeden kimseyi araca alamazsın.`,
      };
    }
    return { usable: true, dist, reason: '' };
  }

  _getCleanPassengerCount() {
    return this.passengers.filter((p) => !p.isInfected).length;
  }

  _recomputePerks() {
    this.perks.clear();
    let hasAnyConflict = false;
    for (const p of this.passengers) {
      if (p.actualPerk) this.perks.add(p.actualPerk);
      if (p.hasConflict) hasAnyConflict = true;
    }
    if (hasAnyConflict) this.perks.add('conflict_penalty');
  }

  _showNpcSubtitle(speaker, text, tone = 'neutral', duration = 4.2, pitch = 430) {
    if (!this.ui.npcSubtitleBar || !text) return;
    this.subtitleTimer = duration;
    this.ui.npcSubtitleBar.className = `npc-subtitle-bar tone-${tone}`;
    this.ui.npcSubtitleBar.innerHTML = `<span class="sub-speaker">${speaker}:</span><span>“${text}”</span>`;
    this.sound.playNpcBlip(pitch);
  }

  _triggerCrewEventSubtitle(eventType, extra = {}) {
    const ctx = this._buildNpcContext();
    const sub = this.npcAI.getEventSubtitle(eventType, ctx, extra);
    if (sub) {
      this._showNpcSubtitle(sub.name, sub.text, sub.tone || 'neutral', 4.3, sub.voicePitch || 430);
      if (sub.npcId) this.vehicle.setPassengerSpeaking(sub.npcId, 3.0);
      return;
    }
    // Henüz ekipte kimse yoksa kritik sistem olaylarında yine bilgilendirici altyazı göster
    const fallbackMap = {
      vehicle_fire: ['ARAÇ SİSTEMİ', 'Motor bölümü alev aldı! [E] Araçtan inip [F] ile yangını söndür!', 'danger'],
      checkpoint_locked: [
        'KONTROL NOKTASI',
        `Geçiş kilitli! Bu bariyeri açmak için araçta en az ${extra.required || 1} temiz kurtulan olmalı.`,
        'danger',
      ],
      pet_joined: ['EKİP NOTU', `${extra.petName || 'Köpek'} peşimize takıldı! Zombilere saldırarak destek olacak.`, 'good'],
      pet_died: ['ACİL UYARI', `${extra.petName || 'Sadık köpeğin'} öldü ve ZOMBİ KÖPEĞE DÖNÜŞTÜ! Onu durdurmak zorundasın!`, 'danger'],
      infected_attack: ['ACİL UYARI', 'Enfekte kurtulan maskesini düşürdü ve saldırıyor!', 'danger'],
    };
    const fb = fallbackMap[eventType];
    if (fb) {
      this._showNpcSubtitle(fb[0], fb[1], fb[2], 4.2, 360);
    }
  }

  _triggerSpikedBatSwing() {
    if (this.state !== 'playing' || this.inVehicle || this.player.spikedBatTimer <= 0) return;
    if (!this.player.triggerBatSwing()) return;
    this.sound.playBatSwing();
    const hits = this.zombies.applyMeleeBatSwing(this.player.position, this.player.yaw, 3.9, 0.05, (z, killed) => {
      this.sound.playZombieDamage(killed);
      this.particles.spawnBurst(z.pos, 0xfacc15, 7);
      this.cameraRig.shake(0.24, 0.14);
      this.spawnComicPopup(z.pos, killed ? 'ÇAT! SAVURDUN!' : 'GÜM!', '#fde047');
      if (killed) {
        if (z.isTurnedPetDog) {
          this.showToast(`Zombiye dönüşen ${z.turnedPetName} nihayet durduruldu...`, 'dog');
          this.decisionLog.push(`Zombiye dönüşen ${z.turnedPetName} durduruldu.`);
        } else if (z.isInfectedNpc) {
          this.reputation += 8;
          this.spawnComicPopup(z.pos.clone().add(new THREE.Vector3(0, 0.8, 0)), '+8 İTİBAR', '#4ade80');
        } else if (z.type === 'pyro') {
          this.reputation += 3;
        } else if (z.type === 'zombie_dog') {
          this.reputation += 2;
        }
      }
    });
    if (hits === 0) {
      this.spawnComicPopup(this.player.position, 'VUUŞ!', '#a7f3d0');
    }
  }

  _enterDialogueFocus(targetPos, hideVehicle = true) {
    // Diyalog açılırken dünyaya bağlı uçuşan yazılar (ARAÇ HASAR vb.) sahnenin üstünde kalmasın
    if (this.ui.popupLayer) this.ui.popupLayer.innerHTML = '';
    this._dialogueFocusActive = true;
    this._dialogueCamInit = false;
    this.ui.hud.classList.add('hidden');
    if (this.ui.calloutLayer) this.ui.calloutLayer.classList.add('hidden');
    if (this.ui.zombieTagLayer) this.ui.zombieTagLayer.classList.add('hidden');
    if (this.ui.npcChatterBox) this.ui.npcChatterBox.classList.add('hidden');
    if (this.ui.npcSubtitleBar) this.ui.npcSubtitleBar.classList.add('hidden');

    if (hideVehicle) {
      if (this.vehicle && this.vehicle.group) this.vehicle.group.visible = false;
      if (this.player && this.player.group) this.player.group.visible = false;
    } else {
      // Kabin/Telsiz sohbetinde sürücü kafası ve oyuncu gövdesi kamerayı kapatmasın
      if (this.vehicle) this.vehicle.setDriverVisible(false);
    }

    // Konuşulan NPC'nin dibindeki zombileri geçici gizle ki görüntü üst üste binmesin!
    this._dialogueHiddenZombies = [];
    if (targetPos && this.zombies && this.zombies.zombies) {
      for (const z of this.zombies.zombies) {
        if (z.state === 'dead' || !z.mesh.visible) continue;
        const d = Math.hypot(z.pos.x - targetPos.x, z.pos.z - targetPos.z);
        if (d < 9.5) {
          z.mesh.visible = false;
          this._dialogueHiddenZombies.push(z);
        }
      }
    }
  }

  _exitDialogueFocus(restoreHud = true) {
    this.occluder?.restoreAll();
    if (!this._dialogueFocusActive && !restoreHud) return;
    this._dialogueFocusActive = false;
    this._dialogueCamInit = false;
    if (this.vehicle && this.vehicle.group) {
      this.vehicle.group.visible = true;
      this.vehicle.setDriverVisible(this.inVehicle && this.cameraRig.mode !== 'fp');
    }
    if (this.player && this.player.group) {
      this.player.group.visible = !this.inVehicle;
    }
    if (this._dialogueHiddenZombies && this._dialogueHiddenZombies.length > 0) {
      this._dialogueHiddenZombies.forEach((z) => {
        if (z.state !== 'dead') z.mesh.visible = true;
      });
      this._dialogueHiddenZombies = [];
    }
    this.camera.near = 0.2;
    this.camera.updateProjectionMatrix();
    if (this.ui.calloutLayer) this.ui.calloutLayer.classList.remove('hidden');
    if (this.ui.zombieTagLayer) this.ui.zombieTagLayer.classList.remove('hidden');
    if (restoreHud && this.ui.hud) {
      this.ui.hud.classList.remove('hidden');
    }
  }

  _ensureCheckpointSolvableAfterLoss() {
    if (!CHECKPOINT_RESTRICTIONS_ENABLED) return;
    if (!this.checkpoints || !this.survivors) return;
    const focusPos = this.inVehicle ? this.vehicle.position : this.player.position;
    const nextGate = this.checkpoints.getNextGateInfo(focusPos.z);
    const req = nextGate ? nextGate.requiredCleanNpcs : FINAL_GOAL_REQUIRED_NPCS;
    const limitZ = nextGate ? nextGate.z : WORLD.GOAL_Z;
    const cleanNow = this._getCleanPassengerCount();
    if (cleanNow >= req) return;

    // Bu veya önceki seviyede hâlâ kurtarılabilecek temiz sığınak sayısını hesapla
    const availableClean = this.survivors.encounters.filter(
      (e) => !e.resolved && !e.cfg.isInfected && e.pos.z > limitZ
    ).length;

    if (cleanNow + availableClean < req) {
      // Oyuncunun checkpointte kilitlenmesini önlemek için acil yedek temiz kurtulan çıkar!
      const level = nextGate ? nextGate.level : 3;
      const desiredZ = Math.max(limitZ + 22, Math.min(focusPos.z - 34, limitZ + 95));
      const sideOffset = Math.random() < 0.5 ? -12.4 : 12.4;
      const existingNames = new Set(this.survivors.encounters.map((e) => e.cfg.firstName));
      const backupEnc = this.survivors.spawnEmergencyBackupSurvivor(level, desiredZ, sideOffset, existingNames);
      if (backupEnc) {
        // Callout balonunu ekle
        const el = document.createElement('div');
        el.className = 'shout-bubble is-helper hidden';
        el.innerHTML = `${icon(backupEnc.cfg.roleIcon, 13)}<span>${backupEnc.cfg.shoutText}</span>`;
        this.ui.calloutLayer.appendChild(el);
        this.calloutEls.push(el);
        this.showToast(`ACİL TELSİZ: İleride ${backupEnc.cfg.name} adlı temiz bir kurtulan sinyal veriyor!`, 'chat');
        this._triggerCrewEventSubtitle('backup_survivor', { name: backupEnc.cfg.name });
      }
    }
  }

  _ejectPassengerFromCrewChat(npcId) {
    const idx = this.passengers.findIndex((p) => p.npcId === npcId);
    if (idx === -1) return;
    const target = this.passengers[idx];
    this.passengers.splice(idx, 1);
    this.vehicle.removePassengerVisual(npcId);
    this.npcAI.unregisterCrewNpc(npcId);
    this._recomputePerks();
    this._renderSeatPips();
    this.closeCrewChat();

    if (target.isInfected) {
      this.reputation += 10;
      this.sound.playRescue();
      const basePos = this.inVehicle ? this.vehicle.position : this.player.position;
      const sx = basePos.x + (Math.random() < 0.5 ? -3.4 : 3.4);
      const sz = basePos.z - 2.6;
      this._spawnInfectedNpcHostile(sx, sz, target.fullName || target.name);
      this.showToast(`HELAL OLSUN! Enfekte ${target.name} zamanında araçtan atıldı (+10 İtibar)! Ekibin güvende!`, 'check');
      this.decisionLog.push(`Enfekte ${target.name} telsizden fark edilip araçtan atıldı (+10 İtibar).`);
      this._triggerCrewEventSubtitle('crew_saved_eject', { killerName: target.name });
    } else {
      this.reputation = Math.max(0, this.reputation - 12);
      this.sound.playNegativeChoice();
      this.passengers.forEach((p) => {
        const st = this.npcAI.getState(p.npcId);
        if (st) st.trust = Math.max(15, st.trust - 10);
      });
      this.showToast(`YANLIŞ KARAR! ${target.name} temizdi! Araçtan indi (-12 İtibar).`, 'warning');
      this.decisionLog.push(`Temiz kurtulan ${target.name} yanlışlıkla araçtan indirildi (-12 İtibar).`);
      this._ensureCheckpointSolvableAfterLoss();
    }
  }

  _setDialoguePhase(modalType, phase = 'talk', silent = false) {
    const nextPhase = phase === 'decide' ? 'decide' : 'talk';
    const changed = this.dialoguePhase !== nextPhase;
    this.dialoguePhase = nextPhase;

    const map = {
      choice: {
        modal: this.ui.choiceModal,
        talkBtn: this.ui.btnChoicePhaseTalk,
        decideBtn: this.ui.btnChoicePhaseDecide,
      },
      helper: {
        modal: this.ui.helperModal,
        talkBtn: this.ui.btnHelperPhaseTalk,
        decideBtn: this.ui.btnHelperPhaseDecide,
      },
      crewChat: {
        modal: this.ui.crewChatModal,
        talkBtn: this.ui.btnCrewPhaseTalk,
        decideBtn: this.ui.btnCrewPhaseDecide,
      },
      trader: {
        modal: this.ui.traderModal,
        talkBtn: this.ui.btnTraderPhaseTalk,
        decideBtn: this.ui.btnTraderPhaseDecide,
      },
    };
    const entry = map[modalType];
    if (!entry || !entry.modal) return;
    entry.modal.dataset.phase = nextPhase;
    if (entry.talkBtn) {
      entry.talkBtn.classList.toggle('is-active', nextPhase === 'talk');
      entry.talkBtn.setAttribute('aria-selected', nextPhase === 'talk' ? 'true' : 'false');
    }
    if (entry.decideBtn) {
      entry.decideBtn.classList.toggle('is-active', nextPhase === 'decide');
      entry.decideBtn.setAttribute('aria-selected', nextPhase === 'decide' ? 'true' : 'false');
    }
    if (changed && !silent && this.sound) {
      this.sound.playNpcBlip(nextPhase === 'decide' ? 520 : 390);
    }
  }

  openLuckyHelperModal(helper) {
    if (this.state !== 'playing' || !helper || helper.claimed) return;
    this._clearInput();
    this.state = 'luckyHelper';
    this.activeLuckyHelper = helper;
    this._setDialoguePhase('helper', 'talk', true);
    this._enterDialogueFocus(helper.pos, true);
    this.vehicle.speed *= 0.15;
    this.sound.updateEngine(0, false, false);
    this.sound.setBgmDuck(true);
    this.sound.playNpcBlip(490);

    if (this.ui.helperName) this.ui.helperName.textContent = helper.name;
    if (this.ui.helperDecideName) this.ui.helperDecideName.textContent = helper.name;
    if (this.ui.helperQuote) this.ui.helperQuote.textContent = `“${helper.quote}”`;
    if (this.ui.helperModal) this.ui.helperModal.classList.remove('hidden');
  }

  acceptLuckyHelperBat() {
    const helper = this.activeLuckyHelper;
    if (!helper) {
      this.closeLuckyHelperModal();
      return;
    }
    const grant = this.luckyHelpers.claimBat(helper);
    if (grant) {
      this.player.grantSpikedBat(grant.duration);
      this.reputation += 8;
      this.sound.playRescue();
      this.particles.spawnBurst(helper.pos, 0x22c55e, 12);

      // Araç içindeyse hemen güvenli bir şekilde araçtan inip elinde çivili sopayla hazır olsun!
      if (this.inVehicle) {
        const exitPos = this.vehicle.getExitPosition(this.world.colliders);
        this.player.spawnAt(exitPos, this.vehicle.yaw);
        this.player.group.visible = true;
        this.vehicle.setDriverVisible(false);
        this.vehicle.setHandsVisible(false);
        this.inVehicle = false;
      }

      this.spawnComicPopup(this.player.position, 'ÇİVİLİ SOPA (10sn)!', '#4ade80');
      this.showToast(`${grant.helperName} sana 10 saniyeliğine Çivili Sopa verdi! Sol Tık veya [F] ile savur!`, 'bat');
      this.decisionLog.push(`${grant.helperName} yardım etti: 10sn Çivili Sopa (+8 İtibar).`);
      this._showNpcSubtitle(grant.helperName, '10 saniye boyunca zombileri yaklaştırma, bol şans kaptan!', 'good', 4.0, 500);
    }
    this.closeLuckyHelperModal();
  }

  closeLuckyHelperModal() {
    if (this.state !== 'luckyHelper') return;
    if (this.ui.helperModal) this.ui.helperModal.classList.add('hidden');
    this.activeLuckyHelper = null;
    this._exitDialogueFocus(true);
    this.sound.setBgmDuck(false);
    this.cameraRig.initialized = false;
    this.state = 'playing';
  }

  _spawnInfectedNpcHostile(x, z, npcName) {
    const focusPos = this.inVehicle ? this.vehicle.position : this.player.position;
    this.zombies.spawnHostileInfectedAt(x, z, this.world.colliders, focusPos, npcName);
    this.sound.playZombieVoice({ intense: true, pitch: 1.12, volumeScale: 1.0 });
    this.particles.spawnBurst(new THREE.Vector3(x, getTerrainHeight(x, z) + 1.0, z), 0xef4444, 12);
    this.spawnComicPopup(new THREE.Vector3(x, getTerrainHeight(x, z) + 1.2, z), 'ENFEKTE SALDIRIYOR!', '#ef4444');
    this._triggerCrewEventSubtitle('infected_attack', { name: npcName });
  }

  _handleInfectedBetrayal(event) {
    if (!event) return;
    if (event.type === 'cough') {
      this._showNpcSubtitle(
        event.name,
        '*Şiddetli boğuk öksürük* ... Gözlerim kararıyor... durdurma şu arabayı...',
        'danger',
        5.5,
        310
      );
      this.showToast(`⚠️ ${event.name} şüpheli şekilde öksürüyor! [B] Telsiz'den araçtan atabilirsin!`, 'warning');
      return;
    }

    if (event.type === 'betray') {
      const idx = this.passengers.findIndex((p) => p.npcId === event.npcId);
      if (idx !== -1) {
        this.passengers.splice(idx, 1);
      }
      this.vehicle.removePassengerVisual(event.npcId);
      this.npcAI.unregisterCrewNpc(event.npcId);

      // Araçtaki temiz NPC'lerden biri varsa ENFEKTE ONU ÖLDÜRÜR ve itibarımız sert düşer!
      const cleanPassengers = this.passengers.filter((p) => !p.isInfected);
      if (!this.inVehicle && cleanPassengers.length === 0) {
        this.sound.playPlayerDamage();
      } else {
        this.sound.playDamage();
      }
      this.cameraRig.shake(0.62, 0.34);

      if (cleanPassengers.length > 0) {
        const victim = cleanPassengers[Math.floor(Math.random() * cleanPassengers.length)];
        const vIdx = this.passengers.findIndex((p) => p.npcId === victim.npcId);
        if (vIdx !== -1) this.passengers.splice(vIdx, 1);
        this.vehicle.removePassengerVisual(victim.npcId);
        this.npcAI.unregisterCrewNpc(victim.npcId);

        this.reputation = Math.max(0, this.reputation - 18);
        this.passengers.forEach((p) => {
          const st = this.npcAI.getState(p.npcId);
          if (st) {
            st.trust = Math.max(12, st.trust - 18);
            st.mood = 'gergin';
          }
        });

        this._recomputePerks();
        this._renderSeatPips();

        const basePos = this.inVehicle ? this.vehicle.position : this.player.position;
        this.spawnComicPopup(basePos, `${victim.name.toUpperCase()} ÖLDÜ! -18 İTİBAR`, '#ef4444');
        this.showToast(
          `TRAJEDİ! Enfekte ${event.name}, temiz kurtulan ${victim.name}'i öldürdü (-18 İtibar) ve araçtan atlayıp saldırıyor!`,
          'warning'
        );
        this.decisionLog.push(`Enfekte ${event.name}, ${victim.name}'i öldürdü (-18 İtibar)!`);
        this._triggerCrewEventSubtitle('crew_murdered', { victimName: victim.name, killerName: event.name });

        const sx = basePos.x + (Math.random() < 0.5 ? -3.2 : 3.2);
        const sz = basePos.z - 2.4;
        this.zombies.spawnHostileInfectedAt(sx, sz, this.world.colliders, basePos, event.name);
        this.sound.playZombieVoice({ intense: true, pitch: 1.12, volumeScale: 1.0 });
        this.particles.spawnBurst(new THREE.Vector3(sx, getTerrainHeight(sx, sz) + 1.0, sz), 0xef4444, 14);

        // Checkpoint soft-lock önleme güvencesi
        this._ensureCheckpointSolvableAfterLoss();
      } else {
        // Araçta başka temiz NPC yoksa doğrudan oyuncuya/araca ağır hasar verir
        this.reputation = Math.max(0, this.reputation - 15);
        this._recomputePerks();
        this._renderSeatPips();
        if (this.inVehicle) {
          this.vehicle.takeDamage(22, false);
        } else {
          this.player.takeDamage(24);
        }
        const basePos = this.inVehicle ? this.vehicle.position : this.player.position;
        const sx = basePos.x + (Math.random() < 0.5 ? -3.2 : 3.2);
        const sz = basePos.z - 2.4;
        this._spawnInfectedNpcHostile(sx, sz, event.name);
        this.showToast(`İHANET! ${event.name} enfekte çıktı, sana saldırıp araçtan fırladı (-15 İtibar)!`, 'warning');
        this.decisionLog.push(`${event.name} araçta enfekte çıkıp saldırdı (-15 İtibar)!`);
      }
    }
  }

  openEncounterChoice(enc) {
    if (this.state !== 'playing' || enc.resolved) return;
    this._clearInput();
    this.state = 'choice';
    this.fpLook?.sync();
    this.activeEncounter = enc;
    this.tutorial?.notify('encounter');
    this._setDialoguePhase('choice', 'talk', true);
    this._enterDialogueFocus(enc.npcWorldPos || enc.pos, true);
    enc._goodwillGifted = false;
    enc._goodwillNote = null;
    this.vehicle.speed *= 0.2;
    this.sound.updateEngine(0, false, false);
    this.sound.setBgmDuck(true);
    this.sound.playAlert();
    if (this.elapsedTime - (enc._lastHelpVoiceAt ?? -999) >= 4.5) {
      if (this.sound.playSurvivorHelp(this._resolveEncounterVoiceGender(enc), { volumeScale: 0.95, force: true })) {
        enc._lastHelpVoiceAt = this.elapsedTime;
      }
    }

    const cfg = enc.cfg;
    const maxSeats = this.vehicle.spec.maxSeats;
    const currentSeats = this.passengers.length;
    const willOverload = currentSeats + cfg.seatsNeeded > maxSeats;
    const vehStatus = this._getEncounterVehicleStatus(enc);

    this.ui.choiceAvatar.innerHTML = icon(cfg.roleIcon, 26);
    this.ui.choiceTitle.textContent = cfg.name;
    if (this.ui.choiceRoleTag) {
      this.ui.choiceRoleTag.textContent = `İDDİA: ${cfg.claimedRole.toUpperCase()}`;
    }
    this.ui.choicePerk.textContent = `Pasif Yetenek İddiası: ${cfg.claimedPerkLabel}`;
    if (this.ui.choiceTemperament) {
      this.ui.choiceTemperament.textContent = `MİZAÇ: ${cfg.temperamentLabel}`;
    }
    if (this.ui.choiceDecideTitle) {
      this.ui.choiceDecideTitle.textContent = cfg.name;
    }
    if (this.ui.choiceDecideSub) {
      this.ui.choiceDecideSub.textContent = `İddia: ${cfg.claimedRole} · Mizaç: ${cfg.temperamentLabel}`;
    }
    this.ui.choiceSeatsBadge.textContent = vehStatus.usable
      ? `Koltuk ${currentSeats}/${maxSeats}`
      : 'ARAÇ YOK';

    if (this.ui.choicePlayerPrompt) {
      this.ui.choicePlayerPrompt.textContent = '';
      this.ui.choicePlayerPrompt.classList.add('hidden');
    }
    if (this.ui.choiceSpeechWrap) {
      this.ui.choiceSpeechWrap.classList.remove('is-suspicious', 'is-goodwill');
    }
    this.ui.choiceStory.textContent = `“${cfg.story}”`;

    if (this.ui.choiceNoVehicleWarn) {
      this.ui.choiceNoVehicleWarn.classList.toggle('hidden', vehStatus.usable);
      if (!vehStatus.usable) {
        this.ui.choiceNoVehicleWarn.innerHTML = `<strong>ARACIN YANINDA DEĞİL:</strong> ${vehStatus.reason}`;
      }
    }
    this.ui.choiceOverloadWarn.classList.toggle('hidden', !vehStatus.usable || !willOverload);

    this._renderEncounterInquiries(enc);
    this._renderEncounterClues(enc);
    this._renderEncounterButtons(enc);
    this.ui.choiceModal.classList.remove('hidden');
  }

  _renderEncounterClues(enc) {
    const qs = enc.cfg.inspectQuestions || [];
    const asked = enc.askedHints || new Set();

    // 1. Live Clue Pills in Phase 1 (Konuşma Anı)
    if (this.ui.choiceClueStrip) {
      this.ui.choiceClueStrip.innerHTML = '';
      qs.forEach((q) => {
        const isAsked = asked.has(q.id);
        const pill = document.createElement('span');
        const stateCls = !isAsked ? 'is-pending' : q.suspicious ? 'is-suspicious' : 'is-clear';
        const stateIcon = !isAsked ? '○' : q.suspicious ? '!' : '✓';
        pill.className = `dlg-clue-pill ${stateCls}`;
        pill.innerHTML = `<span class="dlg-clue-dot">${stateIcon}</span><span>${q.badge || q.id.toUpperCase()}</span>`;
        pill.title = !isAsked
          ? `${q.badge}: Henüz sorulmadı`
          : q.suspicious
            ? `${q.badge}: Şüpheli tepki tespit edildi!`
            : `${q.badge}: Sorgulandı`;
        this.ui.choiceClueStrip.appendChild(pill);
      });
    }

    // 2. Compact Clue & Readiness Summary in Phase 2 (Karar Anı)
    if (this.ui.choiceClueSummary) {
      const askedCount = qs.filter((q) => asked.has(q.id)).length;
      const suspiciousQs = qs.filter((q) => asked.has(q.id) && q.suspicious);
      const chipsHtml = qs
        .map((q) => {
          const isAsked = asked.has(q.id);
          const cls = !isAsked ? 'is-pending' : q.suspicious ? 'is-suspicious' : 'is-clear';
          const verdict = !isAsked ? 'Sorulmadı' : q.suspicious ? 'ŞÜPHELİ!' : 'Tutarlı';
          return `<span class="dlg-summary-chip ${cls}"><strong>${q.badge || q.id}</strong> · ${verdict}</span>`;
        })
        .join('');

      let hintLine = '';
      if (enc._goodwillNote) {
        hintLine = `<div class="dlg-summary-note is-good">${enc._goodwillNote}</div>`;
      } else if (askedCount === 0) {
        hintLine = `<div class="dlg-summary-note">Henüz soru sormadın — karar vermeden önce <strong>Konuşmaya Dön</strong> ile sorgulayabilirsin.</div>`;
      } else if (suspiciousQs.length > 0) {
        hintLine = `<div class="dlg-summary-note is-danger">Dikkat! ${suspiciousQs.map((q) => q.badge).join(' & ')} yanıtında şüpheli ipucu fark edildi.</div>`;
      } else {
        hintLine = `<div class="dlg-summary-note is-clear">${askedCount}/${qs.length} soru soruldu — alınan yanıtlar tutarlı görünüyor.</div>`;
      }

      this.ui.choiceClueSummary.innerHTML = `
        <div class="dlg-summary-head">SORGULAMA ÖZETİ (${askedCount}/${qs.length})</div>
        <div class="dlg-summary-chips">${chipsHtml}</div>
        ${hintLine}
      `;
    }
  }

  _findConflictingPassenger(cfg) {
    return (
      this.passengers.find(
        (p) => p.temperament === cfg.clashesWith || cfg.temperament === p.clashesWith
      ) || null
    );
  }

  _renderEncounterButtons(enc) {
    const cfg = enc.cfg;
    const repOk = this.reputation >= cfg.minRep || !!enc._goodwillGifted;
    const clashP = this._findConflictingPassenger(cfg);
    const maxSeats = this.vehicle.spec.maxSeats;
    const willOverload = this.passengers.length + cfg.seatsNeeded > maxSeats;

    if (this.ui.choiceRepReq) {
      this.ui.choiceRepReq.textContent = `İTİBAR ${cfg.minRep}+`;
      this.ui.choiceRepReq.className = `npc-mood-pill ${repOk ? 'mood-calm' : 'mood-danger'}`;
    }

    // 1. İtibar Reddi Uyarısı
    if (this.ui.choiceRepWarn) {
      if (!repOk) {
        this.ui.choiceRepWarn.textContent = `${cfg.shortName} itibarını düşük buluyor (${this.reputation}/${cfg.minRep}) ve seninle gelmeyi reddediyor! İtibarını yükselt veya iyi niyet hediyesi sun.`;
        this.ui.choiceRepWarn.classList.remove('hidden');
      } else {
        this.ui.choiceRepWarn.classList.add('hidden');
      }
    }

    // 2. Mizaç Çakışması Uyarısı
    if (this.ui.choiceConflictBox) {
      if (repOk && clashP) {
        this.ui.choiceConflictBox.textContent = `EKİP ÇAKIŞMASI! ${cfg.shortName} (${cfg.temperamentLabel}), araçtaki ${clashP.name} (${clashP.temperamentLabel}) ile aynı araçta olmak istemiyor!`;
        this.ui.choiceConflictBox.classList.remove('hidden');
      } else {
        this.ui.choiceConflictBox.classList.add('hidden');
      }
    }

    this.ui.choiceButtons.innerHTML = '';
    const addBtn = (label, sub, badge, tone, onClick, disabled = false, extraCls = '') => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `choice-opt tone-${tone} ${extraCls}`;
      btn.disabled = disabled;
      btn.innerHTML = `
        <div>
          <div class="opt-title">${label}</div>
          <div class="opt-sub">${sub}</div>
        </div>
        <span class="opt-badge">${badge}</span>
      `;
      if (!disabled) btn.addEventListener('click', onClick);
      this.ui.choiceButtons.appendChild(btn);
    };

    const vehStatus = this._getEncounterVehicleStatus(enc);
    if (!vehStatus.usable) {
      addBtn(
        `Arabaya Al & Kurtar — Araç Gerekli`,
        'Araç olmadan kurtarma yapılamaz — önce aracını getir',
        'ARAÇ YOK',
        'bad',
        null,
        true
      );
    } else if (!repOk) {
      addBtn(
        `Arabaya Al — ${cfg.shortName} Reddediyor`,
        `Gerekli İtibar: ${cfg.minRep} (Mevcut: ${this.reputation})`,
        'KİLİTLİ',
        'bad',
        null,
        true
      );
      const canGiftBat = this.inventory.battery > 0;
      const canGiftMed = this.inventory.medkit > 0;
      if (canGiftBat || canGiftMed) {
        const giftType = canGiftBat ? 'battery' : 'medkit';
        const giftName = canGiftBat ? '1 Enerji Hücresi' : '1 Medkit';
        addBtn(
          `İyi Niyet Hediyesi Ver (${giftName})`,
          'Güvenini kazan (+10 İtibar) ve arabaya binmeye ikna et',
          'İKNA ET',
          'good',
          () => {
            this.inventory[giftType] = Math.max(0, this.inventory[giftType] - 1);
            this.reputation += 10;
            enc._goodwillGifted = true;
            enc._goodwillNote = `“Bunu paylaşman sözüne güvenebileceğimi gösterdi kaptan. Gelmeye hazırım.” (+10 İtibar)`;
            this.sound.playPickup();
            if (this.ui.choiceStory) {
              this.ui.choiceStory.textContent = `“Bunu paylaşman sözüne güvenebileceğimi gösterdi kaptan. Gelmeye hazırım.”`;
            }
            if (this.ui.choiceSpeechWrap) {
              this.ui.choiceSpeechWrap.classList.remove('is-suspicious');
              this.ui.choiceSpeechWrap.classList.add('is-goodwill');
            }
            this._renderEncounterClues(enc);
            this._renderEncounterButtons(enc);
          },
          false,
          'c-gift'
        );
      }
    } else if (clashP) {
      // Kullanıcı onayı (A4): 3 seçenekli mizaç çakışması çözümü
      const canPersuade = this.reputation >= 55;
      addBtn(
        `Liderlik & İtibar ile İkna Et (-6 İtibar)`,
        canPersuade
          ? `${cfg.shortName} ve ${clashP.name} arasında barış sağla — buff cezası olmadan al`
          : 'En az 55 İtibar gerekli (yolda zombi devirerek veya kurtararak kazan)',
        'İKNA',
        'good',
        () => this._completeEncounterBoard(enc, { repDelta: -6, hasConflict: false }),
        !canPersuade
      );
      addBtn(
        `${clashP.name}'i Sığınakta Bırak & ${cfg.shortName}'i Al`,
        `${clashP.name} güvenli sığınağa geçer, çakışma olmadan ${cfg.shortName} araca biner`,
        'DEĞİŞTİR',
        'neutral',
        () => this._completeEncounterBoard(enc, { repDelta: -4, swapOutPassenger: clashP, hasConflict: false })
      );
      addBtn(
        `İkisini de Zorla Al (Geçici Buff Cezası)`,
        'Gerginlik sürdüğü sürece pasif ekip buffları yarıya düşer — [B] Telsiz ile barıştırılabilir',
        'RİSKLİ',
        'bad',
        () => this._completeEncounterBoard(enc, { repDelta: +6, hasConflict: true })
      );
    } else {
      addBtn(
        `Arabaya Al & Kurtar (+12 İtibar)`,
        `${cfg.claimedRole}: ${cfg.claimedPerkLabel}${willOverload ? ' · Aşırı yük (-hız)' : ''}`,
        'KURTAR',
        'good',
        () => this._completeEncounterBoard(enc, { repDelta: 12, hasConflict: false })
      );
    }

    // Enfekte Deşifre / Kovma seçeneği
    const healthAsked = enc.askedHints && enc.askedHints.has('health');
    addBtn(
      healthAsked ? 'Enfekte Şüphesi — Deşifre Et & Uzaklaştır' : 'Şüpheli Bul — Arabaya Alma & Kov',
      'Eğer gerçekten enfekteyse hemen saldırıya geçer ama ekibini korursun (+8 İtibar)',
      'DEŞİFRE',
      'bad',
      () => this._rejectOrExposeEncounter(enc, true),
      false,
      'c-expose'
    );

    // Geride Bırak / Yola Devam
    addBtn(
      'Almadan Yola Devam Et (-4 İtibar)',
      'Burada bırakıp geç — eğer enfekteyse peşinden saldırabilir!',
      'GEÇ',
      'neutral',
      () => this._rejectOrExposeEncounter(enc, false)
    );

    if (!vehStatus.usable) {
      addBtn(
        'Aracı Getirmek İçin Geri Dön',
        'Seçimi ertele — aracını yanına sürüp tekrar gel',
        'ERTELE',
        'warn',
        () => {
          enc._reopenCooldownUntil = this.elapsedTime + 6.5;
          this._closeEncounterModal();
          this.showToast('Önce aracını kurtarma noktasının yanına getir.', 'car');
        }
      );
    }
  }

  _completeEncounterBoard(enc, { repDelta = 12, swapOutPassenger = null, hasConflict = false }) {
    const cfg = enc.cfg;
    if (!this._getEncounterVehicleStatus(enc).usable) {
      this.showToast('Yakınında kullanılabilir aracın olmadan kimseyi kurtaramazsın!', 'horde');
      return;
    }

    if (swapOutPassenger) {
      const idx = this.passengers.findIndex((p) => p.npcId === swapOutPassenger.npcId);
      if (idx !== -1) this.passengers.splice(idx, 1);
      this.vehicle.removePassengerVisual(swapOutPassenger.npcId);
      this.npcAI.unregisterCrewNpc(swapOutPassenger.npcId);
      this.decisionLog.push(`${swapOutPassenger.name} yerine ${cfg.name} alındı.`);
    }

    this.reputation = Math.max(0, this.reputation + repDelta);

    this.passengers.push({
      npcId: cfg.npcId,
      name: cfg.shortName || cfg.firstName,
      firstName: cfg.firstName || cfg.shortName,
      fullName: cfg.name,
      roleIcon: cfg.roleIcon,
      roleKey: cfg.roleKey,
      claimedRole: cfg.claimedRole || cfg.role,
      claimedRoleId: cfg.claimedRoleId,
      actualRoleId: cfg.actualRoleId,
      perk: cfg.actualPerk,
      actualPerk: cfg.actualPerk,
      claimedPerk: cfg.claimedPerk,
      perkLabel: cfg.claimedPerkLabel,
      isBluffer: cfg.isBluffer,
      isInfected: cfg.isInfected,
      temperament: cfg.temperament,
      temperamentLabel: cfg.temperamentLabel,
      clashesWith: cfg.clashesWith,
      hasConflict,
      coatColor: cfg.coatColor,
      hatColor: cfg.hatColor,
      voiceGender: cfg.voiceGender,
      phenotype: cfg.phenotype || null,
    });

    this.npcAI.registerCrewNpc(cfg, { hasConflict });
    this.vehicle.addPassengerVisual(cfg.coatColor, cfg.hatColor, cfg.roleKey, cfg.npcId, cfg.phenotype || null, !!cfg.isInfected);
    this._recomputePerks();

    this.sound.playRescue();
    this.particles.spawnBurst(this.vehicle.position, 0x4ade80, 10);
    this.spawnComicPopup(enc.pos, repDelta >= 0 ? `+${repDelta} İTİBAR` : `${repDelta} İTİBAR`, '#a7de63');
    this.showToast(
      hasConflict
        ? `${cfg.name} bindi ama ekipte gerginlik var! [B] Telsiz ile aralarını bul.`
        : `${cfg.name} (${cfg.claimedRole}) ekibe katıldı!`,
      cfg.roleIcon
    );
    this.decisionLog.push(
      `${cfg.name} (${cfg.claimedRole}) arabaya alındı${hasConflict ? ' (ekip çakışması)' : ''}.`
    );

    this.survivors.resolveEncounter(enc, true);
    this._renderSeatPips(1);
    this._closeEncounterModal();
    if (repDelta) {
      if (repDelta > 0) {
        this._flyWorldGainToHud(enc.pos, this.ui.repPlate, {
          color: '#a7de63',
          glow: 'rgba(167,222,99,0.8)',
          count: Math.min(3, Math.max(1, Math.round(repDelta / 10))),
          onArrive: () => this._pulseReputation(repDelta),
        });
      } else {
        this._pulseReputation(repDelta);
      }
    }
  }

  _rejectOrExposeEncounter(enc, exposed) {
    const cfg = enc.cfg;
    // Enfekte ise sığınaktaki figürü gizle ki saldırgan zombiyle üst üste çift kopya görünmesin!
    this.survivors.resolveEncounter(enc, !!cfg.isInfected, cfg.isInfected ? 'infected_rejected' : 'left');
    this._closeEncounterModal();

    if (cfg.isInfected) {
      // A2: Arabaya almadığımızda enfekte kurtulan hemen saldırıya geçer!
      this.reputation += exposed ? 8 : 2;
      this.showToast(
        exposed
          ? `Doğru tespit! ${cfg.name} enfekte çıktı ve saldırıya geçiyor! (+8 İtibar)`
          : `${cfg.name} enfekteydi! Onu almayınca çıldırıp saldırdı!`,
        'warning'
      );
      this.decisionLog.push(`${cfg.name} enfekte olarak deşifre edildi ve saldırdı.`);
      this._spawnInfectedNpcHostile(enc.pos.x, enc.pos.z, cfg.name);
    } else {
      const repLoss = exposed ? -6 : -4;
      this.reputation = Math.max(0, this.reputation + repLoss);
      this.sound.playNegativeChoice();
      this.spawnComicPopup(enc.pos, `${repLoss} İTİBAR`, '#f28b7c');
      this.showToast(
        exposed
          ? `${cfg.name} temizdi! Yanlış suçlama yüzünden itibar kaybettin (${repLoss}).`
          : `${cfg.name} sığınakta bırakıldı (${repLoss} İtibar).`,
        'horde'
      );
      this.decisionLog.push(`${cfg.name} alınmadı (${repLoss} İtibar).`);
    }
  }

  _closeEncounterModal() {
    this.activeEncounter = null;
    this.ui.choiceModal.classList.add('hidden');
    this._exitDialogueFocus(true);
    this.sound.stopSurvivorHelp();
    this.sound.setBgmDuck(false);
    this.cameraRig.initialized = false;
    this.state = 'playing';
  }

  _buildNpcContext() {
    const focusPos = this.inVehicle ? this.vehicle.position : this.player.position;
    const distToGoal = Math.max(0, Math.round(focusPos.z - WORLD.GOAL_Z));
    const hordeGap = Math.max(0, Math.round(this.hordeZ - focusPos.z));
    const nextOp = this.traders ? this.traders.getNextOutpostAhead(focusPos.z) : null;
    const nextTraderDist = nextOp ? Math.max(0, Math.round(focusPos.z - nextOp.pos.z)) : null;
    const nearTraderOutpost = this.traders ? this.traders.findNearbyOutpost(focusPos, 48) : null;
    return {
      focusZ: focusPos.z,
      distToGoal,
      hordeGap,
      hullPct: Math.round((this.vehicle.hull / this.vehicle.maxHull) * 100),
      batteryPct: Math.round((this.vehicle.battery / this.vehicle.maxBattery) * 100),
      nitroPct: Math.round(this.vehicle.nitro),
      health: Math.round(this.player.health),
      comboCount: this.vehicle.comboCount,
      nitroActive: this.vehicle.nitroActive,
      vehicleBroken: this.vehicle.broken,
      vehicleFlipped: this.vehicle.isFlipped,
      vehicleOnFire: VEHICLE_FIRE_ENABLED && this.vehicle.onFire,
      vehicleName: this.vehicle.spec.name,
      bridgeLowered: this.bridge ? this.bridge.isLowered : false,
      bridgeNearRaised: this.bridge ? !this.bridge.isLowered && Math.abs(focusPos.z - RIVER_CONFIG.Z) < 55 : false,
      zoneId: this.currentZoneId,
      runTime: this.runTime,
      reputation: this.reputation,
      passengers: this.passengers,
      inventory: this.inventory,
      ownedUpgradeCount: this.ownedUpgrades.size,
      nextTraderDist,
      nearTraderOutpost,
    };
  }

  _renderEncounterInquiries(enc) {
    if (!this.ui.choiceInquiryBox) return;
    const qs = enc.cfg.inspectQuestions || [];
    if (qs.length === 0) {
      this.ui.choiceInquiryBox.classList.add('hidden');
      return;
    }
    this.ui.choiceInquiryBox.classList.remove('hidden');
    this.ui.choiceInquiryBtns.innerHTML = '';

    const shortTitles = {
      health: 'Sağlık & Isırık Sor',
      skill: 'Mesleğini Test Et',
      motive: 'Ekip Uyumunu Sor',
    };

    qs.forEach((q) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      const isAsked = enc.askedHints && enc.askedHints.has(q.id);
      btn.className = `dlg-topic-btn ${isAsked ? (q.suspicious ? 'is-asked is-suspicious' : 'is-asked') : ''}`;
      btn.title = q.label;
      btn.innerHTML = `
        <span class="dlg-topic-badge">${q.badge || 'SORU'}</span>
        <span class="dlg-topic-text">${shortTitles[q.id] || q.label}</span>
      `;
      btn.addEventListener('click', () => {
        if (enc.askedHints) enc.askedHints.add(q.id);
        this.sound.playNpcBlip(enc.cfg.voiceGender === 'female' ? 540 : 370);
        if (this.ui.choicePlayerPrompt) {
          this.ui.choicePlayerPrompt.textContent = `SEN: ${q.label}`;
          this.ui.choicePlayerPrompt.classList.remove('hidden');
        }
        if (this.ui.choiceStory) {
          this.ui.choiceStory.textContent = q.reply;
        }
        if (this.ui.choiceSpeechWrap) {
          this.ui.choiceSpeechWrap.classList.remove('is-goodwill');
          this.ui.choiceSpeechWrap.classList.toggle('is-suspicious', !!q.suspicious);
        }
        this._renderEncounterInquiries(enc);
        this._renderEncounterClues(enc);
        this._renderEncounterButtons(enc);
      });
      this.ui.choiceInquiryBtns.appendChild(btn);
    });
  }

  _showNpcChatter(chatter) {
    if (!this.ui.npcChatterBox || !chatter) return;
    const moodMeta = this.npcAI.getMoodMeta(chatter.mood);
    this._activeChatterNpcId = chatter.npcId;
    this.chatterHideTimer = 5.4;
    this.sound.playNpcBlip(chatter.voicePitch);
    this.vehicle.setPassengerSpeaking(chatter.npcId, 3.4);

    this.ui.npcChatterBox.className = `npc-chatter-box mood-${moodMeta.tone}`;
    this.ui.npcChatterBox.innerHTML = `
      <div class="npc-chatter-ico">${icon(chatter.roleIcon, 17)}</div>
      <div class="npc-chatter-body">
        <div class="npc-chatter-head">
          <span class="npc-chatter-name">${chatter.name}</span>
          <span class="npc-id-chip">NPC</span>
          <span class="npc-mood-pill mood-${moodMeta.tone}">${chatter.moodLabel}</span>
        </div>
        <div class="npc-chatter-text">“${chatter.text}”</div>
        <div class="npc-chatter-hint">[B] veya tıkla — Telsizden yanıtla</div>
      </div>
    `;
  }

  openCrewChat(preferredNpcId = null) {
    if (this.state !== 'playing') return;
    if (this.passengers.length === 0) {
      this.showToast('Telsizde kimse yok — önce yoldaki kazazedeleri kurtar!', 'chat');
      return;
    }
    this.sound.unlock();
    this._clearInput();
    this.state = 'crewChat';
    this._setDialoguePhase('crewChat', 'talk', true);
    this._enterDialogueFocus(this.vehicle.position, false);
    this.vehicle.speed *= 0.25;
    this.sound.updateEngine(0, false, false);
    this.sound.setBgmDuck(true);

    const validIds = this.passengers.map((p) => p.npcId).filter((id) => this.npcAI.getProfile(id));
    this.activeCrewNpcId =
      preferredNpcId && validIds.includes(preferredNpcId)
        ? preferredNpcId
        : this.activeCrewNpcId && validIds.includes(this.activeCrewNpcId)
          ? this.activeCrewNpcId
          : validIds[0];
    this.activeCrewSubmenu = null;

    if (this.ui.crewPlayerPrompt) {
      this.ui.crewPlayerPrompt.textContent = '';
      this.ui.crewPlayerPrompt.classList.add('hidden');
    }

    const prof = this.npcAI.getProfile(this.activeCrewNpcId);
    if (prof) {
      this.sound.playNpcBlip(prof.voicePitch);
      this._renderCrewChat(`“${prof.greeting}”`);
    }
    if (this.ui.npcChatterBox) this.ui.npcChatterBox.classList.add('hidden');
    this.ui.crewChatModal.classList.remove('hidden');
  }

  closeCrewChat() {
    if (this.state !== 'crewChat') return;
    this.ui.crewChatModal.classList.add('hidden');
    this._exitDialogueFocus(true);
    this.sound.setBgmDuck(false);
    this.cameraRig.initialized = false;
    this.state = 'playing';
  }

  _renderCrewChat(replyText = null) {
    const npcId = this.activeCrewNpcId;
    const prof = this.npcAI.getProfile(npcId);
    if (!prof) return;
    const st = this.npcAI.getState(npcId);
    const moodMeta = this.npcAI.getMoodMeta(st.mood);
    const ctx = this._buildNpcContext();

    this.ui.crewChatAvatar.innerHTML = icon(prof.roleIcon, 26);
    this.ui.crewChatName.textContent = prof.name;
    this.ui.crewChatTrait.textContent = `${prof.role} · ${prof.trait}`;
    this.ui.crewChatMood.textContent = moodMeta.label;
    this.ui.crewChatMood.className = `npc-mood-pill mood-${moodMeta.tone}`;
    this.ui.crewChatTrustBar.style.width = `${st.trust}%`;
    this.ui.crewChatTrustVal.textContent = `${st.trust}%`;
    if (replyText) this.ui.crewChatBubble.textContent = replyText;

    if (this.ui.crewDecideName) this.ui.crewDecideName.textContent = prof.name;
    if (this.ui.crewDecideSub) {
      this.ui.crewDecideSub.textContent = `${prof.role} · ${prof.trait} · Güven %${st.trust}`;
    }

    const hasUrgentAction = !!(st.infectionWarned || st.hasConflict || this.npcAI.hasActiveConflict());
    if (this.ui.crewDecideAlertDot) {
      this.ui.crewDecideAlertDot.classList.toggle('hidden', !hasUrgentAction);
    }
    if (this.ui.crewGoDecideLabel) {
      this.ui.crewGoDecideLabel.textContent = st.infectionWarned
        ? 'ACİL MÜDAHALE'
        : hasUrgentAction
          ? 'ARABUL & DESTEK'
          : 'KARAR & DESTEK';
    }
    if (this.ui.btnCrewGoDecide) {
      this.ui.btnCrewGoDecide.classList.toggle('is-urgent', !!st.infectionWarned);
    }
    if (this.ui.crewDecideAlert) {
      if (st.infectionWarned) {
        this.ui.crewDecideAlert.textContent = `UYARI: ${prof.shortName} şüpheli şekilde öksürüyor! Ekibi riske atmadan araçtan indirmeyi düşünebilirsin.`;
        this.ui.crewDecideAlert.classList.remove('hidden');
      } else if (st.hasConflict || this.npcAI.hasActiveConflict()) {
        this.ui.crewDecideAlert.textContent = `EKİP GERGİNLİĞİ: Arabuluculuk yapmazsan ekip pasif yetenekleri düşük verimle çalışır.`;
        this.ui.crewDecideAlert.classList.remove('hidden');
      } else {
        this.ui.crewDecideAlert.classList.add('hidden');
      }
    }

    // Sync crew switcher tabs in BOTH Talk and Decide views
    const renderTabsInto = (container) => {
      if (!container) return;
      container.innerHTML = '';
      this.passengers.forEach((p) => {
        if (!this.npcAI.getProfile(p.npcId)) return;
        const pSt = this.npcAI.getState(p.npcId);
        const tab = document.createElement('button');
        tab.type = 'button';
        tab.className = `crew-tab ${p.npcId === npcId ? 'active' : ''} ${pSt?.infectionWarned ? 'is-alert' : ''}`;
        tab.innerHTML = `${icon(p.roleIcon, 13)}<span>${p.name}</span>${pSt?.infectionWarned ? '<span class="crew-tab-dot">!</span>' : ''}`;
        tab.addEventListener('click', () => {
          this.activeCrewNpcId = p.npcId;
          this.activeCrewSubmenu = null;
          if (this.ui.crewPlayerPrompt) {
            this.ui.crewPlayerPrompt.textContent = '';
            this.ui.crewPlayerPrompt.classList.add('hidden');
          }
          const nextProf = this.npcAI.getProfile(p.npcId);
          this.sound.playNpcBlip(nextProf.voicePitch);
          this.vehicle.setPassengerSpeaking(p.npcId, 3.0);
          this._renderCrewChat(`“${nextProf.greeting}”`);
        });
        container.appendChild(tab);
      });
    };
    renderTabsInto(this.ui.crewChatTabs);
    renderTabsInto(this.ui.crewDecideTabs);

    const talkMenu = this.npcAI.getCrewChatMenu(npcId, ctx, this.activeCrewSubmenu);
    const rootMenu = this.activeCrewSubmenu ? this.npcAI.getCrewChatMenu(npcId, ctx, null) : talkMenu;
    this.ui.crewChatOptions.innerHTML = '';
    if (this.ui.crewChatActionOptions) this.ui.crewChatActionOptions.innerHTML = '';
    if (!talkMenu || !rootMenu) return;

    const ACTION_IDS = new Set(['resolve_conflict', 'support', 'eject_suspect']);

    // 1. Konuşma Konuları (Talk Phase — pure conversation & reporting)
    const talkOpts = talkMenu.options.filter((opt) => !ACTION_IDS.has(opt.id));
    if (this.ui.crewTopicLabel) {
      this.ui.crewTopicLabel.textContent =
        this.activeCrewSubmenu === 'story' ? 'YANITINI SEÇ' : 'KONUŞMA KONULARI';
    }
    talkOpts.forEach((opt) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `dlg-topic-btn tone-${opt.tone || 'good'}`;
      if (opt.disabled) btn.disabled = true;
      btn.title = opt.sub || opt.label;
      btn.innerHTML = `
        <span class="dlg-topic-badge">${opt.badge}</span>
        <span class="dlg-topic-text">${opt.label}</span>
      `;
      btn.addEventListener('click', () => {
        const res = this.npcAI.handleCrewChatAction(npcId, opt.id, this._buildNpcContext());
        if (!res) return;
        this.sound.playNpcBlip(res.voicePitch);
        this.vehicle.setPassengerSpeaking(npcId, 3.0);
        this.activeCrewSubmenu = res.submenu;
        if (this.ui.crewPlayerPrompt) {
          this.ui.crewPlayerPrompt.textContent = `SEN: ${opt.label}`;
          this.ui.crewPlayerPrompt.classList.remove('hidden');
        }
        this._renderCrewChat(`“${res.reply}”`);
      });
      this.ui.crewChatOptions.appendChild(btn);
    });

    // 2. Karar & Saha Desteği (Decide Phase — tactical actions & ejection)
    if (this.ui.crewChatActionOptions) {
      const actionOpts = rootMenu.options.filter((opt) => ACTION_IDS.has(opt.id));
      actionOpts.forEach((opt) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `choice-opt tone-${opt.tone || 'good'}`;
        if (opt.disabled) btn.disabled = true;
        btn.innerHTML = `
          <div>
            <div class="opt-title">${opt.label}</div>
            ${opt.sub ? `<div class="opt-sub">${opt.sub}</div>` : ''}
          </div>
          <span class="opt-badge">${opt.badge}</span>
        `;
        btn.addEventListener('click', () => {
          const res = this.npcAI.handleCrewChatAction(npcId, opt.id, this._buildNpcContext());
          if (!res) return;
          this.sound.playNpcBlip(res.voicePitch);
          this.vehicle.setPassengerSpeaking(npcId, 3.0);
          this.activeCrewSubmenu = null;
          if (res.effect && res.effect.ejectPassengerId) {
            this._ejectPassengerFromCrewChat(res.effect.ejectPassengerId);
            return;
          }
          if (res.effect) {
            this._applyCrewSupportEffect(prof, res.effect);
          }
          this._renderCrewChat(`“${res.reply}”`);
        });
        this.ui.crewChatActionOptions.appendChild(btn);
      });
    }
  }

  _applyCrewSupportEffect(prof, fx) {
    if (fx.hull) this.vehicle.repair(fx.hull);
    if (fx.battery) this.vehicle.battery = Math.min(this.vehicle.maxBattery, this.vehicle.battery + fx.battery);
    if (fx.health) this.player.health = Math.min(this.player.maxHealth || PLAYER.MAX_HEALTH, this.player.health + fx.health);
    if (fx.fullStamina) this.player.stamina = PLAYER.MAX_STAMINA;
    if (fx.nitro) this.vehicle.nitro = Math.min(VEHICLE.MAX_NITRO, this.vehicle.nitro + fx.nitro);
    if (fx.parts) this.inventory.parts += fx.parts;
    if (fx.bottles) this.player.bottleAmmo = Math.min(BOTTLE.MAX_AMMO, this.player.bottleAmmo + fx.bottles);
    if (fx.rep) this.reputation += fx.rep;
    if (fx.extinguishFire && this.vehicle.onFire) {
      this.vehicle.extinguishFire(100);
    }
    if (fx.resolveConflict || fx.clearConflict) {
      this.passengers.forEach((p) => {
        p.hasConflict = false;
      });
      this._recomputePerks();
      this.showToast('Ekip içi gerginlik çözüldü! Pasif bufflar tekrar %100 aktif.', 'check');
    } else {
      this.showToast(`${prof.shortName} saha desteği sağladı!`, prof.roleIcon);
    }
    this.sound.playUseItem();
    this.particles.spawnBurst(this.vehicle.position, 0x4ade80, 9);
    this._updateHUD(this.inVehicle ? this.vehicle.position : this.player.position);
  }

  // =========================================================================
  // HURDACI KAYA — TRADER NPC HUB (Bounded Chat + Upgrade Purchase + Barter)
  // =========================================================================

  _setTraderReaction(text, showInShop = false) {
    if (this.ui.traderDialogue) this.ui.traderDialogue.textContent = text;
    if (this.ui.traderShopQuote) {
      if (showInShop && text) {
        this.ui.traderShopQuote.textContent = text;
        this.ui.traderShopQuote.classList.remove('hidden');
      } else if (!showInShop) {
        this.ui.traderShopQuote.classList.add('hidden');
      }
    }
  }

  openTraderModal(outpost) {
    if (this.state !== 'playing' || !outpost) return;
    this.sound.unlock();
    this._clearInput();
    this.state = 'trader';
    this.activeTraderOutpost = outpost;
    this._setDialoguePhase('trader', 'talk', true);
    this._enterDialogueFocus(outpost.pos, true);
    this.vehicle.speed = 0;
    this.sound.updateEngine(0, false, false);
    this.sound.setBgmDuck(true);
    this.sound.playNpcBlip(310);

    const ctx = this._buildNpcContext();
    const greeting = this.npcAI.getTraderGreeting(outpost, ctx);
    outpost.visited = true;

    this.ui.traderTitle.textContent = TRADER_NPC.name;
    this.ui.traderSubtitle.textContent = `${outpost.cfg.label} · Malzeme Ver, Aracı Güçlendir`;
    if (this.ui.traderShopNote) {
      this.ui.traderShopNote.textContent = `${outpost.cfg.label} · Parça tak veya malzeme takas et`;
    }
    if (this.ui.traderPlayerPrompt) {
      this.ui.traderPlayerPrompt.textContent = '';
      this.ui.traderPlayerPrompt.classList.add('hidden');
    }
    this._setTraderReaction(greeting, false);
    if (this.ui.npcChatterBox) this.ui.npcChatterBox.classList.add('hidden');

    this._renderTraderModal();
    this.ui.traderModal.classList.remove('hidden');
  }

  closeTraderModal() {
    if (this.state !== 'trader') return;
    this.ui.traderModal.classList.add('hidden');
    this.activeTraderOutpost = null;
    this._exitDialogueFocus(true);
    this.sound.setBgmDuck(false);
    this.cameraRig.initialized = false;
    this.state = 'playing';
  }

  _getEffectiveUpgradeCost(upgrade) {
    const base = { ...(upgrade.cost || {}) };
    const hasDiscount = this.npcAI.traderState.discountAvailable;
    if (hasDiscount && base.parts && base.parts > 1) {
      base.parts -= 1;
    }
    return base;
  }

  _canAffordCost(cost) {
    if (cost.parts && this.inventory.parts < cost.parts) return false;
    if (cost.scrap && this.inventory.scrap < cost.scrap) return false;
    if (cost.battery && this.inventory.battery < cost.battery) return false;
    if (cost.medkit && this.inventory.medkit < cost.medkit) return false;
    return true;
  }

  _spendCost(cost) {
    if (cost.parts) this.inventory.parts -= cost.parts;
    if (cost.scrap) this.inventory.scrap -= cost.scrap;
    if (cost.battery) this.inventory.battery -= cost.battery;
    if (cost.medkit) this.inventory.medkit -= cost.medkit;
  }

  _renderTraderModal() {
    const outpost = this.activeTraderOutpost;
    if (!outpost) return;
    const ctx = this._buildNpcContext();
    const tState = this.npcAI.traderState;
    const moodMeta = this.npcAI.getMoodMeta(tState.mood);

    this.ui.traderMood.textContent = moodMeta.label;
    this.ui.traderMood.className = `npc-mood-pill mood-${moodMeta.tone}`;

    this.ui.traderWallet.innerHTML = `
      <span class="wallet-pill" title="Hurda Parça">${icon('parts', 13)}<span>${this.inventory.parts}</span></span>
      <span class="wallet-pill" title="Tamir Kiti">${icon('scrap', 13)}<span>${this.inventory.scrap}</span></span>
      <span class="wallet-pill" title="Enerji">${icon('battery', 13)}<span>${this.inventory.battery}</span></span>
      <span class="wallet-pill" title="Medkit">${icon('medkit', 13)}<span>${this.inventory.medkit}</span></span>
      ${tState.discountAvailable ? '<span class="wallet-discount">-1 HURDA</span>' : ''}
    `;

    if (this.ui.traderDiscountDot) {
      this.ui.traderDiscountDot.classList.toggle('hidden', !tState.discountAvailable);
    }

    // Phase 1: Bounded Trader NPC Chat & Haggling (compact topic chips)
    const chatOpts = this.npcAI.getTraderChatOptions(outpost, ctx);
    const shortLabels = {
      haggle: 'İndirim Pazarlığı Yap',
      intel: 'İlerideki Tehlikeleri Sor',
      tips: 'Hurda & İtibar Tüyosu',
      crew_comment: 'Araç & Ekip Yorumu',
    };
    this.ui.traderChatOptions.innerHTML = '';
    chatOpts.forEach((opt) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `dlg-topic-btn tone-${opt.tone || 'good'}`;
      if (opt.disabled) btn.disabled = true;
      btn.title = `${opt.label} — ${opt.sub}`;
      btn.innerHTML = `
        <span class="dlg-topic-badge">${opt.badge}</span>
        <span class="dlg-topic-text">${shortLabels[opt.id] || opt.label}</span>
      `;
      btn.addEventListener('click', () => {
        const res = this.npcAI.handleTraderChat(outpost, opt.id, this._buildNpcContext());
        if (!res) return;
        this.sound.playNpcBlip(res.voicePitch);
        if (this.ui.traderPlayerPrompt) {
          this.ui.traderPlayerPrompt.textContent = `SEN: ${opt.label}`;
          this.ui.traderPlayerPrompt.classList.remove('hidden');
        }
        this._setTraderReaction(res.reply, false);
        if (res.discountGranted) {
          this.sound.playPickup();
          this.showToast("Hurdacı Kaya'dan -1 Hurda Parça indirimi kazandın!", 'trader');
        }
        this._renderTraderModal();
      });
      this.ui.traderChatOptions.appendChild(btn);
    });

    // Right column: Subtabs (Upgrades vs Material Barter)
    this.ui.btnTraderTabUpgrades.classList.toggle('active', this.traderTab === 'upgrades');
    this.ui.btnTraderTabBarter.classList.toggle('active', this.traderTab === 'barter');
    this.ui.traderShopList.innerHTML = '';

    if (this.traderTab === 'upgrades') {
      const sorted = [...VEHICLE_UPGRADES].sort((a, b) => (a.tier || 1) - (b.tier || 1));
      sorted.forEach((u) => {
        const owned = this.ownedUpgrades.has(u.id);
        const effCost = this._getEffectiveUpgradeCost(u);
        const affordable = !owned && this._canAffordCost(effCost);
        const discounted = !owned && tState.discountAvailable && (u.cost?.parts || 0) > 1;

        const costChips = [];
        if (effCost.parts) {
          const miss = this.inventory.parts < effCost.parts;
          costChips.push(
            `<span class="cost-chip ${miss ? 'is-missing' : discounted ? 'is-discount' : ''}">${icon('parts', 11)} ${effCost.parts} Hurda</span>`
          );
        }
        if (effCost.scrap) {
          const miss = this.inventory.scrap < effCost.scrap;
          costChips.push(`<span class="cost-chip ${miss ? 'is-missing' : ''}">${icon('scrap', 11)} ${effCost.scrap} Tamir</span>`);
        }
        if (effCost.battery) {
          const miss = this.inventory.battery < effCost.battery;
          costChips.push(`<span class="cost-chip ${miss ? 'is-missing' : ''}">${icon('battery', 11)} ${effCost.battery} Enerji</span>`);
        }
        if (effCost.medkit) {
          const miss = this.inventory.medkit < effCost.medkit;
          costChips.push(`<span class="cost-chip ${miss ? 'is-missing' : ''}">${icon('medkit', 11)} ${effCost.medkit} Medkit</span>`);
        }

        const card = document.createElement('div');
        card.className = `shop-card ${owned ? 'is-owned' : ''}`;
        card.innerHTML = `
          <div class="shop-card-left">
            <span class="shop-ico">${icon(owned ? 'check' : u.icon, 16)}</span>
            <div>
              <div class="shop-title-row">
                <span class="shop-name">${u.name}</span>
                <span class="tier-tag">SEVİYE ${u.tier || 1}</span>
              </div>
              <div class="shop-desc">${u.desc}</div>
              <div class="shop-costs">${owned ? '<span class="cost-chip is-discount">ARACA TAKILI</span>' : costChips.join('')}</div>
            </div>
          </div>
          <button type="button" class="shop-buy-btn ${owned ? 'is-owned-btn' : ''}" ${owned || !affordable ? 'disabled' : ''}>
            ${owned ? 'ALINDI' : 'SATIN AL'}
          </button>
        `;
        const buyBtn = card.querySelector('.shop-buy-btn');
        if (!owned) {
          buyBtn.addEventListener('click', () => this._buyUpgradeFromTrader(u));
        }
        this.ui.traderShopList.appendChild(card);
      });
    } else {
      const barterOffers = [
        {
          id: 'tuneup',
          iconName: 'wrench',
          title: 'Hızlı Saha Bakımı (+40 Gövde & +30 Batarya)',
          desc: 'Kaya aracını hemen onarır ve takviye şarj verir.',
          cost: ECONOMY.FIELD_TUNEUP_COST,
          btnLabel: 'BAKIM YAP',
          disabledReason:
            this.vehicle.hull >= this.vehicle.maxHull - 1 && this.vehicle.battery >= this.vehicle.maxBattery - 1
              ? 'ARAÇ SAĞLAM'
              : null,
          apply: () => {
            this.vehicle.repair(40);
            this.vehicle.battery = Math.min(this.vehicle.maxBattery, this.vehicle.battery + 30);
            this._setTraderReaction('“İki somun, bir takviye akü — araç kendine geldi evlat!”', true);
          },
        },
        {
          id: 'sell_medkit',
          iconName: 'parts',
          title: `1 Medkit Ver → +${ECONOMY.SELL_TO_PARTS.medkit} Hurda Parça Al`,
          desc: 'Fazla Medkit\'ini parça kredisine dönüştür.',
          cost: { medkit: 1 },
          btnLabel: 'TAKAS ET',
          apply: () => {
            this.inventory.parts += ECONOMY.SELL_TO_PARTS.medkit;
            this._setTraderReaction('“Medkit vadide altın değerinde! Buyur iki sağlam hurda parçan.”', true);
          },
        },
        {
          id: 'sell_battery',
          iconName: 'parts',
          title: `1 Enerji Hücresi Ver → +${ECONOMY.SELL_TO_PARTS.battery} Hurda Parça Al`,
          desc: 'Yedek enerji hücreni Hurda Parça ile takas et.',
          cost: { battery: 1 },
          btnLabel: 'TAKAS ET',
          apply: () => {
            this.inventory.parts += ECONOMY.SELL_TO_PARTS.battery;
            this._setTraderReaction('“Taze lityum hücresi! Karşılığında +2 Hurda Parça senin.”', true);
          },
        },
        {
          id: 'sell_scrap',
          iconName: 'parts',
          title: `1 Tamir Kiti Ver → +${ECONOMY.SELL_TO_PARTS.scrap} Hurda Parça Al`,
          desc: 'Fazla Tamir Kitini modifiye parçasına çevir.',
          cost: { scrap: 1 },
          btnLabel: 'TAKAS ET',
          apply: () => {
            this.inventory.parts += ECONOMY.SELL_TO_PARTS.scrap;
            this._setTraderReaction('“Bu alet seti işime yarar, karşılığında +2 Hurda Parça verdim gitti.”', true);
          },
        },
        {
          id: 'buy_scrap',
          iconName: 'scrap',
          title: `${ECONOMY.BUY_SUPPLY_PARTS_COST.scrap} Hurda Parça Ver → +1 Tamir Kiti`,
          desc: 'Acil durumlar için çantana Tamir Kiti ekle.',
          cost: { parts: ECONOMY.BUY_SUPPLY_PARTS_COST.scrap },
          btnLabel: 'AL',
          apply: () => {
            this.inventory.scrap += 1;
            this._setTraderReaction('“Sağlam bir tamir kiti hazırladım, yolda bozulursan [2] ile basarsın.”', true);
          },
        },
        {
          id: 'buy_battery',
          iconName: 'battery',
          title: `${ECONOMY.BUY_SUPPLY_PARTS_COST.battery} Hurda Parça Ver → +1 Enerji Hücresi`,
          desc: 'Bataryan kritikse yedek Enerji Hücresi al.',
          cost: { parts: ECONOMY.BUY_SUPPLY_PARTS_COST.battery },
          btnLabel: 'AL',
          apply: () => {
            this.inventory.battery += 1;
            this._setTraderReaction('“Tam dolu 2035 hücresi! [1] tuşuna basınca anında şarj eder.”', true);
          },
        },
        {
          id: 'buy_medkit',
          iconName: 'medkit',
          title: `${ECONOMY.BUY_SUPPLY_PARTS_COST.medkit} Hurda Parça Ver → +1 Medkit`,
          desc: 'Yaya çatışmalar için Medkit stokla.',
          cost: { parts: ECONOMY.BUY_SUPPLY_PARTS_COST.medkit },
          btnLabel: 'AL',
          apply: () => {
            this.inventory.medkit += 1;
            this._setTraderReaction('“İlk yardım çantan hazır evlat, kendine dikkat et.”', true);
          },
        },
      ];

      barterOffers.forEach((offer) => {
        const affordable = !offer.disabledReason && this._canAffordCost(offer.cost);
        const card = document.createElement('div');
        card.className = 'shop-card';
        card.innerHTML = `
          <div class="shop-card-left">
            <span class="shop-ico">${icon(offer.iconName, 16)}</span>
            <div>
              <div class="shop-name">${offer.title}</div>
              <div class="shop-desc">${offer.desc}</div>
            </div>
          </div>
          <button type="button" class="shop-buy-btn" ${affordable ? '' : 'disabled'}>
            ${offer.disabledReason || offer.btnLabel}
          </button>
        `;
        card.querySelector('.shop-buy-btn').addEventListener('click', () => {
          if (!this._canAffordCost(offer.cost)) return;
          this._spendCost(offer.cost);
          offer.apply();
          this.sound.playTradeBuy();
          this._updateHUD(this.inVehicle ? this.vehicle.position : this.player.position);
          this._renderTraderModal();
        });
        this.ui.traderShopList.appendChild(card);
      });
    }
  }

  _buyUpgradeFromTrader(upgrade) {
    if (this.ownedUpgrades.has(upgrade.id)) return;
    const effCost = this._getEffectiveUpgradeCost(upgrade);
    if (!this._canAffordCost(effCost)) return;

    this._spendCost(effCost);
    if (this.npcAI.traderState.discountAvailable && (upgrade.cost?.parts || 0) > 1) {
      this.npcAI.traderState.discountAvailable = false;
      this.npcAI.traderState.discountUsedCount++;
    }

    this.ownedUpgrades.add(upgrade.id);
    this.selectedUpgrades[upgrade.id] = true;
    this.vehicle.setUpgrades({ [upgrade.id]: true });
    this.vehicle.setDriverVisible(this.inVehicle && this.cameraRig.mode !== 'fp');

    this.sound.playTradeBuy();
    this.particles.spawnBurst(this.vehicle.position, 0xfbbf24, 14);
    this.spawnComicPopup(this.vehicle.position, `${upgrade.name.toUpperCase()} TAKILDI!`, '#f5c056');
    this._setTraderReaction(
      `“Harika seçim kaptan! ${upgrade.name} şasiye cıvatalandı bile — güle güle kullan, zombilere acıma!”`,
      true
    );
    this.decisionLog.push(`Hurdacı Kaya'dan ${upgrade.name} satın alındı.`);
    this.showToast(`${upgrade.name} satın alındı ve araca takıldı!`, upgrade.icon);
    this._updateHUD(this.inVehicle ? this.vehicle.position : this.player.position);
    this._renderTraderModal();
  }

  _mountShoutCallouts() {
    this.ui.calloutLayer.innerHTML = '';
    this.calloutEls = this.survivors.encounters.map((enc) => {
      const el = document.createElement('div');
      el.className = 'shout-bubble hidden';
      el.innerHTML = `${icon(enc.cfg.roleIcon, 13)}<span>${enc.cfg.shoutText}</span>`;
      this.ui.calloutLayer.appendChild(el);
      return el;
    });
    this.traderCalloutEls = this.traders.outposts.map((op) => {
      const el = document.createElement('div');
      el.className = 'shout-bubble is-trader hidden';
      el.innerHTML = `${icon('trader', 13)}<span>${op.cfg.defaultShout}</span>`;
      this.ui.calloutLayer.appendChild(el);
      return el;
    });
    this.petCalloutEls = (this.petDogs ? this.petDogs.strays : []).map((dog) => {
      const el = document.createElement('div');
      el.className = 'shout-bubble is-pet hidden';
      el.innerHTML = `${icon('dog', 13)}<span>HAV! ${dog.name.toUpperCase()} — [F] YANINA AL!</span>`;
      this.ui.calloutLayer.appendChild(el);
      return el;
    });
    this.helperCalloutEls = (this.luckyHelpers ? this.luckyHelpers.helpers : []).map((h) => {
      const el = document.createElement('div');
      el.className = 'shout-bubble is-helper hidden';
      el.innerHTML = `${icon('bat', 13)}<span>HEY! ÇİVİLİ SOPA VEREYİM! [F]</span>`;
      this.ui.calloutLayer.appendChild(el);
      return el;
    });
  }

  _updatePartDamageStrip() {
    if (!this.ui.partDamageStrip) return;
    const damaged = this.vehicle.getAllPartStatus().filter((p) => p.hp < 95);
    const hash = damaged.map((p) => `${p.key}:${Math.round(p.hp)}`).join('|');
    if (hash === this._partStripHash) return;
    this._partStripHash = hash;

    if (damaged.length === 0) {
      this.ui.partDamageStrip.classList.add('hidden');
      this.ui.partDamageStrip.innerHTML = '';
      return;
    }
    this.ui.partDamageStrip.classList.remove('hidden');
    this.ui.partDamageStrip.innerHTML = damaged
      .slice(0, 4)
      .map((p) => {
        const lbl = VEHICLE_PART_META[p.key] || p.key;
        const det = p.hp <= 0;
        return `<span class="part-chip ${det ? 'is-detached' : ''}">${lbl} ${det ? 'KOPTU' : `%${Math.round(p.hp)}`}</span>`;
      })
      .join('');
  }

  _updateZombieStateTags(focusPos) {
    if (!this.ui.zombieTagLayer) return;
    const show = this.state === 'playing' && !this.inVehicle;
    let used = 0;

    if (show) {
      for (const z of this.zombies.zombies) {
        if (z.state === 'dead' || z.state === 'ko' || z.state === 'idle' || z.state === 'chase') continue;
        const d = Math.hypot(z.pos.x - focusPos.x, z.pos.z - focusPos.z);
        if (d > 26) continue;

        let text = '';
        let cls = '';
        if (z.state === 'search') {
          text = '? ARIYOR';
          cls = 'tag-search';
        } else if (z.state === 'investigate') {
          text = 'SES';
          cls = 'tag-investigate';
        } else if (z.state === 'stunned') {
          text = 'STUN';
          cls = 'tag-stunned';
        } else if (z.state === 'howl') {
          text = 'ULUMA!';
          cls = 'tag-howl';
        }
        if (!text) continue;

        const proj = z.pos.clone().add(new THREE.Vector3(0, 2.25 * (z.variant?.scale || 1), 0)).project(this.camera);
        if (proj.z > 1 || Math.abs(proj.x) > 1.02 || Math.abs(proj.y) > 1.02) continue;

        let el = this._zombieTagPool[used];
        if (!el) {
          el = document.createElement('div');
          this.ui.zombieTagLayer.appendChild(el);
          this._zombieTagPool.push(el);
        }
        el.className = `zombie-state-tag ${cls}`;
        el.textContent = text;
        el.style.left = `${(proj.x * 0.5 + 0.5) * window.innerWidth}px`;
        el.style.top = `${(-proj.y * 0.5 + 0.5) * window.innerHeight}px`;
        el.style.display = 'block';
        used++;
        if (used >= 12) break;
      }
    }

    for (let i = used; i < this._zombieTagPool.length; i++) {
      this._zombieTagPool[i].style.display = 'none';
    }
  }

  _updateShoutCallouts(focusPos) {
    if (!this.calloutEls) return;
    const active = this.state === 'playing';
    for (let i = 0; i < this.survivors.encounters.length; i++) {
      const enc = this.survivors.encounters[i];
      const el = this.calloutEls[i];
      if (!active || enc.resolved) {
        el.classList.add('hidden');
        continue;
      }
      const dist = Math.hypot(focusPos.x - enc.pos.x, focusPos.z - enc.pos.z);
      if (dist > 52) {
        el.classList.add('hidden');
        continue;
      }
      if (dist <= 44 && this.elapsedTime - (enc._lastHelpVoiceAt ?? -999) >= 12.0) {
        const volScale = THREE.MathUtils.clamp(1.18 - dist / 48, 0.35, 1.0);
        if (this.sound.playSurvivorHelp(this._resolveEncounterVoiceGender(enc), { volumeScale: volScale })) {
          enc._lastHelpVoiceAt = this.elapsedTime;
        }
      }
      const proj = enc.calloutPos.clone().project(this.camera);
      if (proj.z > 1 || Math.abs(proj.x) > 1.05 || Math.abs(proj.y) > 1.05) {
        el.classList.add('hidden');
        continue;
      }
      const x = (proj.x * 0.5 + 0.5) * window.innerWidth;
      const y = (-proj.y * 0.5 + 0.5) * window.innerHeight;
      const bob = Math.sin(this.elapsedTime * 4.5 + i) * 3;
      el.style.left = `${x}px`;
      el.style.top = `${y + bob}px`;
      el.style.opacity = `${THREE.MathUtils.clamp(1.25 - dist / 52, 0.35, 1)}`;
      el.classList.remove('hidden');
    }

    if (this.traderCalloutEls && this.traders) {
      const ctx = active ? this._buildNpcContext() : null;
      for (let i = 0; i < this.traders.outposts.length; i++) {
        const op = this.traders.outposts[i];
        const el = this.traderCalloutEls[i];
        if (!active) {
          el.classList.add('hidden');
          continue;
        }
        const dist = Math.hypot(focusPos.x - op.pos.x, focusPos.z - op.pos.z);
        if (dist > 56) {
          el.classList.add('hidden');
          continue;
        }
        const proj = op.calloutPos.clone().project(this.camera);
        if (proj.z > 1 || Math.abs(proj.x) > 1.05 || Math.abs(proj.y) > 1.05) {
          el.classList.add('hidden');
          continue;
        }
        const span = el.querySelector('span');
        if (span && ctx) {
          const dynText = this.npcAI.getTraderShout(op, ctx);
          if (span.textContent !== dynText) span.textContent = dynText;
        }
        const x = (proj.x * 0.5 + 0.5) * window.innerWidth;
        const y = (-proj.y * 0.5 + 0.5) * window.innerHeight;
        const bob = Math.sin(this.elapsedTime * 3.8 + i + 2) * 3;
        el.style.left = `${x}px`;
        el.style.top = `${y + bob}px`;
        el.style.opacity = `${THREE.MathUtils.clamp(1.25 - dist / 56, 0.4, 1)}`;
        el.classList.remove('hidden');
      }
    }

    // Stray Pet Dog callouts
    if (this.petCalloutEls && this.petDogs) {
      const hasLivingPet = !!(this.petDogs.activePet && this.petDogs.activePet.alive);
      for (let i = 0; i < this.petDogs.strays.length; i++) {
        const dog = this.petDogs.strays[i];
        const el = this.petCalloutEls[i];
        if (!el) continue;
        if (!active || dog.adopted || !dog.alive || hasLivingPet) {
          el.classList.add('hidden');
          continue;
        }
        const dist = Math.hypot(focusPos.x - dog.pos.x, focusPos.z - dog.pos.z);
        if (dist > 44) {
          el.classList.add('hidden');
          continue;
        }
        const proj = dog.pos.clone().add(new THREE.Vector3(0, 1.45, 0)).project(this.camera);
        if (proj.z > 1 || Math.abs(proj.x) > 1.05 || Math.abs(proj.y) > 1.05) {
          el.classList.add('hidden');
          continue;
        }
        el.style.left = `${(proj.x * 0.5 + 0.5) * window.innerWidth}px`;
        el.style.top = `${(-proj.y * 0.5 + 0.5) * window.innerHeight + Math.sin(this.elapsedTime * 5 + i) * 3}px`;
        el.style.opacity = `${THREE.MathUtils.clamp(1.2 - dist / 44, 0.4, 1)}`;
        el.classList.remove('hidden');
      }
    }

    // Lucky Helper callouts
    if (this.helperCalloutEls && this.luckyHelpers) {
      for (let i = 0; i < this.luckyHelpers.helpers.length; i++) {
        const h = this.luckyHelpers.helpers[i];
        const el = this.helperCalloutEls[i];
        if (!el) continue;
        if (!active || h.claimed) {
          el.classList.add('hidden');
          continue;
        }
        const dist = Math.hypot(focusPos.x - h.pos.x, focusPos.z - h.pos.z);
        if (dist > 48) {
          el.classList.add('hidden');
          continue;
        }
        const proj = h.pos.clone().add(new THREE.Vector3(0, 2.35, 0)).project(this.camera);
        if (proj.z > 1 || Math.abs(proj.x) > 1.05 || Math.abs(proj.y) > 1.05) {
          el.classList.add('hidden');
          continue;
        }
        el.style.left = `${(proj.x * 0.5 + 0.5) * window.innerWidth}px`;
        el.style.top = `${(-proj.y * 0.5 + 0.5) * window.innerHeight + Math.sin(this.elapsedTime * 4.2 + i) * 3}px`;
        el.style.opacity = `${THREE.MathUtils.clamp(1.2 - dist / 48, 0.4, 1)}`;
        el.classList.remove('hidden');
      }
    }
  }

  showToast(msg, icoName = null) {
    const el = document.createElement('div');
    el.className = 'toast';
    el.innerHTML = icoName ? `${icon(icoName, 14)}<span>${msg}</span>` : `<span>${msg}</span>`;
    this.ui.toastBox.appendChild(el);
    setTimeout(() => el.remove(), 2800);
  }

  spawnComicPopup(worldPos, text, color = '#f3ece0', variant = '') {
    if (this.state !== 'playing') return;
    const proj = worldPos.clone().add(new THREE.Vector3(0, 2.4, 0)).project(this.camera);
    if (proj.z > 1) return;
    const x = (proj.x * 0.5 + 0.5) * window.innerWidth;
    const y = (-proj.y * 0.5 + 0.5) * window.innerHeight;

    const el = document.createElement('div');
    el.className = variant ? `comic-pop ${variant}` : 'comic-pop';
    el.textContent = text;
    el.style.left = `${x}px`;
    el.style.top = `${y}px`;
    el.style.color = color;
    this.ui.popupLayer.appendChild(el);
    setTimeout(() => el.remove(), variant === 'is-big' ? 1200 : variant === 'is-combo' ? 1050 : 920);
  }

  // ============================================================================
  // Kinetic HUD Gain Feedback (Flying Tokens, Delta Chips, Meter & Combo Pulses)
  // ============================================================================

  _clearHudFx() {
    if (this._activeFlyAnims) {
      for (const anim of this._activeFlyAnims) {
        try {
          anim.onfinish = null;
          anim.cancel();
        } catch {
          // ignore
        }
      }
      this._activeFlyAnims.clear();
    }
    if (this.ui.hudFxLayer) this.ui.hudFxLayer.innerHTML = '';
    if (this.ui.popupLayer) this.ui.popupLayer.innerHTML = '';
    this._activeFlyTokens = 0;
    this._wasNitroFull = false;
    this._lastComboNitroGain = 0;
    this._lastStealthState = '';
    this._lastContextPromptHtml = '';
    if (this.ui.boostVignette) this.ui.boostVignette.classList.remove('active');
    if (this.ui.nitroRow) this.ui.nitroRow.classList.remove('is-nitro-full', 'is-gain-flash');
    if (this.ui.nitroReadyTag) this.ui.nitroReadyTag.classList.add('hidden');
  }

  _restartClassAnim(el, className, durationMs = 440) {
    if (!el) return;
    const prev = this._pulseTimers.get(el);
    if (prev) clearTimeout(prev);
    el.classList.remove(className);
    void el.offsetWidth;
    el.classList.add(className);
    const tid = setTimeout(() => {
      el.classList.remove(className);
      this._pulseTimers.delete(el);
    }, durationMs);
    this._pulseTimers.set(el, tid);
  }

  _findSkillCardEl(skillIds) {
    if (!this._hudSkillCards || this._hudSkillCards.length === 0) return this.ui.skillBarPlate || null;
    const ids = Array.isArray(skillIds) ? skillIds : [skillIds];
    for (const id of ids) {
      const card = this._hudSkillCards.find((c) => c.skillId === id);
      if (card && card.el) return card.el;
    }
    return this.ui.skillBarPlate || null;
  }

  _spawnHudDelta(targetEl, text, tone = 'nitro', offsetX = 0, offsetY = -4) {
    if (!this.ui.hudFxLayer || !targetEl || !text) return;
    const rect = targetEl.getBoundingClientRect();
    if (rect.width <= 0 && rect.height <= 0) return;

    const chip = document.createElement('div');
    chip.className = `hud-delta-chip tone-${tone}`;
    chip.textContent = text;
    chip.style.left = `${rect.left + rect.width * 0.5 + offsetX}px`;
    chip.style.top = `${rect.top + rect.height * 0.5 + offsetY}px`;
    this.ui.hudFxLayer.appendChild(chip);
    setTimeout(() => chip.remove(), 980);
  }

  _pulseMeter(kind, deltaText = null) {
    const cfgMap = {
      nitro: { row: this.ui.nitroRow, ring: '#38f2ff', tone: 'nitro' },
      battery: { row: this.ui.batteryRow, ring: '#27948d', tone: 'battery' },
      hull: { row: this.ui.hullRow, ring: '#e08d22', tone: 'hull' },
      health: { row: this.ui.healthRow, ring: '#6d982e', tone: 'health' },
    };
    const cfg = cfgMap[kind];
    if (!cfg || !cfg.row) return;
    cfg.row.style.setProperty('--gain-ring', cfg.ring);
    this._restartClassAnim(cfg.row, 'is-gain-flash', 460);
    if (deltaText) {
      const rect = cfg.row.getBoundingClientRect();
      this._spawnHudDelta(cfg.row, deltaText, cfg.tone, rect.width * 0.42, -2);
    }
  }

  _pulseSkillTarget(skillIds, deltaText = null, tone = 'hull') {
    const el = this._findSkillCardEl(skillIds);
    if (!el) return;
    if (el.classList.contains('skill-card')) {
      this._restartClassAnim(el, 'is-gain-pop', 440);
    }
    if (deltaText) {
      this._spawnHudDelta(el, deltaText, tone, 0, -24);
    }
  }

  _pulseReputation(delta) {
    if (!delta || !this.ui.repPlate) return;
    const isGain = delta > 0;
    this.ui.repPlate.classList.remove('is-gain-pop', 'is-loss-pop');
    this._restartClassAnim(this.ui.repPlate, isGain ? 'is-gain-pop' : 'is-loss-pop', 500);
    this._spawnHudDelta(
      this.ui.repPlate,
      `${isGain ? '+' : ''}${delta} İTİBAR`,
      isGain ? 'rep' : 'loss',
      0,
      26
    );
  }

  _pulseComboPill(combo, nitroGain) {
    if (!this.ui.comboPill) return;
    this._lastComboNitroGain = nitroGain;
    this.ui.comboPill.classList.remove('hidden');
    this.ui.comboCount.textContent = combo >= 5 ? `x${combo} SÜPER!` : `x${combo} COMBO`;
    if (this.ui.comboGain) {
      this.ui.comboGain.textContent = `+${nitroGain}% NİTRO`;
    }
    this.ui.comboPill.classList.toggle('tier-3', combo >= 3 && combo < 5);
    this.ui.comboPill.classList.toggle('tier-max', combo >= 5);
    this._restartClassAnim(this.ui.comboPill, 'is-bump', 360);
  }

  _flyWorldGainToHud(worldPos, targetEl, { color = '#38f2ff', glow = 'rgba(56,242,255,0.75)', count = 1, onArrive = null } = {}) {
    if (!this.ui.hudFxLayer || !targetEl) {
      if (onArrive) onArrive();
      return;
    }
    const rect = targetEl.getBoundingClientRect();
    if (rect.width <= 0 && rect.height <= 0) {
      if (onArrive) onArrive();
      return;
    }

    let startX = window.innerWidth * 0.5;
    let startY = window.innerHeight * 0.55;
    if (worldPos) {
      const proj = worldPos.clone().add(new THREE.Vector3(0, 1.5, 0)).project(this.camera);
      if (proj.z <= 1) {
        startX = THREE.MathUtils.clamp((proj.x * 0.5 + 0.5) * window.innerWidth, 24, window.innerWidth - 24);
        startY = THREE.MathUtils.clamp((-proj.y * 0.5 + 0.5) * window.innerHeight, 24, window.innerHeight - 24);
      }
    }

    const endX = rect.left + rect.width * 0.5;
    const endY = rect.top + rect.height * 0.5;
    const budget = Math.max(0, 16 - this._activeFlyTokens);
    const spawnCount = Math.min(count, budget);

    if (spawnCount <= 0 || typeof document.createElement('div').animate !== 'function') {
      if (onArrive) onArrive();
      return;
    }

    let arrived = false;
    for (let i = 0; i < spawnCount; i++) {
      this._activeFlyTokens++;
      const tok = document.createElement('div');
      tok.className = 'hud-fly-token is-diamond';
      tok.style.setProperty('--tok-color', color);
      tok.style.setProperty('--tok-glow', glow);
      this.ui.hudFxLayer.appendChild(tok);

      const jitterX = (Math.random() - 0.5) * 34;
      const jitterY = (Math.random() - 0.5) * 26;
      const sx = startX + jitterX;
      const sy = startY + jitterY;
      const ctrlX = (sx + endX) * 0.5 + (endX < sx ? -55 : 55) + (Math.random() - 0.5) * 40;
      const ctrlY = Math.min(sy, endY) - 48 - Math.random() * 42;

      const frames = [];
      const steps = 6;
      for (let s = 0; s <= steps; s++) {
        const t = s / steps;
        const omt = 1 - t;
        const px = omt * omt * sx + 2 * omt * t * ctrlX + t * t * endX;
        const py = omt * omt * sy + 2 * omt * t * ctrlY + t * t * endY;
        const sc = t < 0.25 ? 0.65 + t * 2.2 : 1.2 - t * 0.55;
        const rot = 45 + t * 180;
        const op = t > 0.88 ? Math.max(0.25, (1 - t) / 0.12) : 1;
        frames.push({
          transform: `translate3d(${px.toFixed(1)}px, ${py.toFixed(1)}px, 0) scale(${sc.toFixed(2)}) rotate(${rot.toFixed(0)}deg)`,
          opacity: op,
        });
      }

      const anim = tok.animate(frames, {
        duration: 340 + i * 55,
        delay: i * 38,
        easing: 'cubic-bezier(0.2, 0.85, 0.35, 1)',
        fill: 'forwards',
      });
      this._activeFlyAnims.add(anim);
      anim.onfinish = () => {
        this._activeFlyAnims.delete(anim);
        tok.remove();
        this._activeFlyTokens = Math.max(0, this._activeFlyTokens - 1);
        if (!arrived) {
          arrived = true;
          if (onArrive) onArrive();
        }
      };
    }
  }

  endGame(outcomeOrWon, reason) {
    this.tutorial?.abort();
    this.finale?.dispose();
    this.fieldGaragePanel?.hide();
    const outcome =
      outcomeOrWon === true
        ? 'completed'
        : outcomeOrWon === false
          ? 'failed'
          : outcomeOrWon;
    const isSuccess = outcome === 'completed' || outcome === 'extracted';

    this.state = 'ended';
    this._clearHudFx();
    this.fpLook?.sync();
    this.sound.updateEngine(0, false, false);
    this.sound.stopSurvivorHelp();
    this.sound.setBgmActive(false);
    if (isSuccess) {
      this.sound.playVictory();
      if (this.perks.has('guardian')) this.reputation += 15;
      if (this.passengers.length > 0) {
        this.runLoot = addMaterials(this.runLoot, {
          scrap: this.passengers.length,
          parts: this.passengers.length,
        });
      }
    } else {
      this.sound.playNegativeChoice();
    }

    if (isSuccess && this.runStats.evacuated) this.achievements.unlock('evac');
    if (isSuccess && this.passengers.length >= 3) this.achievements.unlock('rescuer');
    this._renderRunStats();
    const commitRes = this.saveManager.commitRunOutcome({
      levelId: this.activeLevelConfig.id,
      levelName: this.activeLevelConfig.name,
      outcome,
      runLoot: this.runLoot,
      completionReward: this.activeLevelConfig.completionReward,
      rescuedCount: this.passengers.length,
      rescuedNames: this.passengers.map((p) => p.name),
      reputation: this.reputation,
      runTimeSec: Math.round(this.runTime),
    });

    // At the end of Level 1 (first clear), discover the hidden Base via 3D cinematic and enter Base!
    if (outcome === 'completed' && commitRes.newlyUnlockedBase) {
      this.startBaseDiscoveryCinematic({
        levelId: this.activeLevelConfig.id,
        levelName: this.activeLevelConfig.name,
        banked: commitRes.banked,
        rescuedCount: this.passengers.length,
        reputation: this.reputation,
        runTimeSec: Math.round(this.runTime),
      });
      return;
    }

    let rank = 'Yalnız Kurt';
    if (this.reputation >= 135 && this.passengers.length >= 4) rank = 'Vadi Efsanesi';
    else if (this.reputation >= 95 && this.passengers.length >= 2) rank = 'Vadi Kahramanı';
    else if (this.reputation >= 60) rank = 'Dengeli Lider';
    else if (this.reputation < 35) rank = 'Soğukkanlı Kaçak';

    this.ui.endBadge.textContent =
      outcome === 'completed'
        ? `SEVİYE ${this.level} · BÖLÜM TAMAMLANDI`
        : outcome === 'extracted'
          ? 'GÜVENLİ TAHLİYE BAŞARILI'
          : `SEVİYE ${this.level} · KAÇIŞ KESİLDİ`;
    this.ui.endTitle.textContent =
      outcome === 'completed'
        ? 'TAHLİYE TAMAMLANDI'
        : outcome === 'extracted'
          ? 'GÜVENLİ DÖNÜŞ'
          : 'NABIZ DURDU';
    this.ui.endTitle.classList.toggle('lp-title--green', isSuccess);
    this.ui.endTitle.classList.toggle('lp-title--red', !isSuccess);
    this.ui.endOverlay.classList.toggle('is-victory', isSuccess);
    this.ui.endSubtitle.textContent = reason;

    if (this.ui.btnNextLevel) {
      const curIdx = LEVELS.findIndex((l) => l.id === this.activeLevelConfig?.id);
      const nextLvl = curIdx >= 0 && curIdx + 1 < LEVELS.length ? LEVELS[curIdx + 1] : null;
      const canPlayNext =
        outcome === 'completed' && nextLvl && getLevelStatus(nextLvl.id, this.saveManager.state).unlocked;
      this.ui.btnNextLevel.classList.toggle('hidden', !canPlayNext);
      if (nextLvl) {
        const nextText = `SONRAKİ SEVİYE (${nextLvl.name.split(':')[0]})`;
        if (this.ui.nextLevelLabel) this.ui.nextLevelLabel.textContent = nextText;
        if (this.ui.nextLevelLabelO) this.ui.nextLevelLabelO.textContent = nextText;
      }
    }

    this.ui.esRescued.textContent = `${this.passengers.length}`;
    this.ui.esRep.textContent = `${this.reputation}`;
    this.ui.esRank.textContent = rank;

    const mins = Math.floor(this.runTime / 60);
    const secs = Math.floor(this.runTime % 60);
    this.ui.esTime.textContent = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;

    const baseUnlocked = this.isBaseUnlocked();
    const btnEndGarage = document.getElementById('btn-end-garage');
    if (btnEndGarage) {
      btnEndGarage.classList.toggle('hidden', !baseUnlocked);
    }

    if (this.ui.endLootSummary) {
      if (isSuccess) {
        const pills = MATERIAL_DEFS.map((m) => {
          const amt = commitRes.banked[m.id] || 0;
          return `<span class="cost-chip ok">${icon(m.icon, 11)}<span>+${amt} ${m.name}</span></span>`;
        }).join('');
        const lootHead =
          outcome === 'completed'
            ? 'ÜSSE AKTARILAN GANİMET + BÖLÜM ÖDÜLÜ'
            : baseUnlocked
              ? 'ÜSSE AKTARILAN TAHLİYE GANİMETİ'
              : 'SAKLANAN TAHLİYE GANİMETİ (ÜS KEŞFEDİLİNCE AKTARILACAK)';
        this.ui.endLootSummary.innerHTML = `
          <div class="mini-head">${lootHead}</div>
          <div class="end-loot-pills">${pills}</div>
        `;
      } else {
        this.ui.endLootSummary.innerHTML = `
          <div class="mini-head">SEFER GANİMETİ KAYBEDİLDİ</div>
          <div>${baseUnlocked
            ? 'Tahliye tamamlanamadığı için çantadaki malzemeler kaybedildi. Ana üssündeki mevcut depon güvende.'
            : 'Tahliye tamamlanamadığı için bu seferdeki malzemeler kaybedildi. Bölüm 1\'i tamamlayarak gizli Ana Üssü keşfet!'
          }</div>
        `;
      }
    }

    this.ui.endLogList.innerHTML =
      this.decisionLog.length > 0
        ? this.decisionLog.map((item) => `<li>${item}</li>`).join('')
        : '<li>Yolda kimseyle durmadan doğrudan devam ettin.</li>';

    if (this.ui.btnRespawnCheckpoint) {
      const canRespawn = !isSuccess && !!this.savedCheckpoint;
      this.ui.btnRespawnCheckpoint.classList.toggle('hidden', !canRespawn);
      if (canRespawn) {
        const cpText = `${this.savedCheckpoint.level}. KONTROLE DÖN`;
        if (this.ui.respawnCpLabel) this.ui.respawnCpLabel.textContent = cpText;
        if (this.ui.respawnCpLabelO) this.ui.respawnCpLabelO.textContent = cpText;
      }
    }

    this.ui.hud.classList.add('hidden');
    this.ui.pauseOverlay.classList.add('hidden');
    this.ui.endOverlay.classList.remove('hidden');
  }

  _applyTimeLightingState(tod, blendRate = 1.0) {
    this.skyColor.lerp(tod.skyColor, blendRate);
    this.fogColor.lerp(tod.fogColor, blendRate);
    this.scene.background.copy(this.skyColor);
    this.scene.fog.color.copy(this.fogColor);
    this.scene.fog.near = tod.fogNear;
    this.scene.fog.far = tod.fogFar;
    this.hemiLight.color.copy(tod.hemiSky);
    this.hemiLight.groundColor.copy(tod.hemiGround);
    this.hemiLight.intensity = tod.hemiIntensity;
    this.sunLight.color.copy(tod.sunColor);
    this.sunLight.intensity = tod.sunIntensity;
    this.renderer.toneMappingExposure = THREE.MathUtils.lerp(1.08, 1.2, tod.darkness * 0.85);
    if (this.vehicle) this.vehicle.setEnvironmentTime(tod.darkness, tod.solarEfficiency, this.inVehicle);
    if (this.player) this.player.setEnvironmentTime(tod.darkness);
  }

  _updateZoneAtmosphere(dt, z) {
    const zone = ZONES.find((zn) => z <= zn.fromZ && z > zn.toZ) || ZONES[ZONES.length - 1];
    if (zone.id !== this.currentZoneId) {
      this.currentZoneId = zone.id;
      this.currentZoneName = zone.name;
      this.showToast(`Yeni Bölge: ${zone.name} — ${zone.subtitle}`, 'ranger');
    }
    const tod = this.timeOfDay.update(dt);
    const zoneTint = zone.id === 'horde-pass' ? (1 - tod.darkness * 0.72) * 0.22 : 0;
    const targetSky = this._tmpSkyColor.copy(tod.skyColor);
    const targetFog = this._tmpFogColor.copy(tod.fogColor);
    if (zoneTint > 0.01) {
      targetSky.lerp(this._tmpTintColor.set(zone.skyColor), zoneTint);
      targetFog.lerp(this._tmpTintColor.set(zone.fogColor), zoneTint);
    }
    if (this.activeLevelConfig?.skyTint) {
      targetSky.lerp(this._tmpTintColor.set(this.activeLevelConfig.skyTint), (1 - tod.darkness * 0.65) * 0.34);
    }
    if (this.activeLevelConfig?.fogTint) {
      targetFog.lerp(this._tmpTintColor.set(this.activeLevelConfig.fogTint), (1 - tod.darkness * 0.65) * 0.34);
    }
    // Hava durumu: yağmur/fırtına gökyüzünü ve sisi karartır, şimşek anlık aydınlatır
    const wet = this.weather?.intensity || 0;
    const storm = this.weather?.storm || 0;
    const flash = this.weather?.flash || 0;
    if (wet > 0.01 || storm > 0.01) {
      const dark = 1 - tod.darkness * 0.7;
      targetSky.lerp(this._tmpTintColor.set(0x3c4752), (storm * 0.62 + wet * 0.18) * dark);
      targetFog.lerp(this._tmpTintColor.set(0x56626c), (storm * 0.55 + wet * 0.2) * dark);
    }
    const rate = Math.min(1, dt * 3.0);
    this.skyColor.lerp(targetSky, rate);
    this.fogColor.lerp(targetFog, rate);
    this.scene.background.copy(this.skyColor);
    this.scene.fog.color.copy(this.fogColor);
    if (flash > 0.01) {
      this.scene.background.lerp(this._tmpTintColor.set(0xdfe8ff), flash * 0.55);
      this.scene.fog.color.lerp(this._tmpTintColor.set(0xc8d4ee), flash * 0.4);
    }
    this.scene.fog.near = tod.fogNear * (1 - wet * 0.45);
    this.scene.fog.far = tod.fogFar * (1 - wet * 0.32 - storm * 0.16);
    this.hemiLight.color.copy(tod.hemiSky);
    this.hemiLight.groundColor.copy(tod.hemiGround);
    this.hemiLight.intensity = tod.hemiIntensity * (1 - storm * 0.3) + flash * 2.4;
    this.sunLight.color.copy(tod.sunColor);
    this.sunLight.intensity = tod.sunIntensity * (1 - storm * 0.62 - wet * 0.15);
    this.renderer.toneMappingExposure = THREE.MathUtils.lerp(1.08, 1.2, tod.darkness * 0.85);
    const effDark = Math.min(1, tod.darkness + storm * 0.45);
    this.vehicle.setEnvironmentTime(effDark, tod.solarEfficiency * (1 - storm * 0.7), this.inVehicle && !this.doorAnim);
    this.player.setEnvironmentTime(effDark);
    this.effectiveDarkness = effDark;
    return zone;
  }

  _projectWorldPrompt(worldPos, offsetX = 0, offsetY = 0) {
    const proj = worldPos.clone().project(this.camera);
    const padX = 72;
    const padTop = 84;
    const padBot = 140;
    if (proj.z > 1) {
      return {
        x: THREE.MathUtils.clamp(window.innerWidth * 0.5 + offsetX, padX, window.innerWidth - padX),
        y: window.innerHeight - padBot + offsetY,
      };
    }
    const rawX = (proj.x * 0.5 + 0.5) * window.innerWidth + offsetX;
    const rawY = (-proj.y * 0.5 + 0.5) * window.innerHeight + offsetY;
    return {
      x: THREE.MathUtils.clamp(rawX, padX, window.innerWidth - padX),
      y: THREE.MathUtils.clamp(rawY, padTop, window.innerHeight - padBot),
    };
  }

  _hideWorldPrompts() {
    if (this.ui.wpEnter) this.ui.wpEnter.classList.add('hidden');
    if (this.ui.wpRepair) this.ui.wpRepair.classList.add('hidden');
  }

  _updateWorldPrompts() {
    if (!this.ui.wpEnter || !this.ui.wpRepair) return;
    if (this.state !== 'playing' || this.inVehicle || this.doorAnim) {
      this._hideWorldPrompts();
      return;
    }

    const carDist = Math.hypot(
      this.player.position.x - this.vehicle.position.x,
      this.player.position.z - this.vehicle.position.z
    );
    const nearPart = !this.carryingPart
      ? this.detachedParts.find(
        (dp) => Math.hypot(this.player.position.x - dp.pos.x, this.player.position.z - dp.pos.z) < 3.6
      )
      : null;

    // 1. Fallen detached part on ground -> circular [R] PARÇAYI AL right over the part
    if (nearPart && !this.repairAnim && !this.vehicle.flipAnim) {
      this.ui.wpEnter.classList.add('hidden');
      const pt = this._projectWorldPrompt(new THREE.Vector3(nearPart.pos.x, nearPart.pos.y + 0.95, nearPart.pos.z));
      this.ui.wpRepair.className = 'world-circle-prompt wp-repair';
      this.ui.wpRepair.style.left = `${pt.x}px`;
      this.ui.wpRepair.style.top = `${pt.y}px`;
      this.ui.wpRepairKey.textContent = 'R';
      if (this._lastWpRepairIco !== 'wrench') {
        this._lastWpRepairIco = 'wrench';
        this.ui.icoWpRepair.innerHTML = icon('wrench', 12);
      }
      this.ui.wpRepairLabel.textContent = `${nearPart.label.toUpperCase()} AL`;
      this.ui.wpRepairRing.style.strokeDashoffset = '163.36';
      return;
    }

    const canEnter =
      !this.vehicle.isFlipped &&
      !this.vehicle.broken &&
      !this.carryingPart &&
      !this.repairAnim &&
      !this.vehicle.flipAnim &&
      carDist <= PLAYER.ENTER_EXIT_RADIUS;

    const hasDamagedPart = !!this.vehicle.getMostDamagedAttachedPart() || !!this.vehicle.getFirstDetachedPart();
    const needsRepair = this.vehicle.broken || this.vehicle.hull < this.vehicle.maxHull - 1 || hasDamagedPart;
    const canFlip = (this.vehicle.isFlipped || !!this.vehicle.flipAnim) && carDist <= 5.8;
    const canRepair =
      !canFlip &&
      (!!this.repairAnim ||
        (!!this.carryingPart && carDist <= 5.6) ||
        (needsRepair && ((this.inventory.scrap > 0 && carDist <= 7.2) || (hasDamagedPart && carDist <= 5.6))));

    if (!canEnter && !canRepair && !canFlip) {
      this._hideWorldPrompts();
      return;
    }

    const carAnchor = new THREE.Vector3(this.vehicle.position.x, this.vehicle.position.y + 1.9, this.vehicle.position.z);
    const split = canEnter && (canRepair || canFlip);

    if (canEnter) {
      const pt = this._projectWorldPrompt(carAnchor, split ? -58 : 0, 0);
      this.ui.wpEnter.classList.remove('hidden');
      this.ui.wpEnter.style.left = `${pt.x}px`;
      this.ui.wpEnter.style.top = `${pt.y}px`;
      this.ui.wpEnterLabel.textContent = 'ARACA BİN';
    } else {
      this.ui.wpEnter.classList.add('hidden');
    }

    if (canRepair || canFlip) {
      const pt = this._projectWorldPrompt(carAnchor, split ? 58 : 0, 0);
      this.ui.wpRepair.style.left = `${pt.x}px`;
      this.ui.wpRepair.style.top = `${pt.y}px`;

      let cls = 'world-circle-prompt wp-repair';
      let keyTxt = 'R';
      let icoName = 'wrench';
      let lbl = 'TAMİR ET';
      let progress = 0;

      if (this.repairAnim) {
        progress = THREE.MathUtils.clamp(this.repairAnim.t / this.repairAnim.duration, 0, 1);
        cls = 'world-circle-prompt wp-repair is-working';
        lbl = `TAMİR %${Math.round(progress * 100)}`;
      } else if (canFlip) {
        cls = this.vehicle.flipAnim ? 'world-circle-prompt wp-flip is-working' : 'world-circle-prompt wp-flip';
        keyTxt = 'F';
        icoName = 'flip';
        lbl = this.vehicle.flipAnim ? 'ÇEVRİLİYOR...' : `ARACI ÇEVİR (${1 + this.passengers.length})`;
        if (this.vehicle.flipAnim && this.vehicle.flipAnim.duration > 0) {
          progress = THREE.MathUtils.clamp(this.vehicle.flipAnim.t / this.vehicle.flipAnim.duration, 0, 1);
        }
      } else if (this.carryingPart) {
        lbl = `${this.carryingPart.label.toUpperCase()} TAK`;
      } else if (this.inventory.scrap > 0) {
        icoName = 'scrap';
        lbl = `TAMİR KİTİ (x${this.inventory.scrap})`;
      } else {
        lbl = 'BİJON TAMİR';
      }

      this.ui.wpRepair.className = cls;
      this.ui.wpRepairKey.textContent = keyTxt;
      if (this._lastWpRepairIco !== icoName) {
        this._lastWpRepairIco = icoName;
        this.ui.icoWpRepair.innerHTML = icon(icoName, 12);
      }
      this.ui.wpRepairLabel.textContent = lbl;
      this.ui.wpRepairRing.style.strokeDashoffset = (163.36 * (1 - progress)).toFixed(1);
    } else {
      this.ui.wpRepair.classList.add('hidden');
    }
  }

  _updateHUD(focusPos) {
    const shortCarName = this.vehicle.spec.name.split(' ')[0];
    if (this._lastInVehicleUI !== this.inVehicle) {
      this._lastInVehicleUI = this.inVehicle;
      this.ui.icoMode.innerHTML = icon(this.inVehicle ? 'car' : 'foot', 14);
      this.ui.icoMode.classList.toggle('is-foot', !this.inVehicle);
      this.ui.icoDoor.innerHTML = icon(this.inVehicle ? 'doorExit' : 'doorEnter', 17);
      this.ui.carToggleLabel.textContent = this.inVehicle ? 'İN' : 'BİN';
      this.ui.btnToggleCar.classList.toggle('is-foot', !this.inVehicle);
      this.ui.btnToggleCar.classList.toggle('hidden', !this.inVehicle);
      this.skills.clearHeld();
      this._renderSkillBarStructure(true);
    }
    this.ui.modeLabel.textContent = this.inVehicle ? shortCarName : 'YAYA';

    const kmh = this.inVehicle
      ? Math.round(Math.abs(this.vehicle.speed) * 3.1)
      : Math.round(this.player.currentSpeed * 2.1);
    this.ui.speedReadout.textContent = `${kmh} KM/S`;

    const batPct = Math.round((this.vehicle.battery / this.vehicle.maxBattery) * 100);
    const hullPct = Math.round((this.vehicle.hull / this.vehicle.maxHull) * 100);
    const nitPct = Math.round(this.vehicle.nitro);
    const hpPct = Math.round(this.player.health);
    const stamPct = Math.round(this.player.stamina);

    this.ui.barBattery.style.width = `${batPct}%`;
    this.ui.valBattery.textContent = `${Math.round(this.vehicle.battery)}`;
    this.ui.barHull.style.width = `${hullPct}%`;
    this.ui.barHull.className = `meter-fill ${this.vehicle.broken ? 'f-alert' : 'f-ochre'}`;
    this.ui.valHull.textContent = this.vehicle.broken ? 'BOZUK' : `${Math.round(this.vehicle.hull)}`;
    this.ui.valHull.classList.toggle('is-broken', this.vehicle.broken);
    this.ui.barHealth.style.width = `${Math.min(100, Math.round((this.player.health / Math.max(1, this.player.maxHealth || PLAYER.MAX_HEALTH)) * 100))}%`;
    this.ui.valHealth.textContent = `${hpPct}`;
    this.ui.barNitro.style.width = `${nitPct}%`;
    this.ui.barNitro.classList.toggle('active', this.vehicle.nitroActive);
    this.ui.valNitro.textContent = `${nitPct}`;
    if (this.ui.nitroRow) {
      this.ui.nitroRow.classList.toggle('hidden', !this.inVehicle);
    }
    const nitroFull = this.inVehicle && nitPct >= 99;
    if (nitroFull && !this._wasNitroFull) {
      this._pulseMeter('nitro', 'NİTRO DOLU!');
    }
    this._wasNitroFull = nitroFull;
    if (this.ui.nitroRow) {
      this.ui.nitroRow.classList.toggle('is-nitro-full', nitroFull && !this.vehicle.nitroActive);
    }
    if (this.ui.nitroReadyTag) {
      const showReady = nitroFull && !this.vehicle.nitroActive;
      this.ui.nitroReadyTag.classList.toggle('hidden', !showReady);
      if (showReady) {
        const keyLbl = this.skills.getSkillKeyLabel('vehicle', 'veh_nitro') || 'SHIFT';
        this.ui.nitroReadyTag.textContent = `NİTRO DOLU · ${keyLbl}`;
      }
    }
    if (this.ui.boostVignette) {
      this.ui.boostVignette.classList.toggle('active', this.inVehicle && this.vehicle.nitroActive);
    }
    this.ui.staminaRow.classList.toggle('hidden', this.inVehicle);
    this.ui.barStamina.style.width = `${stamPct}%`;
    this.ui.barStamina.className = `meter-fill ${this.player.staminaExhausted ? 'f-alert' : 'f-moss'}`;
    this.ui.valStamina.textContent = `${stamPct}`;

    // Pet Dog HP Row
    if (this.ui.petRow && this.petDogs) {
      const pet = this.petDogs.activePet;
      const showPet = !!(pet && pet.alive);
      this.ui.petRow.classList.toggle('hidden', !showPet);
      if (showPet) {
        const petPct = Math.round((pet.hp / pet.maxHp) * 100);
        this.ui.barPet.style.width = `${petPct}%`;
        this.ui.valPet.textContent = `${pet.name.slice(0, 5)} ${Math.round(pet.hp)}`;
      }
    }

    // Vehicle Fire Alert Pill & 10s Spiked Bat Countdown Pill
    if (this.ui.fireAlertPill) {
      this.ui.fireAlertPill.classList.toggle('hidden', !VEHICLE_FIRE_ENABLED || !this.vehicle.onFire);
    }
    if (this.ui.batTimerPill && this.ui.batTimerVal) {
      const batActive = this.player.spikedBatTimer > 0;
      this.ui.batTimerPill.classList.toggle('hidden', !batActive);
      if (batActive) {
        this.ui.batTimerVal.textContent = `ÇİVİLİ SOPA ${this.player.spikedBatTimer.toFixed(1)}s`;
      }
    }

    // Checkpoint Clean-NPC Progress Pill
    if (this.ui.checkpointPill && this.ui.checkpointVal && this.checkpoints) {
      if (!CHECKPOINT_RESTRICTIONS_ENABLED) {
        this.ui.checkpointPill.classList.add('hidden');
      } else {
        this.ui.checkpointPill.classList.remove('hidden');
        const cleanCnt = this._getCleanPassengerCount();
        const nextGate = this.checkpoints.getNextGateInfo(focusPos.z);
        const req = nextGate ? nextGate.requiredCleanNpcs : FINAL_GOAL_REQUIRED_NPCS;
        const lbl = nextGate ? `SV.${nextGate.level}` : 'FİNAL';
        this.ui.checkpointVal.textContent = `${lbl} · TEMİZ NPC ${cleanCnt}/${req}`;
        this.ui.checkpointPill.classList.toggle('is-ready', cleanCnt >= req);
      }
    }

    // Combo Pill
    if (this.vehicle.comboCount >= 2 && this.vehicle.comboTimer > 0) {
      this.ui.comboPill.classList.remove('hidden');
      this.ui.comboCount.textContent =
        this.vehicle.comboCount >= 5 ? `x${this.vehicle.comboCount} SÜPER!` : `x${this.vehicle.comboCount} COMBO`;
      if (this.ui.comboGain && this._lastComboNitroGain > 0) {
        this.ui.comboGain.textContent = `+${this._lastComboNitroGain}% NİTRO`;
      }
      this.ui.comboPill.classList.toggle('tier-3', this.vehicle.comboCount >= 3 && this.vehicle.comboCount < 5);
      this.ui.comboPill.classList.toggle('tier-max', this.vehicle.comboCount >= 5);
      this.ui.comboBarFill.style.width = `${Math.round((this.vehicle.comboTimer / VEHICLE.COMBO_WINDOW) * 100)}%`;
    } else {
      this.ui.comboPill.classList.add('hidden');
      this.ui.comboPill.classList.remove('tier-3', 'tier-max');
    }

    this.ui.footStatusStrip.classList.toggle('hidden', this.inVehicle);
    if (!this.inVehicle) {
      const inFire = !!this.fireRings.isPointInside(this.player.position.x, this.player.position.z);
      let stealthState = 'noise';
      if (inFire) {
        stealthState = 'fire';
        this.ui.pillStealth.textContent = 'ATEŞ GÜVENLİ';
        this.ui.pillStealth.className = 'foot-pill is-fire';
      } else if (this.player.staminaExhausted) {
        stealthState = 'exhausted';
        this.ui.pillStealth.textContent = 'YORGUN';
        this.ui.pillStealth.className = 'foot-pill is-alert';
      } else if (this.player.isSilent) {
        stealthState = 'silent';
        this.ui.pillStealth.textContent = 'SESSİZ';
        this.ui.pillStealth.className = 'foot-pill is-silent';
      } else if (this.player.tauntTimer > 0) {
        stealthState = 'taunt';
        this.ui.pillStealth.textContent = 'TAUNT!';
        this.ui.pillStealth.className = 'foot-pill is-alert';
      } else {
        this.ui.pillStealth.textContent = `SES ${Math.round(this.player.noiseRadius)}m`;
        this.ui.pillStealth.className = 'foot-pill';
      }
      if (stealthState !== this._lastStealthState) {
        this._lastStealthState = stealthState;
        if (stealthState === 'silent' || stealthState === 'fire') {
          this._restartClassAnim(this.ui.pillStealth, 'is-state-pop', 400);
        }
      }

      const surfMap = {
        trail: 'PATİKA',
        offroad: 'YOL DIŞI',
        mud: 'ÇAMUR',
        swamp: 'BATAKLIK',
        tall_grass: 'YÜKSEK OT',
        rocky: 'KAYALIK',
        water: 'NEHİR',
      };
      const surfName = surfMap[this.player.currentSurface] || this.player.currentSurface.toUpperCase();
      this.ui.pillSurface.textContent = `${surfName} x${this.player.currentTerrainMult.toFixed(2)}`;
      this.ui.pillSurface.className = `foot-pill ${this.player.currentTerrainMult < 0.8 ? 'is-alert' : ''}`;
    }
    const lvCfg = getTerrainLevelConfig(this.level);
    if (this.ui.valLevel) this.ui.valLevel.textContent = `SEVİYE ${this.level}`;
    if (this.ui.valFriction) this.ui.valFriction.textContent = `x${lvCfg.frictionMult.toFixed(2)}`;
    if (this.ui.valTimeClock && this.ui.valTimePhase) {
      const tod = this.timeOfDay.state;
      this.ui.valTimeClock.textContent = tod.clockStr;
      this.ui.valTimePhase.textContent = tod.label;
      if (this.ui.timePlate) {
        this.ui.timePlate.classList.toggle('is-night', tod.darkness >= 0.65);
        this.ui.timePlate.classList.toggle('is-sunset', tod.darkness >= 0.25 && tod.darkness < 0.65);
      }
    }

    // Top-right Reputation & Run Loot Counters
    this.ui.valRep.textContent = `${this.reputation}`;
    if (this.ui.valLootScrap) this.ui.valLootScrap.textContent = `${this.runLoot.scrap || 0}`;
    if (this.ui.valLootMetal) this.ui.valLootMetal.textContent = `${this.runLoot.metal || 0}`;
    if (this.ui.valLootParts) this.ui.valLootParts.textContent = `${this.runLoot.parts || 0}`;
    if (this.ui.valLootFuel) this.ui.valLootFuel.textContent = `${this.runLoot.fuel || 0}`;
    const goalTargetZ = this.world?.militaryBase?.enterZ ?? this.activeLevelConfig?.goalZ ?? WORLD.GOAL_Z;
    const distToGoal = Math.max(0, Math.round(focusPos.z - goalTargetZ));
    this.ui.goalDist.textContent = `${distToGoal}m`;
    const hordeGap = Math.max(0, Math.round(this.hordeZ - focusPos.z));
    this.ui.hordeDist.textContent = `${hordeGap}m`;
    this.ui.hordeChip.classList.toggle('danger', hordeGap < 28);
    this._updateCompassAndPulse(focusPos, distToGoal, hordeGap, goalTargetZ);

    // Salvage Parts counter & Crew Radio Chat button
    if (this.ui.cntParts) this.ui.cntParts.textContent = `${this.inventory.parts ?? 0}`;
    if (this.ui.btnCrewChat) {
      const hasCrew = this.passengers.length > 0;
      this.ui.btnCrewChat.classList.toggle('hidden', !hasCrew);
      if (this.ui.crewChatCnt) this.ui.crewChatCnt.textContent = `${this.passengers.length}`;
    }

    // Context Prompt (Fire / Repair / Bridge / Extraction / Dog / Helper / Trader / EV / Gas / Survivor / Vehicle)
    this._updatePartDamageStrip();

    const nearExt = this._findNearbyExtractionZone(focusPos);
    const extThreats = nearExt ? this._countNearbyActiveThreats(focusPos, 11.5) : 0;
    const nearEnc = this.survivors.findNearbyEncounter(focusPos, 17);
    const nearTrader = this.traders ? this.traders.findNearbyOutpost(focusPos, 16) : null;
    const nearDog = this.petDogs ? this.petDogs.getNearestAdoptable(focusPos, 8.5) : null;
    const nearHelper = this.luckyHelpers ? this.luckyHelpers.getNearestAvailable(focusPos, 9.2) : null;
    const nearEV = this._findNearbyEVStation(focusPos);
    const nearGas = this._findNearbyGasStation(focusPos);
    const nearPart = !this.inVehicle && !this.carryingPart
      ? this.detachedParts.find(
        (dp) => Math.hypot(this.player.position.x - dp.pos.x, this.player.position.z - dp.pos.z) < 3.6
      )
      : null;
    const carDist = !this.inVehicle
      ? Math.hypot(this.player.position.x - this.vehicle.position.x, this.player.position.z - this.vehicle.position.z)
      : Infinity;

    // Mode-Aware 4-Slot Skill Bar live state
    this._updateSkillBarState(carDist);

    const nearGarage = this._findNearbyFieldGarage(focusPos);
    let promptHtml = '';
    if (nearGarage && !this.extinguishAnim && !this.repairAnim) {
      promptHtml = `${icon('wrench', 16)}<span>SAHA GARAJI — [F] Araç Değiştir · Geliştir · Tamir</span>`;
    } else if (!this.inVehicle && this.extinguishAnim) {
      const pct = Math.round((this.extinguishAnim.t / this.extinguishAnim.duration) * 100);
      promptHtml = `${icon('extinguisher', 16)}<span>Yangın Söndürülüyor... %${pct}</span>`;
    } else if (!this.inVehicle && this.repairAnim) {
      const pct = Math.round((this.repairAnim.t / this.repairAnim.duration) * 100);
      promptHtml = `${icon('wrench', 16)}<span>Bijon Anahtarıyla Tamir Ediliyor... %${pct}</span>`;
    } else if (!this.inVehicle && this.vehicle.flipAnim) {
      promptHtml = `${icon('flip', 16)}<span>Araç Ekiple Tekerleklerine Çevriliyor...</span>`;
    } else if (VEHICLE_FIRE_ENABLED && !this.inVehicle && this.vehicle.onFire && carDist <= 5.8) {
      promptHtml = `${icon('extinguisher', 16)}<span>ARAÇ YANIYOR! [F] Yangın Tüpüyle Söndür${this.perks.has('firefighter') ? ' (İtfaiyeci Hızlı!)' : ''}</span>`;
    } else if (VEHICLE_FIRE_ENABLED && this.inVehicle && this.vehicle.onFire) {
      promptHtml = `${icon('fire', 16)}<span>ARAÇ YANIYOR! [E] Araçtan inip [F] ile söndür!</span>`;
    } else if (!this.inVehicle && this.bridge.isPlayerNearValve(this.player.position)) {
      promptHtml = `${icon('scrap', 16)}<span>Köprü Vanası — [F] Asma Köprüyü İndir</span>`;
    } else if (this.inVehicle && this.bridge.isVehicleNearBridge(this.vehicle.position)) {
      promptHtml = `${icon('horde', 16)}<span>Köprü Kalkık! [E] Araçtan inip sağdaki kırmızı vanayı [F] ile çevir</span>`;
    } else if (nearExt) {
      promptHtml = extThreats > 0
        ? `${icon('horde', 16)}<span>${nearExt.name} TEHLİKEDE! (${extThreats} zombi yakın — önce temizle)</span>`
        : `${icon('extract', 16)}<span>${nearExt.name} — [F] Güvenli Tahliye (${this.isBaseUnlocked() ? 'Ganimetle Garaja Dön' : 'Ganimeti Sakla'})</span>`;
    } else if (this.inVehicle && this.vehicle.isFlipped) {
      promptHtml = `${icon('flip', 16)}<span>Araç Ters Döndü! [E] İnip [F] ile Ekibinle Çevir</span>`;
    } else if (!this.inVehicle && this.carryingPart && carDist <= 5.6) {
      promptHtml = `${icon('wrench', 16)}<span>[F] ${this.carryingPart.label} Tak &amp; Tamir Et</span>`;
    } else if (nearPart) {
      promptHtml = `${icon('wrench', 16)}<span>[F] Düşen ${nearPart.label} Parçasını Al</span>`;
    } else if (nearDog) {
      promptHtml = `${icon('dog', 16)}<span>Dost Köpek ${nearDog.name} — [F] Yanına Al (+8 İtibar)</span>`;
    } else if (nearHelper) {
      promptHtml = `${icon('bat', 16)}<span>${nearHelper.name} (Şanslı Yardımcı) — [F] 10sn Çivili Sopa Al</span>`;
    } else if (nearTrader) {
      promptHtml = `${icon('trader', 16)}<span>${TRADER_NPC.name} (${nearTrader.cfg.label}) — [F] Takas &amp; Sohbet</span>`;
    } else if (nearEV) {
      promptHtml = `${icon('battery', 16)}<span>EV Dolum İstasyonu — [F] Hızlı Şarj (+%${nearEV.chargeAmount})</span>`;
    } else if (nearGas) {
      promptHtml = `${icon('scrap', 16)}<span>Benzinlik — [F] Acil Yakıt &amp; Tamir Kiti Al</span>`;
    } else if (nearEnc) {
      promptHtml = `${icon(nearEnc.cfg.roleIcon, 16)}<span>${nearEnc.cfg.name} sesleniyor — [F] Yüz Yüze Konuş</span>`;
    } else if (!this.inVehicle && this.player.spikedBatTimer > 0) {
      promptHtml = `${icon('bat', 16)}<span>Çivili Sopa Aktif (${this.player.spikedBatTimer.toFixed(1)}s) — Sol Tık veya [F] Savur!</span>`;
    } else if (!this.inVehicle && this.vehicle.broken && carDist <= PLAYER.ENTER_EXIT_RADIUS + 1.6 && this.detachedParts.length > 0 && this.inventory.scrap <= 0) {
      promptHtml = `${icon('scrap', 16)}<span>Kopan ${this.detachedParts[0].label} yerde! Yaklaşıp [R] ile alıp araca tak</span>`;
    }
    this._setContextPrompt(promptHtml);
  }

  _step(dt) {
    // Freeze world simulation cleanly when paused or configuring skills
    if (this.state === 'paused' || this.state === 'skills') {
      this.sound.updateEngine(0, false, false);
      this._hideWorldPrompts();
      this.fpLook?.sync();
      return;
    }

    this.elapsedTime += dt;

    // Oyun ve Üs haritasında imleç kilidi / gizleme senkronizasyonu
    this.fpLook.sync();

    if (this.state === 'fieldGarage') {
      this._updateFieldGarageScene(dt);
      return;
    }

    if (this.state === 'garage') {
      this.sound.updateEngine(0, false, false);
      this._hideWorldPrompts();
      const viewState = {
        turntable: this.garageTurntable,
        wideOverview: this.garageWideView,
        cockpitPreview: this.garageCockpitPreview,
        dragging: this.garageDragging,
        orbitYaw: this.garageOrbitYaw,
        orbitPitch: this.garageOrbitPitch,
        orbitDist: this.garageOrbitDist,
      };
      this.garageBase.update(dt, this.camera, this.cameraRig, this.input, viewState);
      this.garageOrbitYaw = viewState.orbitYaw;
      if (!this.garageCockpitPreview) {
        const gv = this.garageBase.vehicle;
        this._garageFocus = this._garageFocus || new THREE.Vector3();
        this._garageFocus.copy(gv.position);
        this._garageFocus.y += 1.0;
        this._garageExclude = this._garageExclude || new Set();
        this._garageExclude.clear();
        this._garageExclude.add(gv.group);
        this.occluder.update(this.camera.position, this._garageFocus, [this.garageBase.scene], {
          camera: this.camera,
          exclude: this._garageExclude,
          spread: 1.3,
          dt,
        });
      } else if (this.occluder.hidden.size) {
        this.occluder.restoreAll();
      }
      return;
    }

    if (this.state === 'cabin_ui') {
      this.sound.updateEngine(0, false, false);
      this._hideWorldPrompts();
      this.cabinInterior.updateWorkshopMenu(dt, this.camera);
      return;
    }

    if (this.state === 'cabin') {
      this.sound.updateEngine(0, false, false);
      this._hideWorldPrompts();
      this._cabinDoorCooldown = Math.max(0, (this._cabinDoorCooldown || 0) - dt);
      this.cabinInterior.updatePlayable(dt, this.camera, this.cameraRig, this.input);
      if (this._cabinDoorCooldown <= 0 && this.cabinInterior.isAtExitDoor(this.cabinInterior.player.position)) {
        this.exitCabinToYard();
        return;
      }
      this._updateCabinHUD();
      this._updateCabinCallouts();
      return;
    }

    if (this.state === 'base') {
      this._hideWorldPrompts();
      this._cabinCooldown = Math.max(0, (this._cabinCooldown || 0) - dt);
      this._gateCooldown = Math.max(0, (this._gateCooldown || 0) - dt);
      this.garageBase.updatePlayable(dt, this.camera, this.cameraRig, this.input, this.baseInVehicle);

      const baseVeh = this.garageBase.vehicle;
      const basePly = this.garageBase.player;
      const baseEffMax = baseVeh.getEffectiveStats().maxSpeed;
      this.sound.updateEngine(
        (baseVeh.speed / Math.max(1, baseEffMax)) * (baseVeh.nitroActive ? 1.25 : 1),
        this.baseInVehicle,
        false
      );

      // Kulübe kapısına yürüyünce gerçek 3B Bilim Kulübesi iç mekanına girilir
      if (!this.baseInVehicle && this._cabinCooldown <= 0 && this.garageBase.isPlayerNearCabinDoor(basePly.position)) {
        this.enterCabinInterior();
        return;
      }
      // Araçla Kuzey Sefer Kapısından geçince seçili bölüme çıkılır
      if (this.baseInVehicle && this._gateCooldown <= 0 && this.garageBase.isInExitGate(baseVeh.position)) {
        this.ui.hud.classList.remove('is-base-mode');
        this._baseCalloutEls = null;
        this.deployToLevel({ playIntroIfFirst: true });
        return;
      }

      this._updateBaseHUD();
      this._updateBaseCallouts();
      return;
    }

    for (let i = 0; i < this.world.animatedFlames.length; i++) {
      const fl = this.world.animatedFlames[i];
      if (fl.parent && fl.parent.parent && !fl.parent.parent.visible) continue;
      fl.scale.y = 0.85 + Math.sin(this.elapsedTime * 11 + i) * 0.22;
      fl.rotation.y += dt * 2.5;
    }
    for (let i = 0; i < this.world.pickups.length; i++) {
      const p = this.world.pickups[i];
      if (p.collected || (p.mesh.parent && !p.mesh.parent.visible)) continue;
      p.mesh.position.y = p.baseY + Math.sin(this.elapsedTime * 2.8 + i) * 0.16;
      p.mesh.rotation.y += dt * 1.1;
    }
    this.bridge.update(dt, this.elapsedTime, this.particles, this.sound);

    const focusPos = this.inVehicle ? this.vehicle.position : this.player.position;
    this.survivors.update(dt, this.elapsedTime, focusPos, this.zombies.zombies, this.activeEncounter);
    if (this.traders) this.traders.update(dt, this.elapsedTime, focusPos, this.activeTraderOutpost);
    if (this.luckyHelpers) this.luckyHelpers.update(dt, this.elapsedTime, focusPos, this.activeLuckyHelper);

    let doorOverridePose = null;
    if (this.state === 'playing') {
      this.runTime += dt;
      this._carSiegeBudget = Math.min(14, (this._carSiegeBudget ?? 14) + 8 * dt);
      if (this._ejectGraceTimer > 0) this._ejectGraceTimer = Math.max(0, this._ejectGraceTimer - dt);
      {
        const gz = this.activeLevelConfig?.goalZ ?? WORLD.GOAL_Z;
        const prog = THREE.MathUtils.clamp((WORLD.START_Z - focusPos.z) / (WORLD.START_Z - gz), 0, 1);
        this._applyWeatherSchedule(prog, false);
      }
      this.weather?.update(dt, focusPos, this.camera);
      const zone = this._updateZoneAtmosphere(dt, focusPos.z);
      if (this.world?.fieldGarages) {
      updateFieldGarages(this.world.fieldGarages, this.elapsedTime, focusPos);
      this._announceFieldGarages(focusPos);
    }
    this.world?.streetLamps?.update(dt, focusPos, this.effectiveDarkness ?? 0);

      if (this.doorAnim) {
        this.doorAnim.t += dt;
        const u = Math.min(1, this.doorAnim.t / this.doorAnim.duration);
        const doorSwing = u < 0.45 ? u / 0.45 : Math.max(0, 1 - (u - 0.45) / 0.55);
        this.vehicle.setDoorOpenProgress(doorSwing);
        const moveT = THREE.MathUtils.smoothstep(u, 0.18, 0.82);

        if (this.doorAnim.type === 'exit') {
          this.player.position.lerpVectors(this.doorAnim.startPos, this.doorAnim.endPos, moveT);
          this.player.group.position.copy(this.player.position);
          this.player.walkCycle += dt * 10;
          if (this.cameraRig.mode === 'fp') {
            const eye = new THREE.Vector3().lerpVectors(this.doorAnim.poses.insideEye, this.doorAnim.poses.outsideEye, moveT);
            const look = this.doorAnim.poses.lookFwd.clone().lerp(
              this.doorAnim.poses.outsideEye.clone().add(new THREE.Vector3(-Math.sin(this.vehicle.yaw) * 10, 0, -Math.cos(this.vehicle.yaw) * 10)),
              moveT
            );
            doorOverridePose = { eye, look };
          }
          if (u >= 1) {
            this.inVehicle = false;
            this.vehicle.setDoorOpenProgress(0);
            this.player.group.visible = true;
            this.doorAnim = null;
            this.tutorial?.notify('exitVehicle');
            this.showToast('Araçtan indin. Yaya yürürken zombiler seni daha geç fark eder.', 'foot');
          }
        } else {
          this.player.position.lerpVectors(this.doorAnim.startPos, this.doorAnim.endPos, moveT);
          this.player.group.position.copy(this.player.position);
          this.player.walkCycle += dt * 10;
          if (this.cameraRig.mode === 'fp') {
            const eye = new THREE.Vector3().lerpVectors(this.doorAnim.poses.outsideEye, this.doorAnim.poses.insideEye, moveT);
            const look = this.doorAnim.poses.lookFwd.clone();
            doorOverridePose = { eye, look };
          }
          if (u >= 1) {
            this.inVehicle = true;
            this.player.hideInVehicle();
            this.vehicle.setDoorOpenProgress(0);
            this.vehicle.setDriverVisible(this.cameraRig.mode !== 'fp');
            this.vehicle.setHandsVisible(true);
            this.doorAnim = null;
            this.tutorial?.notify('enterVehicle');
            this.showToast(`${this.vehicle.spec.name} aracına bindin.`, 'car');
          }
        }
      }

      // Animated Lug-Wrench (Bijon Anahtarı) Field Repair Sequence
      if (this.repairAnim) {
        this.repairAnim.t += dt;
        this.repairAnim.sparkTimer -= dt;
        if (this.repairAnim.sparkTimer <= 0) {
          this.repairAnim.sparkTimer = 0.25;
          this.sound.playWrenchTurn();
          const sparkPos = this.player.position.clone().lerp(this.vehicle.position, 0.5);
          sparkPos.y = this.vehicle.position.y + 0.65;
          this.particles.spawnBurst(sparkPos, 0xfacc15, 5);
        }
        if (this.repairAnim.t >= this.repairAnim.duration) {
          const pk = this.repairAnim.partKey;
          this.vehicle.repairPart(pk, 100);
          if (this.vehicle.broken && this.vehicle.hull <= 0) {
            this.vehicle.repair(35);
          }
          this.player.setRepairAnim(false);
          this.carryingPart = null;
          this.repairAnim = null;
          this.sound.playUseItem();
          this.spawnComicPopup(this.vehicle.position, `${(VEHICLE_PART_META[pk] || pk).toUpperCase()} TAMİR!`, '#a7de63', 'is-combo');
          this._flyWorldGainToHud(this.vehicle.position, this.ui.hullRow, {
            color: '#e08d22',
            glow: 'rgba(224,141,34,0.8)',
            count: 2,
            onArrive: () => this._pulseMeter('hull', 'TAMİR!'),
          });
          this.showToast(`${VEHICLE_PART_META[pk] || pk} tamir edildi ve takıldı!`, 'wrench');
        }
      }

      // Animated Fire Extinguisher Sequence (söndürme mekaniği)
      if (this.extinguishAnim) {
        this.extinguishAnim.t += dt;
        this.extinguishAnim.sprayTimer -= dt;
        if (this.extinguishAnim.sprayTimer <= 0) {
          this.extinguishAnim.sprayTimer = 0.16;
          this.sound.playExtinguishSpray();
          this.particles.spawnExtinguisherFoam(this.player.position, this.vehicle.getHoodWorldPosition(), 6);
        }
        if (this.extinguishAnim.t >= this.extinguishAnim.duration) {
          this.vehicle.extinguishFire(100);
          this.player.setExtinguishAnim(false);
          this.extinguishAnim = null;
          this.reputation += 5;
          this.sound.playUseItem();
          this.spawnComicPopup(this.vehicle.position, 'YANGIN SÖNDÜRÜLDÜ! +5 İTİBAR', '#7ae6de');
          this.showToast('Araçtaki alevler söndürüldü! Tekrar yola çıkabilirsin.', 'extinguisher');
        }
      }

      // Active burning vehicle hood flames
      if (VEHICLE_FIRE_ENABLED && this.vehicle.onFire) {
        this.fireParticleTimer -= dt;
        if (this.fireParticleTimer <= 0) {
          this.fireParticleTimer = 0.12;
          this.particles.spawnVehicleFire(this.vehicle.getHoodWorldPosition(), 3);
        }
      }

      // Detached Fallen Vehicle Parts Physics
      for (let i = 0; i < this.detachedParts.length; i++) {
        const dp = this.detachedParts[i];
        const floorY = getTerrainHeight(dp.pos.x, dp.pos.z) + 0.28;
        if (dp.pos.y > floorY || dp.vel.y > 0) {
          dp.vel.y -= 18 * dt;
          dp.pos.addScaledVector(dp.vel, dt);
          dp.mesh.rotation.x += dp.rotVel * dt;
          dp.mesh.rotation.z += dp.rotVel * 0.7 * dt;
          if (dp.pos.y <= floorY) {
            dp.pos.y = floorY;
            dp.vel.y = 0;
            dp.vel.x *= 0.4;
            dp.vel.z *= 0.4;
          }
        } else {
          dp.vel.x *= Math.exp(-6 * dt);
          dp.vel.z *= Math.exp(-6 * dt);
          dp.pos.x += dp.vel.x * dt;
          dp.pos.z += dp.vel.z * dt;
        }
        dp.holder.position.copy(dp.pos);
      }

      if (this.inVehicle && !this.doorAnim && this.cameraRig.mode === 'fp') {
        this.cameraRig.updateHeadLookFromInput(dt, this.input);
      }

      const levelCfg = getTerrainLevelConfig(this.level);
      if (this._propWarnCooldown > 0) this._propWarnCooldown = Math.max(0, this._propWarnCooldown - dt);
      const driveInput =
        this.inVehicle && !this.doorAnim
          ? {
            forward: this.input.forward,
            backward: this.input.backward,
            left: this.input.left,
            right: this.input.right,
            sprint: false,
            nitro: this.skills.isSkillHeld('vehicle', 'veh_nitro'),
            drift: this.skills.isSkillHeld('vehicle', 'veh_drift'),
          }
          : {
            forward: false,
            backward: false,
            left: false,
            right: false,
            sprint: false,
            nitro: false,
            drift: false,
          };
      this.vehicle.update(
        dt,
        driveInput,
        this.inVehicle && !this.doorAnim,
        this.world.colliders,
        this.perks,
        this.passengers.length,
        this.elapsedTime,
        {
          onPropBreak: (prop, smashed, reason) => {
            const isStoneLike =
              prop.kind === 'boulder' ||
              prop.kind === 'spike_barricade' ||
              prop.kind === 'chained_gate' ||
              prop.kind === 'log_blockade';
            if (smashed) {
              if (isStoneLike) this.sound.playCarCrashStone(0.75);
              else this.sound.playCarCrash(0.65);
              this.sound.playBonk();
              this.cameraRig.shake(0.32, 0.16);
              this.particles.spawnBurst(prop.mesh.position, prop.debrisColor || 0xfacc15, 10);
              const tagMap = {
                wreck_car: 'HURDA UÇTU!',
                spike_barricade: 'BARİKAT PARÇALANDI!',
                chained_gate: 'ZİNCİR KOPTU!',
                log_blockade: 'KÜTÜK PARÇALANDI!',
                boulder: 'KAYA DAĞILDI!',
                oil_barrels: 'VARİLLER UÇTU!',
                crate_barricade: 'SANDIKLAR KIRILDI!',
              };
              this.spawnComicPopup(prop.mesh.position, tagMap[prop.kind] || 'PARÇALANDI!', '#facc15');
            } else {
              if (isStoneLike) this.sound.playCarCrashStone(0.6);
              else this.sound.playCarCrash(0.5);
              this.cameraRig.shake(0.26, 0.14);
              if (reason && this._propWarnCooldown <= 0) {
                this._propWarnCooldown = 1.4;
                this.spawnComicPopup(prop.mesh.position, 'YÜKSELTME LAZIM!', '#f28b7c');
                this.showToast(reason, 'wrench');
              }
            }
          },
          onCrashImpact: (impactSpd, zone) => {
            this.postFX.addDamage(THREE.MathUtils.clamp(impactSpd / 30, 0.15, 0.5));
            this.sound.playCarCrash(THREE.MathUtils.clamp(impactSpd / 14, 0.55, 1.25));
            this.cameraRig.shake(0.5, 0.22);
            this._applyImpactPartDamage(impactSpd, zone);
            this._triggerCrewEventSubtitle('crash');
          },
          onVehicleCrash: (impactSpd, collider, zone = 'front') => {
            const intensity = THREE.MathUtils.clamp(impactSpd / 16, 0.45, 1.2);
            if (collider && (collider.kind === 'boulder' || collider.kind === 'cliff' || collider.radius >= 1.8)) {
              this.sound.playCarCrashStone(intensity);
            } else {
              this.sound.playCarCrash(intensity);
            }
            this.cameraRig.shake(0.26 * intensity, 0.14);
            if (impactSpd > 10.5) {
              this._applyImpactPartDamage(impactSpd * 0.85, zone);
            }
            if (impactSpd > 6.5) {
              this._triggerCrewEventSubtitle('crash');
            }
          },
          onFireBreakdown: () => {
            this._handleVehicleBreakdown();
            this.showToast('Yangın aracı devre dışı bıraktı! Önce [F] ile söndür, sonra tamir et.', 'fire');
          },
          onRolloverLand: (impactVel, flipped, landedCleanFlip) => {
            if (landedCleanFlip) {
              this.sound.playNitroBurst();
              this.sound.playCombo(6);
              this.particles.spawnBurst(this.vehicle.position, 0x38f2ff, 14);
              this.spawnComicPopup(this.vehicle.position, 'MÜKEMMEL TAKLA! NİTRO %100!', '#38f2ff', 'is-big');
              this._flyWorldGainToHud(this.vehicle.position, this.ui.nitroRow, {
                color: '#38f2ff',
                glow: 'rgba(56,242,255,0.9)',
                count: 4,
                onArrive: () => this._pulseMeter('nitro', 'FULL NİTRO!'),
              });
              const nitroCard = this._findSkillCardEl('veh_nitro');
              if (nitroCard && nitroCard.classList.contains('skill-card')) {
                this._flyWorldGainToHud(this.vehicle.position, nitroCard, {
                  color: '#f97316',
                  glow: 'rgba(249,115,22,0.85)',
                  count: 2,
                  onArrive: () => this._restartClassAnim(nitroCard, 'is-gain-pop', 440),
                });
              }
              return;
            }
            if (impactVel > 3.5 || flipped) {
              this.sound.playCarCrash(THREE.MathUtils.clamp(impactVel / 10, 0.55, 1.25));
              this.cameraRig.shake(0.55, 0.26);
              this._applyImpactPartDamage(impactVel + (flipped ? 10 : 3), 'rollover');
            }
            if (flipped) {
              this.showToast('Araç takla atıp ters döndü! [E] ile inip [F] ile ekibinle çevir.', 'flip');
            }
          },
          onFlipComplete: () => {
            this._clearFlipHelpers();
            this.particles.spawnDust(this.vehicle.position, 4, 0xd6cab2);
            this.sound.playBonk();
            this.spawnComicPopup(this.vehicle.position, 'ARAÇ DÜZELDİ!', '#a7de63');
            this.showToast('Araç tekerleklerine oturdu! Ekip geri bindi.', 'flip');
          },
        },
        levelCfg.frictionMult
      );
      if (this.vehicle.flipAnim && this.flipHelpers.length > 0) {
        const pump = Math.sin(this.elapsedTime * 12) * 0.24;
        this.flipHelpers.forEach((h) => {
          h.userData.armL.rotation.x = -1.35 - pump;
          h.userData.armR.rotation.x = -1.35 - pump;
        });
      }
      if (this.vehicle.nitroActive && !this.vehicle._wasNitroActive) {
        this.sound.playNitroBurst();
      }
      this.vehicle._wasNitroActive = this.vehicle.nitroActive;

      this._updatePointerAim();

      if (!this.inVehicle && this.player.isMoving && this.player.currentSurface === 'mud') {
        this._footSplashTimer -= dt;
        if (this._footSplashTimer <= 0) {
          this._footSplashTimer = this.player.isSprinting ? 0.14 : 0.24;
          this.particles.spawnFootSplash(this.player.position, 0x523b26, 2);
        }
      }

      this.bottles.update(dt, this.zombies.zombies, {
        onDirectHit: (zombie, hitPos, dirX, dirZ) => {
          this.sound.playBottleSmash();
          this.sound.playZombieDamage(false);
          this.particles.spawnGlassShatter(hitPos, 9);
          this.particles.spawnBurst(hitPos, 0xfacc15, 6);
          this.zombies.applyBottleHit(zombie, BOTTLE.STUN_DURATION, dirX, dirZ, BOTTLE.DIRECT_DAMAGE);
          if (zombie.state === 'ko') {
            if (zombie.isTurnedPetDog) {
              this.showToast(`Zombiye dönüşen ${zombie.turnedPetName} durduruldu...`, 'dog');
              this.decisionLog.push(`Zombiye dönüşen ${zombie.turnedPetName} durduruldu.`);
            } else if (zombie.isInfectedNpc) {
              this.reputation += 8;
              this.spawnComicPopup(zombie.pos.clone().add(new THREE.Vector3(0, 0.8, 0)), '+8 İTİBAR', '#4ade80');
              this._pulseReputation(8);
            }
          }
          this.spawnComicPopup(
            zombie.pos,
            zombie.state === 'ko' ? 'DEVİRDİN!' : `STUN ${BOTTLE.STUN_DURATION.toFixed(1)}s`,
            '#facc15',
            'is-combo'
          );
          this._pulseSkillTarget('foot_bottle', 'İSABET!', 'bottle');
        },
        onGroundShatter: (landPos) => {
          this.sound.playBottleSmash();
          this.particles.spawnGlassShatter(landPos, 8);
          this.zombies.notifySoundDistraction(landPos, BOTTLE.SOUND_RADIUS, BOTTLE.DISTRACT_DURATION);
        },
      });
      this.fireRings.update(dt, this.elapsedTime, this.particles);

      updateWorldProps(this.world, dt, this.elapsedTime);
      this.waterfallMistTimer -= dt;
      if (this.waterfallMistTimer <= 0 && this.world.waterfalls) {
        this.waterfallMistTimer = 0.18;
        for (const wf of this.world.waterfalls) {
          if (Math.abs(wf.pos.z - focusPos.z) < 95) {
            this.particles.spawnWaterSplash(wf.pos, 2);
          }
        }
      }
      this.tireTracks.update(dt, this.vehicle);
      if (this.inVehicle && this.vehicle.nitroActive) {
        this.nitroFlameTimer -= dt;
        if (this.nitroFlameTimer <= 0) {
          this.nitroFlameTimer = 0.045;
          const backDir = new THREE.Vector3(Math.sin(this.vehicle.yaw), 0, Math.cos(this.vehicle.yaw));
          this.vehicle.getExhaustWorldPositions().forEach((pos) => {
            this.particles.spawnNitroFlame(pos, backDir, 2, this.vehicle.upgrades.dualExhaust);
          });
        }
      }

      if (!this.doorAnim) {
        const footInput =
          this.repairAnim || this.extinguishAnim || this.vehicle.flipAnim
            ? { forward: false, backward: false, left: false, right: false, sprint: false }
            : {
              forward: this.input.forward,
              backward: this.input.backward,
              left: this.input.left,
              right: this.input.right,
              sprint: this.input.sprint && !this.skills.isKeyBoundInMode('foot', 'Shift'),
            };
        this.player.update(
          dt,
          footInput,
          this.cameraRig.mode,
          this.world.colliders,
          this.vehicle,
          this.perks
        );
        // Subtle procedural footsteps when walking or sprinting on foot
        if (!this.inVehicle && this.player.isMoving && !this.repairAnim && !this.extinguishAnim && !this.vehicle.flipAnim) {
          this.footstepTimer -= dt;
          if (this.footstepTimer <= 0) {
            this.footstepTimer = this.player.isSprinting ? 0.28 : 0.42;
            this.sound.playFootstep(this.player.isSprinting);
          }
        }
      }
      const rearWheels = this.vehicle.getRearWheelWorldPositions();
      if (this.inVehicle && this.vehicle.airY <= 0.05 && !this.vehicle.isFlipped && rearWheels.length > 0) {
        const needTrack =
          this.vehicle.isDrifting ||
          this.vehicle.isLaunching ||
          this.vehicle.isHardBraking ||
          (this.vehicle.currentSurface === 'mud' && Math.abs(this.vehicle.speed) > 2.0);
        if (needTrack) {
          this.trackTimer -= dt;
          if (this.trackTimer <= 0) {
            this.trackTimer = 0.055;
            const isMud = this.vehicle.currentSurface === 'mud';
            rearWheels.forEach((rw) => this.particles.spawnTireTrack(rw, rw.yaw, isMud));
          }
        }
        if (this.vehicle.isDrifting || this.vehicle.isLaunching || this.vehicle.isHardBraking) {
          this.tireSmokeTimer -= dt;
          if (this.tireSmokeTimer <= 0) {
            this.tireSmokeTimer = this.vehicle.nitroActive ? 0.04 : 0.065;
            rearWheels.forEach((rw) => {
              this.particles.spawnTireSmoke(rw, this.vehicle.nitroActive ? 2 : 1, this.vehicle.nitroActive);
            });
          }
        }
      }
      if (this.inVehicle && Math.abs(this.vehicle.speed) > 2.2 && this.vehicle.currentSurface !== 'trail' && rearWheels.length > 0) {
        this.dustTimer -= dt;
        if (this.dustTimer <= 0) {
          this.dustTimer = this.vehicle.currentSurface === 'mud' ? 0.065 : 0.09;
          rearWheels.forEach((rw) => {
            if (this.vehicle.currentSurface === 'water') {
              this.particles.spawnWaterSplash(rw, 4);
            } else if (Math.abs(this.vehicle.speed) > 3.5) {
              if (this.vehicle.currentSurface === 'mud') {
                this.particles.spawnMudSplash(rw, 1);
              } else if (this.vehicle.currentSurface === 'rocky') {
                this.particles.spawnDust(rw, 1, 0xb5b2b8);
              } else if (this.vehicle.currentSurface === 'offroad') {
                this.particles.spawnDust(rw, 1, 0x9bb556);
              }
            }
          });
        }
      } else if (!this.inVehicle && this.player.isMoving) {
        const dzRiver = Math.abs(this.player.position.z - RIVER_CONFIG.Z);
        const onLoweredBridge =
          this.bridge.isLowered &&
          getDistanceToRoad(this.player.position.x, this.player.position.z) <=
          getTrailHalfWidth(this.player.position.z) + 1.2;
        if (dzRiver < RIVER_CONFIG.HALF_WIDTH - 0.8 && !onLoweredBridge) {
          this.footSplashTimer -= dt;
          if (this.footSplashTimer <= 0) {
            this.footSplashTimer = 0.24;
            this.particles.spawnWaterSplash(this.player.position, 4);
          }
        }
      }

      const goalZ = this.activeLevelConfig?.goalZ ?? WORLD.GOAL_Z;
      const progress = THREE.MathUtils.clamp((WORLD.START_Z - focusPos.z) / (WORLD.START_Z - goalZ), 0, 1);
      const hordeSpeed =
        (HORDE.BASE_SPEED + progress * HORDE.SPEED_PER_PROGRESS) *
        (this.activeLevelConfig?.hordeSpeedMult || levelCfg.hordeSpeedMult || 1.0) *
        this._getDifficultyMult('hordeSpeedMult') *
        (this.tutorial?.hordeMult ?? 1);
      this.hordeZ -= hordeSpeed * dt;
      if (this.hordeZ - focusPos.z > HORDE.MAX_CATCHUP_GAP) {
        this.hordeZ = focusPos.z + HORDE.MAX_CATCHUP_GAP;
      }
      // Final savunmasında sürü duvarı üs kapısının dışında birikir
      if (this.finale.active && this.world.militaryBase) {
        this.hordeZ = Math.max(this.hordeZ, this.world.militaryBase.gateZ + 14);
      }
      if (this.inVehicle) {
        const sp = Math.abs(this.vehicle.speed);
        if (sp > this.runStats.topSpeed) this.runStats.topSpeed = sp;
        if (sp * 3.1 >= 110) this.achievements.unlock('speed_demon');
      }

      if (this._hordeRevealPending && !this.doorAnim) {
        this._hordeRevealPending = false;
        this._hordeRevealT = 0;
        this.showToast('SÜRÜ PEŞİNDE! Durma, Tahliye Tepesi yönüne sür!', 'warning');
        this.sound.playHowlerScream?.();
        this.cameraRig.shake?.(0.25, 0.6);
      }
      this.tutorial?.update(dt);
      this.hordeWall?.update(dt, this.hordeZ, focusPos, {
        darkness: this.effectiveDarkness ?? 0,
        active: true,
        forceVisible: this._hordeRevealT >= 0,
      });
      this.zombies.update(
        dt,
        focusPos,
        this.inVehicle,
        this.vehicle,
        this.world.colliders,
        this.hordeZ,
        zone.zombieSpeedMult *
          (this.activeLevelConfig?.zombieSpeedMult || levelCfg.zombieSpeedMult || 1.0) *
          this._getDifficultyMult('zombieSpeedMult'),
        {
          onHowlerScream: (howler, howlRadius, alertedCount) => {
            this.sound.playHowlerScream();
            this.particles.spawnSonicRing(howler.pos, howlRadius, 0xf43f5e);
            this.spawnComicPopup(howler.pos, alertedCount > 0 ? `ULUMA +${alertedCount}!` : 'ULUMA!', '#f43f5e');
          },
          onPyroFlame: (pyro, tPos, inVeh) => {
            this.sound.playFlameWhoosh();
            const targetPt = inVeh ? this.vehicle.getHoodWorldPosition() : tPos;
            this.particles.spawnFlameJet(pyro.pos, targetPt, 16);
            this.cameraRig.shake(0.32, 0.18);
            const distCar = Math.hypot(pyro.pos.x - this.vehicle.position.x, pyro.pos.z - this.vehicle.position.z);
            if (inVeh || distCar < 14.5) {
              if (VEHICLE_FIRE_ENABLED) {
                const newlyIgnited = this.vehicle.igniteFire(100);
                if (newlyIgnited) {
                  this.sound.playFireIgnite();
                  this.spawnComicPopup(this.vehicle.position, 'ARAÇ YANIYOR!', '#ff5500');
                  this.showToast('Alev zombisi aracı tutuşturdu! [E] İn ve [F] ile söndür!', 'fire');
                  this._triggerCrewEventSubtitle('vehicle_fire');
                }
              } else {
                const broke = this.vehicle.takeDamage(5, true);
                this.spawnComicPopup(this.vehicle.position, '-5 ALEV', '#f97316');
                if (broke) this._handleVehicleBreakdown();
              }
            }
            if (!inVeh) {
              const distP = Math.hypot(pyro.pos.x - this.player.position.x, pyro.pos.z - this.player.position.z);
              if (distP < 13.8 && !this.player.isDashing) {
                this.player.takeDamage(12);
                this.postFX.addDamage(0.7);
                this.sound.playPlayerDamage();
                this.spawnComicPopup(this.player.position, '-12 ALEV', '#f97316');
              }
            }
          },
          onVehicleBonk: (z, killed) => {
            if (killed) this.tutorial?.notify('zombieKilled');
            const { combo, nitroGain } = this.vehicle.registerZombieHit();
            if (combo > this.runStats.maxCombo) this.runStats.maxCombo = combo;
            if (killed) this.achievements.unlock('first_blood');
            if (combo >= 10) this.achievements.unlock('combo10');
            if (killed && z.variant?.id === 'riot') this.achievements.unlock('riot_down');
            const heavyHit = z.classType === 'behemoth' || z.variant.id === 'bruiser' || Math.abs(this.vehicle.speed) > 14;
            this.gamepad?.rumble(heavyHit ? 0.85 : 0.35, heavyHit ? 160 : 70);
            this.sound.playZombieDamage(heavyHit || killed);
            this.sound.playCombo(combo);
            if (heavyHit) {
              this.sound.playCarCrash(z.classType === 'behemoth' ? 0.9 : 0.48);
            }
            if (killed && (z.classType === 'behemoth' || z.variant.id === 'bruiser')) {
              this._addRunLoot({ parts: 1, metal: 1 });
            }
            this.particles.spawnBurst(z.pos, combo >= 3 ? 0x38f2ff : 0xfacc15, 7);
            this.cameraRig.shake(0.32, 0.16);
            // Darbe hissi: koyu sıçrama, ön cama leke, ağır darbede an'lık donma, kombo/dev leşte ağır çekim
            const ramSpeed = Math.abs(this.vehicle.speed);
            if (killed) {
              this.particles.spawnBurst(z.pos, 0x5c1a14, 8);
              const splatChance = this.vehicle.nitroActive ? 0.55 : ramSpeed > 11 ? 0.28 : 0;
              if (this.inVehicle && Math.random() < splatChance && performance.now() > (this._splatCd || 0)) {
                this._splatCd = performance.now() + 3800;
                this.postFX.splat(0.9);
                this.sound.playWindowBang?.();
              }
            }
            if (killed && (heavyHit || ramSpeed > 16)) this.requestHitStop(z.classType === 'behemoth' ? 0.11 : 0.055);
            if (combo === 3 || combo === 6 || combo === 10 || (killed && z.classType === 'behemoth')) {
              if (this.requestSlowMo(combo >= 6 ? 0.9 : 0.65, 0.3)) {
                this.cameraRig.shake(0.45, 0.28);
                this.postFX.flash(0.12);
              }
            }
            const broke = this.vehicle.takeDamage(
              z.classType === 'behemoth' || z.variant.id === 'bruiser' ? 7.5 : 3.0,
              true
            );
            const label = combo >= 2 ? `x${combo} COMBO +${nitroGain}% NİTRO` : killed ? `DEVİRDİN +${nitroGain}% NİTRO` : `BONK +${nitroGain}% NİTRO`;
            const popTier = combo >= 4 ? 'is-big' : combo >= 2 ? 'is-combo' : '';
            this.spawnComicPopup(z.pos, label, combo >= 3 ? '#38f2ff' : '#f5c056', popTier);
            if (combo >= 2) {
              this._pulseComboPill(combo, nitroGain);
            }
            const tokenColor = combo >= 4 ? '#38f2ff' : combo >= 2 ? '#f97316' : '#0ea5e9';
            const tokenGlow = combo >= 4 ? 'rgba(56,242,255,0.9)' : 'rgba(249,115,22,0.85)';
            const tokenCount = combo >= 4 ? 3 : combo >= 2 ? 2 : 1;
            this._flyWorldGainToHud(z.pos, this.ui.nitroRow, {
              color: tokenColor,
              glow: tokenGlow,
              count: tokenCount,
              onArrive: () => this._pulseMeter('nitro', `+${nitroGain}%`),
            });
            const nitroCard = this._findSkillCardEl('veh_nitro');
            if (nitroCard && nitroCard.classList.contains('skill-card')) {
              this._flyWorldGainToHud(z.pos, nitroCard, {
                color: '#38f2ff',
                glow: 'rgba(56,242,255,0.8)',
                count: 1,
                onArrive: () => this._restartClassAnim(nitroCard, 'is-gain-pop', 420),
              });
            }

            // Balanced Salvage Parts & Reputation drops: reward skilled combos & special zombie takedowns!
            let partsAward = 0;
            if (combo > 0 && combo % ECONOMY.COMBO_PARTS_STEP === 0) {
              partsAward += 1;
            }
            if (killed && z.isTurnedPetDog) {
              this.showToast(`Zombiye dönüşen ${z.turnedPetName} durduruldu...`, 'dog');
              this.decisionLog.push(`Zombiye dönüşen ${z.turnedPetName} durduruldu.`);
            } else if (killed && z.classType === 'behemoth') {
              partsAward += 2;
              this.reputation += 4;
            } else if (killed && z.classType === 'pyro') {
              partsAward += 1;
              this.reputation += 3;
            } else if (killed && z.classType === 'zombie_dog') {
              this.reputation += 2;
            } else if (killed && z.isInfectedNpc) {
              this.reputation += 8;
            } else if (killed && z.variant && z.variant.id === 'bruiser') {
              partsAward += ECONOMY.HEAVY_ZOMBIE_PARTS;
              this.reputation += 2;
            }
            if (partsAward > 0) {
              this.inventory.parts = (this.inventory.parts || 0) + partsAward;
              this.spawnComicPopup(
                z.pos.clone().add(new THREE.Vector3(0, 0.9, 0)),
                `+${partsAward} HURDA PARÇA`,
                '#fb923c'
              );
            }
            if (broke) this._handleVehicleBreakdown();
          },
          onZombieKoPoof: (pos) => {
            this.particles.spawnKoPoof(pos);
            this._statKill();
          },
          onZombieBounce: (z, impact) => {
            this.particles.spawnDust(z.pos, impact > 6 ? 4 : 2, 0xb8a888);
          },
          // --- Sıçrayan & Zırhlı zombi olayları ---
          onLeaperCrouch: (z) => {
            this.sound.playZombieGrowl?.(true, 1.35);
            this.spawnComicPopup(z.pos, 'SIÇRAYACAK!', '#5ef2ff');
          },
          onLeaperJump: () => {
            this.sound.playDash?.();
          },
          onLeaperLatch: (z) => {
            this.gamepad?.rumble(0.7, 220);
            this.requestSlowMo(0.45, 0.35, { force: true });
            this.cameraRig.shake(0.55, 0.32);
            this.postFX.addDamage(0.35);
            this.sound.playWindowBang?.();
            this.sound.playZombieVoice({ intense: true, pitch: 1.3, volumeScale: 1, force: true });
            this.spawnComicPopup(this.vehicle.position.clone().add(new THREE.Vector3(0, 2.2, 0)), 'ARACA ATLADI!', '#5ef2ff', 'is-big');
            const broke = this.vehicle.takeDamage(3, true);
            const now = performance.now();
            if (now > (this._leaperTipUntil || 0)) {
              this._leaperTipUntil = now + 12000;
              this.showToast('SIÇRAYAN ARACA YAPIŞTI! Direksiyonu sağa-sola sert kır, sert fren yap ya da NİTRO bas — silkele!', 'warning');
            }
            if (broke) this._handleVehicleBreakdown();
          },
          onLeaperClaw: (z) => {
            this.sound.playWindowBang?.();
            this.cameraRig.shake(0.24, 0.12);
            this.postFX.addDamage(0.16);
            if (Math.random() < 0.3) this.postFX.splat(0.45);
            this.spawnComicPopup(this.vehicle.position.clone().add(new THREE.Vector3(0, 2.2, 0)), `SİLKELE! ${Math.round((z.latchProgress || 0) * 100)}%`, '#5ef2ff');
            const broke = this.vehicle.takeDamage(3.5, true);
            if (broke) this._handleVehicleBreakdown();
          },
          onLeaperThrown: (z) => {
            this.sound.playCombo?.(4);
            this.sound.playZombieDamage(true);
            this.cameraRig.shake(0.35, 0.2);
            this.reputation += 2;
            this.runStats && (this.runStats.leapersThrown = (this.runStats.leapersThrown || 0) + 1);
            this.achievements.unlock('shake_off');
            this.spawnComicPopup(z.pos, 'SİLKELEDİN!', '#5ef2ff', 'is-big');
          },
          onLeaperPounce: (z) => {
            if (this.inVehicle || this.player.isDashing || (this._ejectGraceTimer || 0) > 0) return;
            const dmg = 18;
            this.sound.playPlayerDamage();
            this.sound.playZombieVoice({ intense: true, pitch: 1.3, volumeScale: 1, force: true });
            this.cameraRig.shake(0.6, 0.3);
            this.postFX.addDamage(0.85);
            this.player.takeDamage(dmg);
            this.spawnComicPopup(this.player.position, `ÜSTÜNE ATLADI! -${dmg}`, '#f28b7c', 'is-combo');
          },
          onArmorBlock: (z, speed) => {
            this.gamepad?.rumble(1, 200);
            this.requestHitStop(0.06);
            this.particles.spawnBurst(z.pos.clone().add(new THREE.Vector3(0, 1, 0)), 0xfff1a8, 12);
            this.sound.playCarCrashStone?.(0.75);
            this.cameraRig.shake(0.5, 0.26);
            this.postFX.addDamage(0.25);
            this.vehicle.speed *= 0.35;
            const broke = this.vehicle.takeDamage(4 + speed * 0.15, true);
            this.spawnComicPopup(z.pos, 'KALKAN! YANDAN VUR', '#fde68a', 'is-combo');
            const now = performance.now();
            if (now > (this._armorTipUntil || 0)) {
              this._armorTipUntil = now + 20000;
              this.showToast('Zırhlı zombi: kalkanı önde! Yandan/arkadan vur, NİTRO ya da Kar Bıçağı ile del — sersemlemişken savunmasız.', 'warning');
            }
            if (broke) this._handleVehicleBreakdown();
          },
          onZombieHit: (z, hitCar) => {
            if (hitCar) {
              this.sound.playDamage();
            } else {
              this.sound.playPlayerDamage();
            }
            const zPitch = z.classType === 'behemoth' ? 0.76 : z.classType === 'howler' ? 1.2 : z.type === 'runner' ? 1.14 : 1.0;
            this.sound.playZombieVoice({ intense: true, pitch: zPitch, volumeScale: 0.9 });
            this.cameraRig.shake(0.4, 0.2);
            const dmg = z.getAttackDamage();
            if (hitCar) {
              // Strictly damages ONLY the vehicle — driver inside cab takes 0 health damage!
              // Kuşatma hasar tavanı: aynı anda saldıran kalabalık gövdeyi saniyeler içinde eritmesin.
              const wanted = Math.max(6, dmg * 0.55);
              const allowed = Math.min(wanted, Math.max(0, this._carSiegeBudget ?? 14));
              this._carSiegeBudget = (this._carSiegeBudget ?? 14) - allowed;
              if (allowed <= 0.5) return;
              this.postFX.addDamage(0.22);
              const broke = this.vehicle.takeDamage(allowed, false);
              this.spawnComicPopup(this.vehicle.position, 'ARAÇ HASAR', '#f28b7c');
              if (broke) this._handleVehicleBreakdown();
            } else {
              // Strictly damages ONLY the player on foot!
              this.postFX.addDamage(0.65);
              this.player.takeDamage(dmg);
              this.spawnComicPopup(this.player.position, `-${dmg} CAN`, '#f28b7c');
            }
          },
        },
        {
          noiseRadius: this.inVehicle ? undefined : this.player.noiseRadius,
          targetSilent: !this.inVehicle && this.player.isSilent,
          targetInvulnerable: !this.inVehicle && (this.player.isDashing || (this._ejectGraceTimer || 0) > 0),
          fireZones: this.fireRings.getActiveZones(),
        }
      );

      // Ambient proximity zombie voices when active zombies are closing in
      this.zombieVoiceTimer -= dt;
      if (this.zombieVoiceTimer <= 0) {
        let nearestZ = null;
        let nearestDist = 24;
        for (const z of this.zombies.zombies) {
          if (z.state !== 'chase' && z.state !== 'search' && z.state !== 'howl') continue;
          const d = Math.hypot(z.pos.x - focusPos.x, z.pos.z - focusPos.z);
          if (d < nearestDist) {
            nearestDist = d;
            nearestZ = z;
          }
        }
        if (nearestZ) {
          const volScale = THREE.MathUtils.clamp(1.15 - nearestDist / 26, 0.28, 1.0);
          const pitch =
            nearestZ.classType === 'behemoth'
              ? 0.76
              : nearestZ.classType === 'howler'
                ? 1.22
                : nearestZ.type === 'runner'
                  ? 1.14
                  : 0.98;
          this.sound.playZombieVoice({ intense: nearestDist < 10, pitch, volumeScale: volScale });
          this.zombieVoiceTimer = 3.2 + Math.random() * 2.8;
        } else {
          this.zombieVoiceTimer = 0.8;
        }
      }

      // Vehicle exhaust/hood smoke removed per user request (tire smoke handles wheel effects)

      // Gentle pale chimney smoke from hidden forest cabins
      this.chimneyTimer -= dt;
      if (this.chimneyTimer <= 0) {
        this.chimneyTimer = 0.45;
        for (const anchor of this.survivors.smokeAnchors) {
          if (Math.abs(anchor.z - focusPos.z) < 95) {
            this.particles.spawnSmoke(anchor, false);
          }
        }
      }

      // Rotate extraction beacon orbs
      if (this.world.extractionZones) {
        this.world.extractionZones.forEach((ex) => {
          if (ex.beaconOrb) ex.beaconOrb.rotation.y += dt * 2.4;
        });
      }

      const lootRadius = this.inVehicle ? 3.2 : PLAYER.LOOT_RADIUS;
      for (const p of this.world.pickups) {
        if (p.collected) continue;
        const dist = Math.hypot(focusPos.x - p.x, focusPos.z - p.z);
        if (dist < lootRadius) {
          p.collected = true;
          p.mesh.visible = false;
          this.tutorial?.notify('pickup');
          if (p.type in this.inventory) {
            this.inventory[p.type]++;
          }
          const lootGrantMap = {
            battery: { fuel: 2 },
            scrap: { scrap: 2, metal: 1 },
            medkit: { parts: 1, scrap: 1 },
            base_scrap: { scrap: 3 },
            metal: { metal: 2, scrap: 1 },
            parts: { parts: 2 },
            fuel: { fuel: 2 },
          };
          const gained = this._addRunLoot(lootGrantMap[p.type] || { scrap: 1 });
          const gotBottle = this.player.bottleAmmo < BOTTLE.MAX_AMMO;
          if (gotBottle) this.player.bottleAmmo = Math.min(BOTTLE.MAX_AMMO, this.player.bottleAmmo + 1);
          this.sound.playPickup();
          const labelMap = {
            battery: [`+1 ENERJİ · +${gained.fuel || 1} YAKIT`, 0x38f2ff, '#7ae6de'],
            scrap: [`+1 TAMİR · +${gained.scrap || 1} HURDA`, 0xfbbf24, '#f5c056'],
            medkit: [`+1 MEDKİT · +${gained.parts || 1} PARÇA`, 0x4ade80, '#a7de63'],
            base_scrap: [`+${gained.scrap || 1} HURDA`, 0xfacc15, '#facc15'],
            metal: [`+${gained.metal || 1} METAL`, 0xe2e8f0, '#e2e8f0'],
            parts: [`+1 HURDA PARÇA · +${gained.parts || 1} PARÇA`, 0xfb923c, '#fdba74'],
            fuel: [`+${gained.fuel || 1} YAKIT`, 0xfb923c, '#fdba74'],
          };
          if (p.type === 'parts') {
            this.inventory.parts = (this.inventory.parts || 0) + 1;
          }
          const [txt, hex, css] = labelMap[p.type] || ['+1 MALZEME', 0xfacc15, '#facc15'];
          const pickupPos = new THREE.Vector3(p.x, p.baseY, p.z);
          this.particles.spawnBurst(pickupPos, hex, 7);
          this.spawnComicPopup(
            pickupPos,
            gotBottle ? `${txt} · +1 ŞİŞE` : txt,
            css,
            'is-combo'
          );
          const skillTargetMap = {
            battery: [['veh_battery', 'foot_battery'], 'battery', 'rgba(56,242,255,0.8)'],
            scrap: ['foot_repair', 'hull', 'rgba(251,191,36,0.8)'],
            medkit: [['veh_medkit', 'foot_medkit'], 'health', 'rgba(74,222,128,0.8)'],
          };
          const skillTarget = skillTargetMap[p.type];
          if (skillTarget) {
            const [skillIds, tone, glow] = skillTarget;
            const targetEl = this._findSkillCardEl(skillIds);
            this._flyWorldGainToHud(pickupPos, targetEl, {
              color: css,
              glow,
              count: 2,
              onArrive: () => this._pulseSkillTarget(skillIds, txt, tone),
            });
          } else if (this.ui.runLootPlate) {
            this._flyWorldGainToHud(pickupPos, this.ui.runLootPlate, {
              color: css,
              glow: 'rgba(250,204,21,0.75)',
              count: 2,
            });
          }
          if (gotBottle && !this.inVehicle) {
            const bottleEl = this._findSkillCardEl('foot_bottle');
            if (bottleEl && bottleEl.classList.contains('skill-card')) {
              this._flyWorldGainToHud(pickupPos, bottleEl, {
                color: '#38bdf8',
                glow: 'rgba(56,189,248,0.8)',
                count: 1,
                onArrive: () => this._pulseSkillTarget('foot_bottle', '+1 ŞİŞE', 'bottle'),
              });
            }
          }
        }
      }

      for (const enc of this.survivors.encounters) {
        if (enc.resolved || (enc._reopenCooldownUntil || 0) > this.elapsedTime) continue;
        const dist = Math.hypot(focusPos.x - enc.interactPos.x, focusPos.z - enc.interactPos.z);
        if (dist < 8.6) {
          this.openEncounterChoice(enc);
          break;
        }
        if (!enc._passedWarned && focusPos.z < enc.pos.z - 28) {
          enc._passedWarned = true;
          this.showToast(`${enc.cfg.name} geride kaldı — kontrol noktası için geri dönüp kurtarabilirsin.`, 'horde');
        }
      }

      // Friendly Pet Dog companion AI & zombie combat
      if (this.petDogs) {
        this.petDogs.update(
          dt,
          this.elapsedTime,
          this.player.position,
          this.vehicle.position,
          this.inVehicle,
          this.zombies,
          {
            onPetBite: (pet, z, killed) => {
              this.sound.playDogBark(false);
              this.sound.playZombieDamage(killed);
              this.particles.spawnBurst(z.pos, 0xfbbf24, 5);
              this.spawnComicPopup(z.pos, killed ? `${pet.name.toUpperCase()} DEVİRDİ!` : 'HAV! ISIRDI!', '#fde047');
              if (killed) this.reputation += 2;
            },
            onPetHurt: (pet, dmg) => {
              this.sound.playDogBark(true);
              this.spawnComicPopup(pet.pos, `-${dmg} CAN`, '#f28b7c');
            },
            onPetDied: (pet) => {
              this.sound.playDogBark(true);
              this.sound.playZombieVoice({ intense: true, pitch: 1.28, volumeScale: 0.95 });
              this.particles.spawnBurst(pet.pos, 0x84cc16, 12);
              this.particles.spawnBurst(pet.pos, 0xef4444, 8);
              this.zombies.spawnTurnedPetDogAt(pet.pos.x, pet.pos.z, this.world.colliders, focusPos, pet.name);
              this.spawnComicPopup(pet.pos, `${pet.name.toUpperCase()} ZOMBİYE DÖNÜŞTÜ!`, '#ef4444');
              this.showToast(`${pet.name} öldü ve ZOMBİ KÖPEĞE DÖNÜŞTÜ! Onu öldürmek zorundasın!`, 'warning');
              this.decisionLog.push(`Evcil köpek ${pet.name} öldü ve zombi köpeğe dönüştü!`);
              this._triggerCrewEventSubtitle('pet_died', { petName: pet.name });
            },
          }
        );
      }

      // Physical Level Checkpoint Barriers (1 clean NPC -> L2, 2 clean NPCs -> L3)
      const cleanNpcCount = this._getCleanPassengerCount();
      if (this.checkpoints) {
        this.checkpoints.update(dt, this.elapsedTime, focusPos, cleanNpcCount, {
          onGateUnlocked: (gateCfg) => {
            this.sound.playCheckpointUnlock();
            this.showToast(`Kontrol Noktası ${gateCfg.level} bariyeri açıldı! (${gateCfg.nextLevelName})`, 'checkpoint');
          },
          onCheckpointSaved: (gateCfg) => {
            this.reputation += 10;
            this._saveCheckpointSnapshot(gateCfg);
            this.sound.playCheckpointUnlock();
            this.spawnComicPopup(focusPos, `KONTROL ${gateCfg.level} KAYDEDİLDİ! +10 İTİBAR`, '#4ade80');
            this.showToast(`Kontrol Noktası ${gateCfg.level} kaydedildi! ${gateCfg.unlockNote}`, 'checkpoint');
            this.decisionLog.push(`Kontrol Noktası ${gateCfg.level} geçildi (+10 İtibar).`);
          },
        });
        const gateBlock = this.checkpoints.enforceLockedGate(
          focusPos,
          this.inVehicle ? this.vehicle : null,
          cleanNpcCount
        );
        if (gateBlock.blocked && gateBlock.shouldNotify) {
          this.sound.playNegativeChoice();
          this.showToast(
            `Kontrol Noktası ${gateBlock.gate.level} kilitli! Geçmek için en az ${gateBlock.gate.requiredCleanNpcs} temiz NPC almalısın (Şu an: ${cleanNpcCount}).`,
            'checkpoint'
          );
          this._triggerCrewEventSubtitle('checkpoint_locked', { required: gateBlock.gate.requiredCleanNpcs });
        }
      }

      // Live NPC Subtitle cooldown & Zombie Proximity Subtitle Reactions
      if (this.subtitleTimer > 0) {
        this.subtitleTimer -= dt;
        if (this.subtitleTimer <= 0 && this.ui.npcSubtitleBar) {
          this.ui.npcSubtitleBar.classList.add('hidden');
        }
      }
      if (this.proximitySubCooldown > 0) {
        this.proximitySubCooldown -= dt;
      } else if (this.passengers.length > 0) {
        const nearZ = this.zombies.getNearestActiveZombie(focusPos, 10.5);
        if (nearZ && nearZ.zombie) {
          this.proximitySubCooldown = 11.5;
          const ev =
            nearZ.zombie.type === 'pyro'
              ? 'pyro_near'
              : nearZ.zombie.type === 'zombie_dog'
                ? 'zombie_dog_near'
                : 'zombie_near';
          this._triggerCrewEventSubtitle(ev);
        }
      }

      const effMaxSpd = this.vehicle.getEffectiveStats().maxSpeed;
      this.sound.updateEngine((this.vehicle.speed / effMaxSpd) * (this.vehicle.nitroActive ? 1.25 : 1), this.inVehicle && !this.vehicle.broken, true);

      // Win / Loss Checks: Military Base Gate requires at least FINAL_GOAL_REQUIRED_NPCS clean NPCs!
      if (this.goalBlockNotifyCooldown > 0) this.goalBlockNotifyCooldown -= dt;
      const mb = this.world.militaryBase;
      const insideMilBase = mb
        ? focusPos.z <= mb.enterZ && focusPos.z >= mb.minZ && Math.abs(focusPos.x - mb.centerX) <= mb.halfW
        : focusPos.z <= goalZ + 3;
      if (insideMilBase) {
        if (CHECKPOINT_RESTRICTIONS_ENABLED && cleanNpcCount < FINAL_GOAL_REQUIRED_NPCS) {
          const pushZ = (mb ? mb.gateZ : goalZ) + 2.5;
          focusPos.z = pushZ;
          if (this.inVehicle) {
            this.vehicle.position.z = pushZ;
            if (this.vehicle.speed > 0) this.vehicle.speed = -2.2;
          }
          if (this.goalBlockNotifyCooldown <= 0) {
            this.goalBlockNotifyCooldown = 3.5;
            this.sound.playNegativeChoice();
            this.showToast(
              `Askeri Üs Kapısı Kilitli! En az ${FINAL_GOAL_REQUIRED_NPCS} temiz NPC kurtarmalısın (Mevcut: ${cleanNpcCount}/${FINAL_GOAL_REQUIRED_NPCS}).`,
              'checkpoint'
            );
            this._triggerCrewEventSubtitle('checkpoint_locked', { required: FINAL_GOAL_REQUIRED_NPCS });
          }
        } else {
          const passengerSuffix =
            cleanNpcCount > 0
              ? this.inVehicle
                ? ` ${cleanNpcCount} temiz yolcuyu güvenli karargaha ulaştırdın.`
                : ` ${cleanNpcCount} temiz kurtulan tahliye edildi.`
              : '';
          const finishNote = this.inVehicle
            ? `Askeri üs kapısından aracınla başarıyla içeri girdin.${passengerSuffix}`
            : `Son etabı yaya tamamlayarak Askeri Üs karargahına giriş yaptın!${passengerSuffix}`;
          if (!this.finale.active) this._startFinale(finishNote);
        }
      } else if (this.player.health <= 0) {
        this.endGame(
          'failed',
          'Yaya mücadele sırasında enfekteler seni durdurdu. Yaya yetenek barındaki Kaçınma, Şişe, Medkit ve Ateş Çemberi ile mesafeni koru.'
        );
      }

      if (this.finale.active && this.state === 'playing') {
        if (this.player.health <= 0) {
          this.endGame('failed', 'Tahliye Tepesi düştü — helikopter gelmeden sürü seni yakaladı. Araçta kal, kapıdan gelenleri ez!');
        } else {
          const fin = this.finale.update(dt);
          if (fin?.done) {
            this.runStats.evacuated = true;
            this.endGame('completed', `Helikopterle Tahliye Tepesi'nden kurtuldun! ${this._finaleNote || ''}`);
          }
        }
      }

      // Autonomous live NPC AI Cabin Radio Chatter & Secret Infected Betrayal Timers
      if (this.chatterHideTimer > 0) {
        this.chatterHideTimer -= dt;
        if (this.chatterHideTimer <= 0 && this.ui.npcChatterBox) {
          this.ui.npcChatterBox.classList.add('hidden');
        }
      }
      if (this.passengers.length > 0) {
        const aiResult = this.npcAI.update(dt, this._buildNpcContext());
        if (aiResult && aiResult.chatter) {
          this._showNpcChatter(aiResult.chatter);
        }
        if (aiResult && aiResult.infectedEvent) {
          this._handleInfectedBetrayal(aiResult.infectedEvent);
        }
      }

      this._updateHUD(focusPos);
      this.radar.render({
        focusPos,
        vehiclePos: this.vehicle.position,
        inVehicle: this.inVehicle,
        zombies: this.zombies.zombies,
        encounters: this.survivors.encounters,
        traders: this.traders ? this.traders.outposts : [],
        checkpoints: this.checkpoints ? this.checkpoints.gates : [],
        garages: this.world.fieldGarages || [],
        petDogs: this.petDogs ? this.petDogs.strays : [],
        luckyHelpers: this.luckyHelpers ? this.luckyHelpers.helpers : [],
        pickups: this.world.pickups,
        hordeZ: this.hordeZ,
        scoutBonus: this.perks.has('scout'),
        bridge: this.bridge,
        evStations: this.world.evStations,
        gasStations: this.world.gasStations,
        secondaryBridges: this.world.secondaryBridges,
        extractionZones: this.world.extractionZones,
        goalZ,
      });
    } else {
      this.sound.updateEngine(0, false, false);
    }

    this._updateShoutCallouts(focusPos);
    this._updateZombieStateTags(focusPos);

    this.particles.update(dt);

    const tod = this.timeOfDay.state;
    // Texel-snap directional shadow frustum to eliminate shadow edge swimming
    const shadowHalf = this.sunLight.shadow.camera.right || 56;
    const shadowMapSz = this.sunLight.shadow.mapSize.width || 1024;
    const texelStep = (shadowHalf * 2) / shadowMapSz;
    const snapX = Math.round(focusPos.x / texelStep) * texelStep;
    const snapY = Math.round(focusPos.y / texelStep) * texelStep;
    const snapZ = Math.round((focusPos.z - 14) / texelStep) * texelStep;
    this.sunLight.position.set(
      snapX + tod.sunDirX * 85,
      snapY + tod.sunDirY * 85,
      snapZ + 14 + tod.sunDirZ * 85
    );
    this.sunLight.target.position.set(snapX, snapY, snapZ);
    this.sunLight.target.updateMatrixWorld();
    if (this.state === 'title' || this.state === 'splash') {
      const angle = Math.sin(this.elapsedTime * 0.28) * 0.55;
      this.camera.position.set(
        this.vehicle.position.x + Math.sin(angle) * 18,
        this.vehicle.position.y + 11.5,
        this.vehicle.position.z + Math.cos(angle) * 18
      );
      this.camera.lookAt(
        this.vehicle.position.x,
        this.vehicle.position.y + 1.8,
        this.vehicle.position.z - 10
      );
    } else if (
      this.state === 'choice' ||
      this.state === 'trader' ||
      this.state === 'luckyHelper' ||
      this.state === 'crewChat'
    ) {
      // 1st-Person Face-to-Face NPC Dialogue Camera (Konuşma: merkez portre | Karar: sol üçte bir!)
      let fpPose = null;
      const dPhase = this.dialoguePhase || 'talk';
      if (this.state === 'choice' && this.activeEncounter) {
        fpPose = this.survivors.getFirstPersonInspectPose(this.activeEncounter, dPhase);
      } else if (this.state === 'trader' && this.activeTraderOutpost) {
        fpPose = this.traders.getFirstPersonInspectPose(this.activeTraderOutpost, dPhase);
      } else if (this.state === 'luckyHelper' && this.activeLuckyHelper) {
        fpPose = this.luckyHelpers.getFirstPersonInspectPose(this.activeLuckyHelper, dPhase);
      } else if (this.state === 'crewChat') {
        fpPose = this.vehicle.getCockpitPassengerLookPose(this.activeCrewNpcId, dPhase);
      }

      if (fpPose) {
        const targetFov = dPhase === 'decide' ? 43 : 46;
        if (!this._dialogueCamInit) {
          // İlk karede anında temiz kadraja otur — araç/ağaç/duvar içinden geçip üst üste binmesin!
          this.camera.near = 0.08;
          this.camera.fov = targetFov;
          this.camera.updateProjectionMatrix();
          this.camera.position.copy(fpPose.eye);
          this._dialogueCamLook.copy(fpPose.look);
          this.camera.lookAt(this._dialogueCamLook);
          this._dialogueCamInit = true;
        } else {
          const lerpAlpha = Math.min(1, dt * 7.5);
          this.camera.position.lerp(fpPose.eye, lerpAlpha);
          this._dialogueCamLook.lerp(fpPose.look, lerpAlpha);
          if (Math.abs(this.camera.fov - targetFov) > 0.05) {
            this.camera.fov += (targetFov - this.camera.fov) * lerpAlpha;
            this.camera.updateProjectionMatrix();
          }
          this.camera.lookAt(this._dialogueCamLook);
        }
        // Konuşulan kişiyle kamera arasına giren ağaç tacı / dal / direkleri gizle
        if (this.state !== 'crewChat') {
          this.occluder.update(this.camera.position, this._dialogueCamLook, [this.scene], {
            camera: this.camera,
            sticky: true,
            spread: 0.55,
            endPad: 0.7,
            interval: 0.15,
            dt,
          });
        }
      }
    } else {
      this._dialogueCamInit = false;
      // Önceki karede sinematik kamera bindirmesi yapıldıysa, kamera düzeneğinin kendi pozunu geri yükle
      if (this._camSaved) {
        this.camera.position.copy(this._camSaved.pos);
        this.camera.quaternion.copy(this._camSaved.quat);
        this._camSaved = null;
      }
      this.cameraRig.update(dt, {
        inVehicle: this.inVehicle,
        vehicle: this.vehicle,
        player: this.player,
        overridePose: doorOverridePose,
      });
      this._applyHordeRevealCamera(dt);
    }
    this._updateWorldPrompts();
  }

  /** Ağır çekim isteği: dur sn boyunca simülasyon scale hızında akar (soğuma süresiyle) */
  requestSlowMo(dur = 0.6, scale = 0.32, { force = false } = {}) {
    const now = performance.now();
    if (!force && now < (this._slowMoCooldownUntil || 0)) return false;
    this._slowMo = { t: 0, dur, scale };
    this._slowMoCooldownUntil = now + 5500;
    return true;
  }

  /** Çok kısa "hit-stop": ağır darbede ekran bir an donar */
  requestHitStop(dur = 0.06) {
    this._hitStop = Math.max(this._hitStop || 0, dur);
  }

  _updateTimeScale(dt) {
    let scale = 1;
    if (this._hitStop > 0) {
      this._hitStop -= dt;
      scale = 0.04;
    }
    if (this._slowMo) {
      const m = this._slowMo;
      m.t += dt;
      // Hızlı giriş, yumuşak çıkış
      const inK = Math.min(1, m.t / 0.08);
      const outK = THREE.MathUtils.clamp((m.dur - m.t) / 0.28, 0, 1);
      const k = Math.min(inK, outK);
      scale = Math.min(scale, 1 - (1 - m.scale) * k);
      this._slowMoAmount = k;
      if (m.t >= m.dur) {
        this._slowMo = null;
        this._slowMoAmount = 0;
      }
    } else {
      this._slowMoAmount = 0;
    }
    this._timeScale = scale;
    return scale;
  }

  // ───────────── Sefer istatistikleri & final ─────────────
  _freshRunStats() {
    return { kills: 0, maxCombo: 0, topSpeed: 0, leapersThrown: 0, garageUses: 0, evacuated: false };
  }

  _statKill() {
    this.runStats.kills++;
    if (this.runStats.kills >= 100) this.achievements.unlock('horde_100');
  }

  _renderRunStats() {
    const el = document.getElementById('end-run-stats');
    const achEl = document.getElementById('end-run-ach');
    const rs = this.runStats;
    if (el) {
      const cell = (k, v) => `<div class="lp-rs"><small>${k}</small><b>${v}</b></div>`;
      el.innerHTML =
        cell('ZOMBİ', rs.kills) +
        cell('EN İYİ KOMBO', `x${rs.maxCombo}`) +
        cell('TEPE HIZ', `${Math.round(rs.topSpeed * 3.1)} km/s`) +
        cell('SİLKELENEN', rs.leapersThrown) +
        cell('GARAJ', rs.garageUses) +
        cell('TAHLİYE', rs.evacuated ? 'HELİ ✓' : '—');
    }
    if (achEl) {
      const list = this.achievements.takeSessionNew();
      achEl.innerHTML = list.map((a) => `<span>${icon(a.icon, 12)} ${a.title}</span>`).join('');
    }
  }

  _startFinale(finishNote) {
    const mb = this.world.militaryBase;
    if (!mb?.padPos) {
      this.endGame('completed', finishNote);
      return;
    }
    this._finaleNote = finishNote;
    const dur = this._demoMode ? 35 : { easy: 45, normal: 60, hard: 75 }[this.difficultyId] ?? 60;
    const inward = new THREE.Vector3(-Math.sin(mb.yaw), 0, -Math.cos(mb.yaw));
    this.finale.start({ padPos: mb.padPos, gatePos: mb.gatePos, inward, duration: dur });
    // Kapıdaki koruyucu ateş çemberi söner → sürü içeri dalar
    if (this.fireRings?.rings) {
      for (let i = this.fireRings.rings.length - 1; i >= 0; i--) {
        const r = this.fireRings.rings[i];
        if (r.isMapZone) {
          this.fireRings._disposeRing(r);
          this.fireRings.rings.splice(i, 1);
        }
      }
    }
    this.sound.playAlert?.();
    this.sound.playHowlerScream?.();
    this.cameraRig.shake?.(0.3, 0.7);
    this.requestSlowMo?.(1.1, 0.4, { force: true });
    this.showToast(`TAHLİYE TEPESİ! Helikopter çağrıldı — ${dur} saniye dayan!`, 'warning');
    this.decisionLog.push(`Tahliye Tepesi'ne ulaşıldı, helikopter çağrıldı (${dur} sn savunma).`);
  }

  // ───────────── Saha Garajı (kontrol noktası önü) ─────────────
  _findNearbyFieldGarage(pos) {
    const gs = this.world?.fieldGarages;
    if (!gs || this.state !== 'playing') return null;
    for (const g of gs) {
      if (Math.abs(pos.z - g.parkZ) > 7) continue;
      if (Math.hypot(pos.x - g.parkX, pos.z - g.parkZ) < 5.4) return g;
    }
    return null;
  }

  _announceFieldGarages(focusPos) {
    if (this.state !== 'playing') return;
    for (const g of this.world.fieldGarages) {
      if (g.announced) continue;
      const ahead = focusPos.z - g.parkZ;
      if (ahead > 0 && ahead < 140) {
        g.announced = true;
        this.showToast('İleride SAHA GARAJI! Turuncu halkada dur, [F] ile araç değiştir ve geliştir.', 'garage');
      }
    }
  }

  openFieldGarage(g) {
    if (this.state !== 'playing' || !g) return;
    const vd = Math.hypot(this.vehicle.position.x - g.parkX, this.vehicle.position.z - g.parkZ);
    if (vd > 9) {
      this.showToast('Aracını garajın önündeki turuncu halkaya getir.', 'garage');
      return;
    }
    if (this.inVehicle && Math.abs(this.vehicle.speed) > 8) {
      this.showToast('Garaja girmek için yavaşla!', 'garage');
      return;
    }
    if (this.doorAnim) return;
    this.sound.unlock();
    this._clearInput();
    // Kaputa yapışan sıçrayanları garaj ekibi indirir
    for (const z of this.zombies.zombies) {
      if (z.state === 'latched') this.zombies._throwOffLatched(z, this.vehicle, this.zombies._currentCallbacks || {}, true);
    }
    this.state = 'fieldGarage';
    this.activeFieldGarage = g;
    g.visits++;
    this.vehicle.speed = 0;
    this.vehicle.nitroActive = false;
    this.sound.updateEngine(0, false, false);
    this.sound.setBgmDuck(true);
    this.sound.playGarageInstall();
    this._fgCamT = 0;
    this._fgCamFrom = this.camera.position.clone();
    this.ui.hud.classList.add('hidden');
    this._setContextPrompt('');
    this.vehicle.setDriverVisible(true);
    this.fieldGaragePanel.show(this._buildFieldGarageData());
    this.tutorial?.notify('garage');
  }

  closeFieldGarage() {
    if (this.state !== 'fieldGarage') return;
    this.fieldGaragePanel.hide();
    this.activeFieldGarage = null;
    this.ui.hud.classList.remove('hidden');
    this.sound.setBgmDuck(false);
    this.vehicle.setDriverVisible(this.inVehicle && this.cameraRig.mode !== 'fp');
    this.cameraRig.initialized = false;
    this._clearInput();
    this.state = 'playing';
    this._updateHUD(this.inVehicle ? this.vehicle.position : this.player.position);
    this.showToast('Garajdan çıktın — sürü yaklaşıyor, bas gaza!', 'car');
  }

  _updateFieldGarageScene(dt) {
    this.sound.updateEngine(0, false, false);
    this._hideWorldPrompts();
    const g = this.activeFieldGarage;
    if (!g) return;
    this._fgCamT = (this._fgCamT || 0) + dt;
    const v = this.vehicle.position;
    // Aracın etrafında yavaş dönen vitrin kamerası; garaj binası arka planda
    const toGarage = Math.atan2(g.x - v.x, g.z - v.z);
    // Kamera garajın karşı tarafında; araç ekranın sol yarısına oturur (panel sağda)
    const ang = toGarage + Math.PI + 0.55 + Math.sin(this._fgCamT * 0.22) * 0.35;
    const eye = this._fgEye || (this._fgEye = new THREE.Vector3());
    eye.set(v.x + Math.sin(ang) * 9.4, v.y + 3.6, v.z + Math.cos(ang) * 9.4);
    const k = 1 - Math.exp(-dt * 3.2);
    this.camera.position.lerp(eye, this._fgCamT < 0.05 ? 0.25 : k);
    const look = this._fgLook || (this._fgLook = new THREE.Vector3());
    const fx = v.x - this.camera.position.x;
    const fz = v.z - this.camera.position.z;
    const fl = Math.hypot(fx, fz) || 1;
    look.set(v.x - (fz / fl) * 3.4, v.y + 1.2, v.z + (fx / fl) * 3.4);
    this.camera.lookAt(look);
    const focusPos = this.vehicle.position;
    this.weather?.update(dt, focusPos, this.camera);
    this.world?.streetLamps?.update(dt, focusPos, this.effectiveDarkness ?? 0);
    updateFieldGarages(this.world.fieldGarages, this.elapsedTime, focusPos);
    this.particles.update(dt);
  }

  _fieldBorrowCost(modelId) {
    const idx = VEHICLE_MODELS.findIndex((m) => m.id === modelId);
    return [{}, { parts: 1 }, { parts: 2 }, { parts: 2, scrap: 1 }, { parts: 3, scrap: 1 }][idx] || { parts: 3 };
  }

  _fieldUpgradeCost(u) {
    const c = { ...this._getEffectiveUpgradeCost(u) };
    if (c.parts) c.parts = Math.max(1, c.parts - 1); // garaj indirimi
    return c;
  }

  _buildFieldGarageData() {
    const save = this.saveManager.state;
    const v = this.vehicle;
    const g = this.activeFieldGarage;
    const pax = this.passengers.length;
    this._borrowedModels = this._borrowedModels || new Set();
    const vehicles = VEHICLE_MODELS.map((m) => {
      const owned = getVehicleUnlockStatus(m.id, save).unlocked || this._borrowedModels.has(m.id);
      const state = m.id === v.modelId ? 'current' : owned ? 'owned' : 'borrow';
      const cost = state === 'borrow' ? this._fieldBorrowCost(m.id) : {};
      let reason = '';
      if (state !== 'current') {
        if (m.maxSeats < pax) reason = `${pax} YOLCU SIĞMAZ`;
        else if (state === 'borrow' && !this._canAffordCost(cost)) reason = 'EKSİK';
      }
      return {
        id: m.id,
        name: m.name,
        desc: m.desc,
        seats: m.maxSeats,
        hull: m.maxHull,
        speedKmh: Math.round(m.maxSpeed * 3.1),
        state,
        cost,
        reason,
      };
    });
    const upgrades = VEHICLE_UPGRADES.map((u) => {
      const owned = this.ownedUpgrades.has(u.id);
      const on = owned && !!v.upgrades[u.id];
      const cost = owned ? {} : this._fieldUpgradeCost(u);
      return {
        id: u.id,
        name: u.name,
        desc: u.desc,
        icon: u.icon,
        badge: u.badge,
        state: on ? 'on' : owned ? 'off' : 'buy',
        cost,
        affordable: owned || this._canAffordCost(cost),
      };
    });
    const hullMissing = v.maxHull - v.hull;
    const partsDamaged = v.getAllPartStatus().some((p) => p.hp < 100);
    const maxHp = this.player.maxHealth || PLAYER.MAX_HEALTH;
    const services = [
      {
        id: 'free',
        icon: 'wrench',
        title: 'Hızlı Bakım (Bu garajda 1 kez ücretsiz)',
        desc: 'Gövdeye +%45 onarım, nitro deposu full. Garaj ekibinin hediyesi.',
        cost: {},
        highlight: !g.freeServiceUsed,
        reason: g.freeServiceUsed ? 'KULLANILDI' : '',
      },
      {
        id: 'repair',
        icon: 'scrap',
        title: 'Tam Tamir',
        desc: 'Gövdeyi tamamen onarır, kopan/eğilen parçaları ve geliştirmeleri yeniler.',
        cost: { scrap: 1 },
        reason: hullMissing < 1 && !partsDamaged ? 'GEREK YOK' : this._canAffordCost({ scrap: 1 }) ? '' : 'EKSİK',
      },
      {
        id: 'battery',
        icon: 'battery',
        title: 'Batarya Şarjı',
        desc: 'Enerjiyi %100’e doldurur (farlar, korna, yetenekler).',
        cost: { parts: 1 },
        reason: v.battery >= v.maxBattery - 1 ? 'DOLU' : this._canAffordCost({ parts: 1 }) ? '' : 'EKSİK',
      },
      {
        id: 'nitro',
        icon: 'nitro',
        title: 'Nitro Tüpü',
        desc: 'Nitro deposunu tamamen doldurur.',
        cost: { parts: 1 },
        reason: v.nitro >= VEHICLE.MAX_NITRO - 1 ? 'DOLU' : this._canAffordCost({ parts: 1 }) ? '' : 'EKSİK',
      },
      {
        id: 'heal',
        icon: 'medkit',
        title: 'İlk Yardım',
        desc: 'Sürücünün sağlığını tamamen yeniler.',
        cost: { medkit: 1 },
        reason: this.player.health >= maxHp - 1 ? 'SAĞLIKLI' : this._canAffordCost({ medkit: 1 }) ? '' : 'EKSİK',
      },
    ];
    return {
      inventory: this.inventory,
      status: {
        name: v.spec.name,
        seats: v.spec.maxSeats,
        passengers: pax,
        hull: v.hull,
        maxHull: v.maxHull,
        battery: v.battery,
        maxBattery: v.maxBattery,
        nitro: v.nitro,
        maxNitro: VEHICLE.MAX_NITRO,
      },
      vehicles,
      upgrades,
      services,
    };
  }

  _refreshFieldGarage() {
    if (this.state === 'fieldGarage') this.fieldGaragePanel.render(this._buildFieldGarageData());
  }

  _fieldGarageSwap(modelId) {
    if (this.state !== 'fieldGarage') return;
    const m = VEHICLE_MODELS.find((x) => x.id === modelId);
    if (!m || m.id === this.vehicle.modelId) return;
    if (m.maxSeats < this.passengers.length) return;
    const save = this.saveManager.state;
    const owned = getVehicleUnlockStatus(m.id, save).unlocked || this._borrowedModels?.has(m.id);
    if (!owned) {
      const cost = this._fieldBorrowCost(m.id);
      if (!this._canAffordCost(cost)) return;
      this._spendCost(cost);
      this._borrowedModels.add(m.id);
    }
    const bonuses = getBaseStage(save.baseLevel).functionalBonuses || {};
    this.vehicle.setVehicleModel(m.id, true);
    this.vehicle.maxHull += bonuses.hullBonus || 0;
    this.vehicle.maxBattery += bonuses.batteryBonus || 0;
    this.vehicle.setDriverVisible(true);
    this.selectedModelId = m.id;
    this.sound.playGarageInstall();
    this.sound.playEngineStartRoar?.();
    this.particles.spawnBurst(this.vehicle.position, 0xfbbf24, 22);
    this.cameraRig.shake?.(0.18, 0.3);
    this.decisionLog.push(`Saha Garajında araç değiştirildi: ${m.name}.`);
    this.achievements.unlock('mechanic');
    this.runStats.garageUses++;
    this.showToast(`${m.name} hazır! ${owned ? '' : '(Bu sefer için ödünç)'}`, 'car');
    this._refreshFieldGarage();
  }

  _fieldGarageUpgrade(id) {
    if (this.state !== 'fieldGarage') return;
    const u = VEHICLE_UPGRADES.find((x) => x.id === id);
    if (!u) return;
    if (this.ownedUpgrades.has(id)) {
      const on = !this.vehicle.upgrades[id];
      this.vehicle.setUpgrades({ [id]: on });
      this.selectedUpgrades[id] = on;
      this.sound.playGarageInstall();
      if (on) this.particles.spawnBurst(this.vehicle.position, 0x38bdf8, 12);
    } else {
      const cost = this._fieldUpgradeCost(u);
      if (!this._canAffordCost(cost)) return;
      this._spendCost(cost);
      this.ownedUpgrades.add(id);
      this.selectedUpgrades[id] = true;
      this.vehicle.setUpgrades({ [id]: true });
      this.sound.playTradeBuy();
      this.particles.spawnBurst(this.vehicle.position, 0xfbbf24, 18);
      this.decisionLog.push(`Saha Garajında ${u.name} takıldı.`);
      this.achievements.unlock('mechanic');
      this.runStats.garageUses++;
      this.showToast(`${u.name} takıldı!`, u.icon);
    }
    this.vehicle.setDriverVisible(true);
    this._refreshFieldGarage();
  }

  _fieldGarageService(id) {
    if (this.state !== 'fieldGarage') return;
    const v = this.vehicle;
    const g = this.activeFieldGarage;
    const pay = (cost) => {
      if (!this._canAffordCost(cost)) return false;
      this._spendCost(cost);
      return true;
    };
    if (id === 'free') {
      if (g.freeServiceUsed) return;
      g.freeServiceUsed = true;
      v.repair(v.maxHull * 0.45);
      v.addNitro(VEHICLE.MAX_NITRO);
    } else if (id === 'repair') {
      if (!pay({ scrap: 1 })) return;
      v.resetAllParts();
      this._clearDetachedParts();
    } else if (id === 'battery') {
      if (!pay({ parts: 1 })) return;
      v.battery = v.maxBattery;
    } else if (id === 'nitro') {
      if (!pay({ parts: 1 })) return;
      v.addNitro(VEHICLE.MAX_NITRO);
    } else if (id === 'heal') {
      if (!pay({ medkit: 1 })) return;
      this.player.health = this.player.maxHealth || PLAYER.MAX_HEALTH;
    } else return;
    this.sound.playWrenchTurn?.();
    this.sound.playGarageInstall();
    this.particles.spawnBurst(v.position, 0x4ade80, 14);
    v.setDriverVisible(true);
    this._refreshFieldGarage();
  }

  // Öğretici: aracın önüne yol üstünde 3 zombi koy
  _spawnTutorialZombies() {
    const v = this.vehicle;
    for (let i = 0; i < 3; i++) {
      const z = v.position.z - 48 - i * 9;
      const half = getTrailHalfWidth(z);
      const x = getRoadCenterX(z) + (i - 1) * Math.min(1.6, half * 0.35);
      const zb = this.zombies.spawnZombieAt(x, z, 'crawler', false, this.world.colliders, 0);
      if (zb) zb.tutorialTarget = true;
    }
  }

  // Öğretici: yolun üstüne parlayan bir malzeme sandığı koy
  _spawnTutorialCrate() {
    const z = this.vehicle.position.z - 42;
    const x = getRoadCenterX(z) + getTrailHalfWidth(z) * 0.35;
    const y = getTerrainHeight(x, z);
    const mesh = createSupplyPickup('scrap');
    mesh.position.set(x, y, z);
    this.scene.add(mesh);
    this.world.pickups.push({
      id: `p_tut_${Date.now()}`,
      type: 'scrap',
      x,
      z,
      baseY: y,
      mesh,
      collected: false,
      bonusFoot: false,
    });
  }

  /** Jüri sunumu: gece + fırtına, sürü dibinde, ilk Saha Garajı'na yakın Bölüm 1 ortası */
  startDemoRun() {
    this.saveManager.state.selectedLevelId = LEVELS[0].id;
    this._startWithLoading('level', { demo: true });
  }

  _applyDemoSetup() {
    // Kurtulan karşılaşmalarına 45 m'den yakın olmayan, ilk garajdan önceki bir nokta seç
    let z = -268;
    for (let c = -250; c > -340; c -= 6) {
      const ok = this.survivors.encounters.every((e) => Math.abs(e.pos.z - c) > 45);
      if (ok) {
        z = c;
        break;
      }
    }
    this.vehicle.setPose(getRoadCenterX(z), z, getRoadYaw(z));
    this.vehicle.speed = 0;
    this.hordeZ = z + 42;
    this.timeOfDay.setTime01(0.9);
    this._applyWeatherSchedule(0, true);
    this.inventory.parts = Math.max(this.inventory.parts, 6);
    this.inventory.scrap = Math.max(this.inventory.scrap, 2);
    this.vehicle.addNitro(60);
    this.cameraRig.initialized = false;
    this.showToast('HIZLI DEMO: gece, fırtına ve sürü dibinde! İleride Saha Garajı, sonunda Tahliye Tepesi.', 'warning');
  }

  /** Ana menüden öğreticiyle Bölüm 1'i başlat */
  startTutorialRun() {
    this._forceTutorial = true;
    this.saveManager.state.selectedLevelId = LEVELS[0].id;
    this._startWithLoading('level');
  }

  // Bölüm açılışı: kamera ~3.4 sn boyunca geriye dönüp yolu kaplayan sürüyü gösterir, sonra araca döner.
  _applyHordeRevealCamera(dt) {
    if (this._hordeRevealT < 0 || this.state !== 'playing') return;
    const DUR = 3.4;
    this._hordeRevealT += dt;
    const t = this._hordeRevealT;
    if (t >= DUR) {
      this._hordeRevealT = -1;
      if (this._tutorialPending) {
        this._tutorialPending = false;
        this.tutorial?.start();
      }
      return;
    }
    const ease = (x) => x * x * (3 - 2 * x);
    const w = t < 0.75 ? ease(t / 0.75) : t > DUR - 0.8 ? ease((DUR - t) / 0.8) : 1;
    const focus = this.inVehicle ? this.vehicle.position : this.player.position;
    const hz = this.hordeZ + 8;
    const hx = getRoadCenterX(hz);
    const hy = getTerrainHeight(hx, hz);
    // Göz: aracın biraz önünde ve yukarısında, sürüye bakar (araç da kadrajın önünde kalır)
    const eye = this._revealEye || (this._revealEye = new THREE.Vector3());
    const look = this._revealLook || (this._revealLook = new THREE.Vector3());
    const drift = (t / DUR) * 3;
    // Kamera araçla sürü arasında, sürüye doğru yavaşça yaklaşır (dolly-in)
    const k = 0.42 + (t / DUR) * 0.12;
    const ez = focus.z + (hz - focus.z) * k;
    const ex = getRoadCenterX(ez) + 3.2 + drift * 0.4;
    eye.set(ex, getTerrainHeight(ex, ez) + 5.2 + drift * 0.3, ez);
    look.set(hx, hy + 1.4, hz + 6);
    this._camSaved = { pos: this.camera.position.clone(), quat: this.camera.quaternion.clone() };
    const rigLook = this.camera.position.clone().add(this.camera.getWorldDirection(new THREE.Vector3()).multiplyScalar(20));
    this.camera.position.lerp(eye, w);
    this.camera.lookAt(rigLook.lerp(look, w));
  }

  _loop() {
    requestAnimationFrame(this._boundLoop);
    const rawDt = this.clock.getDelta();
    const dt = Math.min(0.05, rawDt);
    this.adaptiveQuality.sample(rawDt, this.state === 'playing');
    this.gamepad?.update();
    this.tutorial?.setVisible(this.state === 'playing');
    if (this.finale.active) this.finale.setHudVisible(this.state === 'playing');
    if (this.state === 'intro' && this.introCinematic) {
      this._pauseRendered = false;
      this.introCinematic.update(dt);
      if (this.state === 'intro' && this.introCinematic) {
        this.introCinematic.renderMirrors(this.renderer);
        this._updatePostFX(dt);
        this.postFX.render(this.introCinematic.scene, this.introCinematic.camera);
        return;
      }
    }
    if (this.state === 'base_discovery') {
      this._pauseRendered = false;
      this.baseDiscoveryCinematic.update(dt);
      if (this.state === 'base_discovery') {
        this._updatePostFX(dt);
        this.postFX.render(this.baseDiscoveryCinematic.scene, this.baseDiscoveryCinematic.camera);
        return;
      }
    }

    // Skip redundant WebGL rendering while paused or configuring skills (0% idle GPU!)
    if (this.state === 'paused' || this.state === 'skills') {
      this._step(dt);
      if (!this._pauseRendered) {
        const pauseScene =
          this.state === 'skills' && (this.skillsReturnState === 'base' || this.skillsReturnState === 'cabin')
            ? null
            : this.scene;
        if (pauseScene) this.postFX.render(pauseScene, this.camera);
        this._pauseRendered = true;
      }
      return;
    }
    this._pauseRendered = false;

    // Ağır çekim / çarpma duraklaması: yalnızca simülasyon yavaşlar, efektler ve arayüz gerçek zamanlı akar
    const simDt = this.state === 'playing' ? dt * this._updateTimeScale(dt) : dt;
    this._step(simDt);
    this._updatePostFX(dt);
    if (this.state === 'cabin' || this.state === 'cabin_ui') {
      this.postFX.render(this.cabinInterior.scene, this.camera);
      return;
    }
    if (this.state === 'garage' || this.state === 'base') {
      const baseMirrorFps =
        this.graphicsQuality !== 'low' &&
        ((this.state === 'garage' && this.garageCockpitPreview) ||
          (this.state === 'base' && this.baseInVehicle && this.cameraRig.mode === 'fp'));
      this.garageBase.vehicle.updateMirrors(this.renderer, this.garageBase.scene, baseMirrorFps);
      this.postFX.render(this.garageBase.scene, this.camera);
      return;
    }
    const mirrorFps =
      this.graphicsQuality !== 'low' &&
      this.state === 'playing' &&
      this.inVehicle &&
      this.cameraRig.mode === 'fp';
    const cullOpts = this._cullOpts;
    cullOpts.encounters = this.survivors.encounters;
    cullOpts.zombies = this.zombies.zombies;
    cullOpts.bridge = this.bridge;
    cullOpts.checkpoints = this.checkpoints;
    // Sisin ötesi: sis rengine tamamen gömülmüş nesneleri çizme (fırtınada sis yaklaştıkça daha da hafifler)
    cullOpts.maxDist = this.scene.fog ? this.scene.fog.far + 30 : Infinity;
    if (mirrorFps) {
      cullOpts.mirrorRearZ = this.vehicle.position.z;
      cullWorldByCamera(this.world, this.camera, cullOpts);
      this.vehicle.updateMirrors(this.renderer, this.scene, true);
    } else {
      cullOpts.mirrorRearZ = null;
      cullWorldByCamera(this.world, this.camera, cullOpts);
    }
    this.postFX.render(this.scene, this.camera);
  }

  // Bölüme ve ilerlemeye göre hava: B1 açık başlar, köprüden sonra fırtına yaklaşır; B2 yağmurlu;
  // B3 ve hızlı demo baştan fırtına.
  _applyWeatherSchedule(progress, immediate) {
    if (!this.weather) return;
    const s01 = (a, b, x) => THREE.MathUtils.smoothstep(x, a, b);
    let rain = 0;
    let storm = 0;
    const id = this._demoMode ? 'demo' : this.activeLevelConfig?.id || 'level_1';
    if (id === 'demo' || id === 'level_3') {
      rain = 1;
      storm = 1;
    } else if (id === 'level_2') {
      rain = 0.55 + 0.45 * s01(0.2, 0.45, progress);
      storm = s01(0.25, 0.55, progress);
    } else {
      rain = 0.9 * s01(0.3, 0.42, progress);
      storm = s01(0.4, 0.58, progress);
    }
    if (immediate) this.weather.setImmediate({ intensity: rain, storm });
    else this.weather.setTargets({ intensity: rain, storm });
    if (!immediate && !this._stormAnnounced && storm > 0.05 && this.state === 'playing') {
      this._stormAnnounced = true;
      this.showToast('Fırtına yaklaşıyor! Görüş azalacak — farlar otomatik açıldı.', 'warning');
      this.weather.strike(this.vehicle.position, this.camera);
    }
  }

  // Görüntü efektlerinin canlı girdileri: nabız vuruşu, düşük can, ağır çekim, gece karanlığı
  _updatePostFX(dt) {
    const playing = this.state === 'playing';
    const st = this.state;
    const gradeId =
      st === 'base' || st === 'garage' || st === 'cabin' || st === 'cabin_ui' || st === 'base_discovery'
        ? 'base'
        : this._demoMode
          ? 'demo'
          : this.activeLevelConfig?.id || 'level_1';
    if (gradeId !== this.postFX.gradeId) this.postFX.setGrade(gradeId);
    const bpm = this._lastBpm || 72;
    this._beatPhase = (this._beatPhase + dt * (bpm / 60)) % 1;
    const env = Math.exp(-this._beatPhase * 7) + 0.6 * Math.exp(-Math.max(0, this._beatPhase - 0.18) * 9) * (this._beatPhase > 0.18 ? 1 : 0);
    const tension = playing ? this.tension || 0 : 0;
    const beat = Math.min(1, env * THREE.MathUtils.smoothstep(tension, 0.45, 0.95));
    const wrapped = this._beatPhase < (this._prevBeatPhase ?? 0);
    this._prevBeatPhase = this._beatPhase;
    const lowHp = playing ? this.lowHealth || 0 : 0;
    if (playing && wrapped && (tension > 0.62 || lowHp > 0.3)) {
      this.ambient.heartbeat(Math.max(lowHp, (tension - 0.5) * 2));
    }
    if (this.weather && (playing || st === 'paused')) this.postFX.flash(this.weather.flash);
    const hordeGap = playing ? Math.max(0, this.hordeZ - (this.inVehicle ? this.vehicle.position.z : this.player.position.z)) : 999;
    this.ambient.update({
      rain: this.weather && playing ? this.weather.intensity : 0,
      horde: playing ? 1 - THREE.MathUtils.smoothstep(hordeGap, 14, 110) : 0,
      tension,
      active: playing,
    });
    this.postFX.update(dt, {
      lowHealth: playing ? this.lowHealth || 0 : 0,
      beat,
      slowMo: playing ? this._slowMoAmount || 0 : 0,
      darkness: playing ? this.effectiveDarkness ?? this.timeOfDay?.state?.darkness ?? 0 : this.timeOfDay?.state?.darkness || 0,
    });
    this.beatEnvelope = beat;
  }
}

const game = new VadiKacisiGame();
if (import.meta.env.DEV) {
  window.__vadiGame = game;
  window.__terrain = { getRoadCenterX, getRoadYaw, getTerrainHeight };
}

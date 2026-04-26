import {
  ArcRotateCamera,
  Color3,
  Color4,
  Constants,
  DefaultRenderingPipeline,
  DynamicTexture,
  Engine,
  GlowLayer,
  HDRCubeTexture,
  HemisphericLight,
  Layer,
  LensFlare,
  LensFlareSystem,
  Mesh,
  MeshBuilder,
  ParticleSystem,
  PBRMaterial,
  PointLight,
  Scene,
  SpotLight,
  StandardMaterial,
  Texture,
  Vector3,
} from '@babylonjs/core'
import '@babylonjs/loaders'
import * as CANNON from 'cannon-es'
import { computeMenuOrbitPosition } from './CameraSystem'
import { createPhysicsWorld } from './PhysicsWorld'
import { PlayerActor } from '../actors/PlayerActor'
import { PoliceActor } from '../actors/PoliceActor'
import { RivalActor } from '../actors/RivalActor'
import { AudioSystem } from '../systems/AudioSystem'
import { CinematicMediaManager } from '../systems/CinematicMediaManager'
import { CrowdAI } from '../systems/CrowdAI'
import { EnvironmentManager } from '../systems/EnvironmentManager'
import { AvatarCustomizer } from '../systems/AvatarCustomizer'
import { MissionManager } from '../systems/MissionManager'
import { PhoneSystem } from '../systems/PhoneSystem'
import { ReputationManager } from '../systems/ReputationManager'
import { SurvivalMetrics } from '../systems/SurvivalMetrics'
import { VehicleHealthSystem } from '../systems/VehicleHealthSystem'
import { AllySystem } from '../systems/AllySystem'
import { EconomySystem } from '../systems/EconomySystem'
import { ThermalSimulationSystem } from '../systems/ThermalSimulationSystem'
import { CityEventManager, type CityEventKind } from '../systems/CityEventManager'
import { NavigationSystem } from '../systems/NavigationSystem'
import { TrafficSystem } from '../systems/TrafficSystem'
import type { HudMarker, HudTelemetry } from '../ui/HUD'

export type GameTelemetry = HudTelemetry
type BuildingLayoutEntry = { x: number; y: number; z: number; sx: number; sy: number; sz: number }
type GameState = 'loading' | 'intro' | 'menu' | 'racing'
type IntroHelicopter = { root: Mesh; bladeMain: Mesh; bladeTail: Mesh }

export class GameScene {
  private readonly engine: Engine
  private readonly scene: Scene
  private readonly world: CANNON.World
  private readonly car: PlayerActor
  private readonly enemy: RivalActor
  private readonly police: PoliceActor
  private readonly audio: AudioSystem
  private readonly camera: ArcRotateCamera
  private readonly traffic: TrafficSystem
  private readonly crowdAI: CrowdAI
  private readonly cinematicMedia: CinematicMediaManager
  private readonly phoneSystem: PhoneSystem
  private readonly missionManager: MissionManager
  private readonly reputation: ReputationManager
  private readonly survival: SurvivalMetrics
  private readonly vehicleHealth: VehicleHealthSystem
  private readonly allies: AllySystem
  private readonly economy: EconomySystem
  private readonly thermal: ThermalSimulationSystem
  private readonly cityEvents: CityEventManager
  private readonly navigation: NavigationSystem
  private readonly environment: EnvironmentManager
  private readonly speedPipeline: DefaultRenderingPipeline
  private readonly updateTelemetry: (telemetry: GameTelemetry) => void
  private glowLayer: GlowLayer | null = null
  private hemiLight: HemisphericLight | null = null
  private asphaltMaterial: PBRMaterial | null = null
  private gameState: GameState = 'menu'
  private loadingProgress = 1
  private menuShotTimer = 0
  private menuTransitionTimer = 0
  private menuAmbienceStarted = false
  private startSequenceActive = false
  private countdownValue = 3
  private countdownTimer = 0
  private flashAlpha = 0
  private whipPanTimer = 0
  private previousSpeedKmh = 0
  private shakeIntensity = 0
  private shakeTimer = 0
  private readonly mapHalfSize = 92
  private readonly buildingLayout: BuildingLayoutEntry[] = []
  private checkpoints: Mesh[] = []
  private checkpointIndex = 0
  private enemyCheckpointIndex = 0
  private raceMessage = 'READY'
  private raceMessageTimer = 1.6
  private raceTimeSec = 0
  private victory = false
  private readonly rainLayer: Layer
  private readonly speedLinesLayer: Layer
  private readonly lightTrailsLayer: Layer
  private readonly radialBlurLayer: Layer
  private menuSmoke: ParticleSystem | null = null
  private menuExhaustSmoke: ParticleSystem | null = null
  private menuWheelSmokeL: ParticleSystem | null = null
  private menuWheelSmokeR: ParticleSystem | null = null
  private exhaustFireBurst: ParticleSystem | null = null
  private barrelFireParticles: ParticleSystem[] = []
  private starterModel: Mesh | null = null
  private crowdMeshes: Mesh[] = []
  private neonBillboardMats: StandardMaterial[] = []
  private lensFlareEmitter: PointLight | null = null
  private crowdAnimTime = 0
  private neonBeatTime = 0
  private introLeadRoot: Mesh | null = null
  private introRivalRoot: Mesh | null = null
  private introPoliceRoot: Mesh | null = null
  private introLeadStageParts: [Mesh[], Mesh[], Mesh[]] = [[], [], []]
  private introRivalStageParts: [Mesh[], Mesh[], Mesh[]] = [[], [], []]
  private introPoliceLights: PointLight[] = []
  private introCarSpeed = 0
  private introStageLabel: string | undefined
  private introSceneLabel: string | undefined
  private introNarration: string | undefined
  private introFinalCardAlpha = 0
  private introVoiceSubtitle: string | undefined
  private introVoiceSubtitleAlpha = 0
  private lastIntroCameraPhase = -1
  private lastVoiceLineIndex = -1
  private introTrafficCars: Mesh[] = []
  private introHelicopters: IntroHelicopter[] = []
  private introCrowdClones: Mesh[] = []

  private heatLevel = 0
  private wantedBlink = false
  private blinkTimer = 0
  private wasNitroActive = false
  private defeat = false
  private missionMenuIndex = 0
  private missionCinematicTimer = 0
  private missionCinematicText: string | undefined
  private allySecurityByZone: Record<string, number> = {}
  private marketMenuIndex = 0
  private inactivitySeconds = 0
  private distanceKmAccumulator = 0
  private currentCityEventKind: CityEventKind = 'race-night'
  private readonly navNodeMarkers: { x: number; y: number }[]
  private policeBlockades: Mesh[] = []
  private policeBlockadeBodies: CANNON.Body[] = []
  private socialFeedTimer = 0

  private introTimer = 0
  private introSkipped = false
  private lastIntroPhase = -1
  private readonly INTRO_DURATION = 18.0

  constructor(canvas: HTMLCanvasElement, updateTelemetry: (telemetry: GameTelemetry) => void) {
    this.updateTelemetry = updateTelemetry
    this.engine = new Engine(canvas, true, {
      preserveDrawingBuffer: true,
      stencil: true,
      powerPreference: 'high-performance',
      adaptToDeviceRatio: true,
    })
    this.scene = new Scene(this.engine)
    this.scene.clearColor.set(0.01, 0.01, 0.03, 1)

    this.world = createPhysicsWorld()

    this.createEnvironment()
    this.checkpoints = this.createCheckpoints()
    this.camera = this.createCamera()
    this.speedPipeline = this.enableSpeedPipeline(this.camera)
    if (!this.hemiLight || !this.glowLayer || !this.asphaltMaterial) {
      throw new Error('Environment prerequisites missing')
    }
    this.environment = new EnvironmentManager({
      scene: this.scene,
      camera: this.camera,
      hemiLight: this.hemiLight,
      glowLayer: this.glowLayer,
      asphaltMaterial: this.asphaltMaterial,
    })
    this.environment.setMode('night')
    this.environment.setRainEnabled(true)

    this.car = new PlayerActor(this.scene, this.world, () => {
      this.heatLevel = Math.min(5, this.heatLevel + 0.6)
    })
    const raceFinish = new Vector3(-38, 0.6, -16)
    const rivalSpawn = raceFinish.add(new Vector3(0, 0, 520))
    this.enemy = new RivalActor(this.scene, [
      new Vector3(42, 0.6, 8),
      new Vector3(-14, 0.6, 42),
      new Vector3(-38, 0.6, -16),
      new Vector3(0, 0.6, 0),
    ], rivalSpawn)
    this.police = new PoliceActor(this.scene)
    this.audio = new AudioSystem()
    this.traffic = new TrafficSystem(this.scene, {
      onHorn: () => this.audio.playHorn(),
      onPlayerCollision: (impactForce, collisionNormal) => {
        this.heatLevel = Math.min(5, this.heatLevel + 0.55)
        this.audio.playCrashMetal()
        this.audio.playCrashCrunch(impactForce)
        this.car.applyImpact(collisionNormal, impactForce)
        this.vehicleHealth.applyDamage(Math.min(0.2, impactForce * 0.12))
        this.triggerScreenShake(impactForce)
      },
    })
    this.crowdAI = new CrowdAI(this.scene)
    this.cinematicMedia = new CinematicMediaManager(this.scene)
    this.phoneSystem = new PhoneSystem()
    this.reputation = new ReputationManager()
    this.economy = new EconomySystem()
    this.thermal = new ThermalSimulationSystem()
    this.cityEvents = new CityEventManager()
    this.navigation = new NavigationSystem()
    this.navNodeMarkers = this.toHudPoints(this.navigation.getNodes())
    this.missionManager = new MissionManager(this.reputation, this.phoneSystem)
    this.survival = new SurvivalMetrics(this.scene, this.phoneSystem)
    this.vehicleHealth = new VehicleHealthSystem(this.scene, this.car.getMesh(), this.phoneSystem)
    this.allies = new AllySystem(this.scene, this.survival.getSafeZoneRefs(), this.phoneSystem)
    new AvatarCustomizer(this.car)
    this.policeBlockades = this.createPoliceBlockades()
    this.policeBlockadeBodies = this.createPoliceBlockadeBodies()
    const overlays = this.createSpeedOverlays()
    this.rainLayer = overlays.rainLayer
    this.speedLinesLayer = overlays.speedLinesLayer
    this.lightTrailsLayer = overlays.lightTrailsLayer
    this.radialBlurLayer = overlays.radialBlurLayer
    // Reflection probe disabled to avoid runtime issues when no environment texture is loaded.
    this.createUndergroundMeetSet()
    this.createIntroRaceActors()
    this.scene.executeWhenReady(() => {
      this.loadingProgress = 1
      this.gameState = 'menu'
      this.audio.playPowerOn()
      this.audio.setMenuAmbience(true)
      this.menuAmbienceStarted = true
    })

    this.engine.runRenderLoop(this.update)
    window.addEventListener('resize', this.handleResize)
    window.addEventListener('keydown', this.handleIntroSkip)
    window.addEventListener('keydown', this.handlePhoneControls)
    window.addEventListener('pointerdown', this.handleIntroSkip)
  }

  dispose(): void {
    window.removeEventListener('resize', this.handleResize)
    window.removeEventListener('keydown', this.handleIntroSkip)
    window.removeEventListener('keydown', this.handlePhoneControls)
    window.removeEventListener('pointerdown', this.handleIntroSkip)
    this.engine.stopRenderLoop(this.update)
    this.audio.dispose()
    this.enemy.dispose()
    this.police.dispose()
    this.traffic.dispose()
    this.crowdAI.dispose()
    this.cinematicMedia.dispose()
    this.environment.dispose()
    this.vehicleHealth.dispose()
    this.car.dispose()
    this.rainLayer.dispose()
    this.speedLinesLayer.dispose()
    this.lightTrailsLayer.dispose()
    this.radialBlurLayer.dispose()
    this.glowLayer?.dispose()
    this.exhaustFireBurst?.dispose()
    this.menuExhaustSmoke?.dispose()
    this.menuWheelSmokeL?.dispose()
    this.menuWheelSmokeR?.dispose()
    this.barrelFireParticles.forEach((p) => p.dispose())
    this.lensFlareEmitter?.dispose()
    this.introLeadRoot?.dispose()
    this.introRivalRoot?.dispose()
    this.introPoliceRoot?.dispose()
    this.introTrafficCars.forEach((m) => m.dispose())
    this.introHelicopters.forEach((h) => {
      h.bladeMain.dispose()
      h.bladeTail.dispose()
      h.root.dispose()
    })
    this.introCrowdClones.forEach((m) => m.dispose())
    this.introPoliceLights.forEach((l) => l.dispose())
    this.policeBlockades.forEach((b) => b.dispose())
    this.policeBlockadeBodies.forEach((b) => this.world.removeBody(b))
    this.scene.dispose()
    this.engine.dispose()
  }

  private update = (): void => {
    const dt = Math.min(0.033, this.engine.getDeltaTime() / 1000)
    let activeCityEvent = this.cityEvents.getActiveEvent()
    this.applyCityEventToWorld(activeCityEvent.kind)
    const playerPosEarly = this.car.getPosition()
    const policePosEarly = this.police.isActive() ? this.police.getPosition() : null
    this.phoneSystem.update(dt)
    this.missionManager.update(dt, this.car.getPosition())
    const currentOffers = this.missionManager.getAvailableMissions()
    if (currentOffers.length === 0) {
      this.missionMenuIndex = 0
    } else if (this.missionMenuIndex >= currentOffers.length) {
      this.missionMenuIndex = currentOffers.length - 1
    }
    if (this.previousSpeedKmh < 2 && this.gameState === 'racing') {
      this.inactivitySeconds += dt
    } else {
      this.inactivitySeconds = 0
    }
    const survivalState = this.survival.update(
      dt,
      this.previousSpeedKmh,
      this.gameState === 'racing',
      playerPosEarly,
      policePosEarly,
      this.allySecurityByZone,
    )
    const restedZone = this.survival.consumeRestEvent()
    if (restedZone) {
      activeCityEvent = this.cityEvents.rollEvent()
      this.applyCityEventToWorld(activeCityEvent.kind)
      this.cinematicMedia.triggerNewsFlash(`CITY EVENT: ${activeCityEvent.title}`)
      this.phoneSystem.push({
        title: `City Event // ${activeCityEvent.title}`,
        body: activeCityEvent.description,
        channel: 'civil',
      })
      void restedZone
    }
    const repairCost = this.economy.repairCost(this.vehicleHealth.getHealth()) * dt * 0.8
    const canAffordRepair = this.economy.getCredits() > repairCost
    if (survivalState.canRest && !this.police.isActive() && canAffordRepair) {
      this.economy.spendCredits(repairCost)
      this.vehicleHealth.update(dt, true, Boolean(survivalState.currentZoneId))
      this.survival.refuelLegal()
    } else {
      this.vehicleHealth.update(dt, false, Boolean(survivalState.currentZoneId))
    }
    const allyUpdate = this.allies.update(
      dt,
      Boolean(survivalState.currentZoneId),
      this.heatLevel,
      survivalState.currentZoneId,
      this.inactivitySeconds,
    )
    this.allySecurityByZone = Object.fromEntries(allyUpdate.statuses.map((s) => [s.zoneId, s.securityLevel]))
    if (allyUpdate.heatReduction > 0) {
      this.heatLevel = Math.max(0, this.heatLevel - allyUpdate.heatReduction * dt)
    }
    this.socialFeedTimer += dt
    if (this.socialFeedTimer > 18) {
      this.socialFeedTimer = 0
      const blurbs = [
        '¿Vieron el deportivo cian pasando por el tunel? Casi me choca.',
        'Reporte civil: patrullas cerrando calles del centro.',
        'Dicen que hay carrera ilegal en el distrito norte.',
      ]
      this.phoneSystem.pushSocialPost(blurbs[Math.floor(Math.random() * blurbs.length)])
    }
    this.updateMissionEvents()
    this.environment.update()
    this.cinematicMedia.update(dt, this.car.getPosition(), this.previousSpeedKmh)
    this.loadingProgress = Math.min(0.96, this.loadingProgress + dt * 0.45)
    this.flashAlpha = Math.max(0, this.flashAlpha - dt * 2.2)
    this.missionCinematicTimer = Math.max(0, this.missionCinematicTimer - dt)
    if (this.missionCinematicTimer <= 0) {
      this.missionCinematicText = undefined
    }

    // ── INTRO ──────────────────────────────────────────────────────────────
    if (this.gameState === 'intro') {
      this.introTimer += dt
      this.updateIntroRaceSequence(dt)
      this.updateIntroCamera(dt)
      this.updateTrailerEffects(dt)
      const done = this.introTimer >= this.INTRO_DURATION || this.introSkipped
      if (done) {
        this.introSkipped = false
        this.setIntroActorsEnabled(false)
        this.audio.updateIntroHelicopterAmbience(false, 0, 0)
        this.gameState = 'menu'
        this.audio.setMenuAmbience(true)
        this.menuAmbienceStarted = true
      }
      this.updateTelemetry({
        gameState: this.gameState,
        loadingProgress: 1,
        flashAlpha: 0,
        speedKmh: 0,
        nitro: 1,
        heatLevel: 0,
        wantedBlink: false,
        minimap: [],
        raceTimeSec: 0,
        checkpointsCleared: 0,
        victory: false,
        defeat: false,
        introTimer: this.introTimer,
        introStageLabel: this.introStageLabel,
        introSceneLabel: this.introSceneLabel,
        introNarration: this.introNarration,
        introFinalCardAlpha: this.introFinalCardAlpha,
        introVoiceSubtitle: this.introVoiceSubtitle,
        introVoiceSubtitleAlpha: this.introVoiceSubtitleAlpha,
      })
      this.scene.render()
      return
    }

    // ── LOADING / MENU ──────────────────────────────────────────────────────
    if (this.gameState !== 'racing') {
      this.updateMenuCamera(dt)
      this.updateTrailerEffects(dt)
      const profile = this.reputation.getProfile()
      const cityMultiplier = activeCityEvent.allyCostMultiplier
      this.crowdAI.update(dt, this.car.getPosition(), 0, false, profile.streetCred, profile.citizenRating)
      if (this.gameState === 'menu') {
        this.updateStartSequence(dt)
      }
      this.updateTelemetry({
        gameState: this.gameState,
        loadingProgress: this.loadingProgress,
        flashAlpha: this.flashAlpha,
        speedKmh: 0,
        nitro: 1,
        heatLevel: this.heatLevel,
        wantedBlink: false,
        minimap: this.createMiniMapMarkers(this.car.getPosition()),
        raceMessage:
          this.gameState === 'menu'
            ? this.startSequenceActive
              ? this.countdownValue > 0
                ? `${this.countdownValue}`
                : 'GO!'
              : undefined
            : undefined,
        raceTimeSec: 0,
        checkpointsCleared: 0,
        victory: false,
        defeat: false,
        missionRoute: this.createMissionRoute(this.car.getPosition()),
        navigationNodes: this.navNodeMarkers,
        phoneNotificationTitle: this.phoneSystem.getCurrent()?.title,
        phoneNotificationBody: this.phoneSystem.getCurrent()?.body,
        phoneNotificationChannel: this.phoneSystem.getCurrent()?.channel,
        missionAppOpen: this.phoneSystem.isMissionAppOpen(),
        missionMenuIndex: this.missionMenuIndex,
        missionOffers: this.missionManager.getAvailableMissions().map((m) => ({
          id: m.id,
          title: m.title,
          kind: m.kind,
          rewardStreetCred: m.rewardStreetCred,
          rewardCitizenRating: m.rewardCitizenRating,
          policeRisk: m.policeRisk,
          description: m.description,
        })),
        activeMissionTitle: this.missionManager.getActiveMission()?.title,
        fatigue: this.survival.getFatigue(),
        protectorContracts: this.survival.getProtectorContracts(),
        missionCinematicText: this.missionCinematicText,
        vehicleHealth: this.vehicleHealth.getHealth(),
        bondCentralStatus: this.phoneSystem.getBondCentralStatus(),
        phoneTab: this.phoneSystem.getTab(),
        marketMenuIndex: this.marketMenuIndex,
        bondCredits: this.economy.getCredits(),
        quickRepairKits: this.economy.getQuickRepairKits(),
        bribes: this.economy.getBribes(),
        fuelCannisters: this.economy.getFuelCannisters(),
        vehiclePowerHealth: this.vehicleHealth.getModularHealth().power,
        vehicleSteeringHealth: this.vehicleHealth.getModularHealth().steering,
        vehicleGripHealth: this.vehicleHealth.getModularHealth().grip,
        engineTemp: this.thermal.getTelemetry().engineTemp,
        brakeTemp: this.thermal.getTelemetry().brakeTemp,
        cityEventTitle: activeCityEvent.title,
        profileId: this.phoneSystem.getProfileCard().id,
        profileTotalCredits: this.phoneSystem.getProfileCard().stats.totalCreditsEarned,
        profileKm: this.phoneSystem.getProfileCard().stats.kmDriven,
        profileMissions: this.phoneSystem.getProfileCard().stats.missionsSucceeded,
        streetCred: profile.streetCred,
        citizenRating: profile.citizenRating,
        marketPriceQuickRepair: this.economy.getDynamicPrice('quick-repair', this.heatLevel, profile.streetCred, cityMultiplier),
        marketPriceBribe: this.economy.getDynamicPrice('bribe', this.heatLevel, profile.streetCred, cityMultiplier),
        marketPriceArmor: this.economy.getDynamicPrice('armor', this.heatLevel, profile.streetCred, cityMultiplier),
        marketPriceAllyStandard: this.economy.getDynamicPrice('ally-standard', this.heatLevel, profile.streetCred, cityMultiplier),
        marketPriceAllyElite: this.economy.getDynamicPrice('ally-elite', this.heatLevel, profile.streetCred, cityMultiplier),
        marketPriceFuelCannister: this.economy.getDynamicPrice('fuel-cannister', this.heatLevel, profile.streetCred, cityMultiplier),
        fuel: this.survival.getFuel(),
        driverRank: this.getDriverRank(profile.streetCred),
        missionHistory: this.phoneSystem.getProfileCard().missionHistory.map((h) => ({
          title: h.title,
          result: h.result,
          credits: h.credits,
        })),
        bandChat: this.phoneSystem.getBandChatMessages(),
        socialFeed: this.phoneSystem.getSocialFeed(),
      })
      this.scene.render()
      return
    }

    this.world.step(1 / 60, dt, 3)

    const handlingPenalty = this.survival.getHandlingPenalty() + this.vehicleHealth.getHandlingPenalty()
    const enginePenalty = this.vehicleHealth.getEnginePenalty()
    const carTelemetry = this.car.update(dt, this.heatLevel, handlingPenalty, enginePenalty, {
      engineCoughChance: this.vehicleHealth.getEngineCoughProbability(),
      suspensionPull: this.vehicleHealth.getSuspensionPull(),
      gripRecoveryPenalty: this.vehicleHealth.getGripPenalty(),
      maxSpeedFactor: this.vehicleHealth.getMaxSpeedFactor(),
      brakeFadePenalty: this.thermal.getBrakeFadePenalty(),
    })
    const playerPos = this.car.getPosition()
    this.survival.consumeFuel(dt, carTelemetry.speedKmh, carTelemetry.nitroActive, carTelemetry.accelerating)
    if (this.survival.isOutOfFuel()) {
      this.vehicleHealth.applyTargetedDamage('power', 0.002)
      if (this.heatLevel > 1.2) {
        const active = this.missionManager.getActiveMission()
        const loss = active ? Math.round((active.rewardStreetCred + active.rewardCitizenRating) * 35) : 220
        this.missionManager.failActiveMission('Out of fuel during pursuit')
        this.economy.spendCredits(Math.min(this.economy.getCredits(), loss))
        this.heatLevel = Math.min(5, this.heatLevel + 1)
        this.raceMessage = 'ARRESTED // OUT OF FUEL'
        this.raceMessageTimer = 2.5
      }
    }
    const playerVel = this.car.getVelocity()
    const profile = this.reputation.getProfile()
    const cityMultiplier = activeCityEvent.allyCostMultiplier
    const crowd = this.crowdAI.update(
      dt,
      playerPos,
      carTelemetry.speedKmh,
      this.gameState === 'racing',
      profile.streetCred,
      profile.citizenRating,
    )
    if (crowd.policeReports > 0) {
      this.heatLevel = Math.min(5, this.heatLevel + crowd.policeReports * 0.35 * activeCityEvent.heatMultiplier)
      this.reputation.reduceCitizenRating(crowd.policeReports * 1.6)
      this.raceMessage = 'CIVILIANS REPORTED YOU'
      this.raceMessageTimer = 1.2
    }
    if (crowd.recordingPedestrians > 0 && this.gameState === 'racing') {
      this.reputation.addStreetCred(Math.min(0.04, crowd.recordingPedestrians * 0.0008))
    }
    this.updateDynamicCamera(
      dt,
      playerPos,
      carTelemetry.speedKmh,
      carTelemetry.nitroActive,
      this.survival.getCameraJitterMultiplier(),
    )
    this.updateSpeedFX(carTelemetry.speedKmh, carTelemetry.nitroActive)

    const enemyPrevPos = this.enemy.getPosition()
    this.enemy.update(dt, playerPos)
    const enemyPos = this.enemy.getPosition()
    const enemyVel = dt > 0 ? enemyPos.subtract(enemyPrevPos).scale(1 / dt) : Vector3.Zero()
    const enemySpeedKmh = enemyVel.length() * 3.6
    this.traffic.update(dt, playerPos, playerVel, this.car.getMesh(), this.police.isActive())
    this.updateCheckpointRace(dt, playerPos, enemyPos)

    this.thermal.update({
      dt,
      speedKmh: carTelemetry.speedKmh,
      nitroActive: carTelemetry.nitroActive,
      accelerating: carTelemetry.accelerating,
      hardBraking: carTelemetry.hardBraking,
    })
    const thermalTelemetry = this.thermal.getTelemetry()
    if (thermalTelemetry.engineTemp > 0.88 && carTelemetry.accelerating) {
      this.triggerScreenShake(0.14 + (thermalTelemetry.engineTemp - 0.88) * 0.6)
      this.raceMessage = 'ENGINE STRESS // POWER MISFIRE'
      this.raceMessageTimer = Math.max(this.raceMessageTimer, 0.22)
    }
    const thermalPowerDamage = this.thermal.getPowerDamagePerSecond()
    const thermalSteeringDamage = this.thermal.getSteeringDamagePerSecond()
    if (thermalPowerDamage > 0) {
      this.vehicleHealth.applyTargetedDamage('power', thermalPowerDamage * dt * activeCityEvent.damageMultiplier)
    }
    if (thermalSteeringDamage > 0) {
      this.vehicleHealth.applyTargetedDamage('steering', thermalSteeringDamage * dt * activeCityEvent.damageMultiplier)
    }

    if (carTelemetry.collided) {
      this.heatLevel = Math.min(5, this.heatLevel + 0.8 * activeCityEvent.heatMultiplier)
    } else {
      this.heatLevel = Math.max(0, this.heatLevel - dt * 0.08)
    }

    const policeActive = this.heatLevel > 1
    this.police.setActive(policeActive, playerPos, this.heatLevel)
    const targets = [
      { position: playerPos, velocity: playerVel, speedKmh: carTelemetry.speedKmh },
      { position: enemyPos, velocity: enemyVel, speedKmh: enemySpeedKmh },
    ]
    const flankPoint = this.navigation.findFlankPoint(playerPos, this.currentCityEventKind)
    this.police.updateWithFlank(dt, targets, flankPoint, this.heatLevel > 3)
    if (this.police.isActive() && Vector3.Distance(playerPos, this.police.getPosition()) < 4.2) {
      this.vehicleHealth.applyDamage(dt * 0.04 * activeCityEvent.damageMultiplier)
    }
    this.handleBarricadeCollisions(playerPos, carTelemetry.nitroActive, carTelemetry.nitro)
    if (this.vehicleHealth.consumeDestroyedEvent()) {
      const failed = this.missionManager.failActiveMission('Vehicle destroyed during pursuit')
      if (failed) {
        this.raceMessage = 'MISSION FAILED'
        this.raceMessageTimer = 2.4
      }
      this.reputation.reduceCitizenRating(22)
      this.heatLevel = Math.min(5, this.heatLevel + 1.2)
      this.vehicleHealth.resetAfterDestruction()
    }

    this.distanceKmAccumulator += carTelemetry.speedKmh * (dt / 3600)
    if (this.distanceKmAccumulator >= 0.05) {
      this.phoneSystem.addDrivenDistanceKm(this.distanceKmAccumulator)
      this.distanceKmAccumulator = 0
    }

    if (carTelemetry.nitroActive && !this.wasNitroActive) {
      this.audio.triggerNitroWhoosh()
    }
    this.wasNitroActive = carTelemetry.nitroActive

    this.audio.updatePitch(carTelemetry.speedKmh, carTelemetry.accelerating)
    this.audio.setSkid(carTelemetry.drifting)

    this.blinkTimer += dt
    if (this.blinkTimer > 0.25) {
      this.wantedBlink = !this.wantedBlink
      this.blinkTimer = 0
    }

    this.updateTelemetry({
      gameState: this.gameState,
      loadingProgress: this.loadingProgress,
      flashAlpha: this.flashAlpha,
      speedKmh: carTelemetry.speedKmh,
      nitro: carTelemetry.nitro,
      heatLevel: this.heatLevel,
      wantedBlink: this.wantedBlink && this.heatLevel >= 3,
      minimap: this.createMiniMapMarkers(playerPos),
      raceMessage: this.raceMessageTimer > 0 ? this.raceMessage : undefined,
      raceTimeSec: this.raceTimeSec,
      checkpointsCleared: this.checkpointIndex,
      victory: this.victory,
      defeat: this.defeat,
      missionRoute: this.createMissionRoute(playerPos),
      navigationNodes: this.navNodeMarkers,
      phoneNotificationTitle: this.phoneSystem.getCurrent()?.title,
      phoneNotificationBody: this.phoneSystem.getCurrent()?.body,
      phoneNotificationChannel: this.phoneSystem.getCurrent()?.channel,
      missionAppOpen: this.phoneSystem.isMissionAppOpen(),
      missionMenuIndex: this.missionMenuIndex,
      missionOffers: this.missionManager.getAvailableMissions().map((m) => ({
        id: m.id,
        title: m.title,
        kind: m.kind,
        rewardStreetCred: m.rewardStreetCred,
        rewardCitizenRating: m.rewardCitizenRating,
        policeRisk: m.policeRisk,
        description: m.description,
      })),
      activeMissionTitle: this.missionManager.getActiveMission()?.title,
      fatigue: this.survival.getFatigue(),
      protectorContracts: this.survival.getProtectorContracts(),
      missionCinematicText: this.missionCinematicText,
      vehicleHealth: this.vehicleHealth.getHealth(),
      bondCentralStatus: this.phoneSystem.getBondCentralStatus(),
      phoneTab: this.phoneSystem.getTab(),
      marketMenuIndex: this.marketMenuIndex,
      bondCredits: this.economy.getCredits(),
      quickRepairKits: this.economy.getQuickRepairKits(),
      bribes: this.economy.getBribes(),
      fuelCannisters: this.economy.getFuelCannisters(),
      vehiclePowerHealth: this.vehicleHealth.getModularHealth().power,
      vehicleSteeringHealth: this.vehicleHealth.getModularHealth().steering,
      vehicleGripHealth: this.vehicleHealth.getModularHealth().grip,
      engineTemp: this.thermal.getTelemetry().engineTemp,
      brakeTemp: this.thermal.getTelemetry().brakeTemp,
      cityEventTitle: activeCityEvent.title,
      profileId: this.phoneSystem.getProfileCard().id,
      profileTotalCredits: this.phoneSystem.getProfileCard().stats.totalCreditsEarned,
      profileKm: this.phoneSystem.getProfileCard().stats.kmDriven,
      profileMissions: this.phoneSystem.getProfileCard().stats.missionsSucceeded,
      streetCred: profile.streetCred,
      citizenRating: profile.citizenRating,
      marketPriceQuickRepair: this.economy.getDynamicPrice('quick-repair', this.heatLevel, profile.streetCred, cityMultiplier),
      marketPriceBribe: this.economy.getDynamicPrice('bribe', this.heatLevel, profile.streetCred, cityMultiplier),
      marketPriceArmor: this.economy.getDynamicPrice('armor', this.heatLevel, profile.streetCred, cityMultiplier),
      marketPriceAllyStandard: this.economy.getDynamicPrice('ally-standard', this.heatLevel, profile.streetCred, cityMultiplier),
      marketPriceAllyElite: this.economy.getDynamicPrice('ally-elite', this.heatLevel, profile.streetCred, cityMultiplier),
      marketPriceFuelCannister: this.economy.getDynamicPrice('fuel-cannister', this.heatLevel, profile.streetCred, cityMultiplier),
      fuel: this.survival.getFuel(),
      driverRank: this.getDriverRank(profile.streetCred),
      missionHistory: this.phoneSystem.getProfileCard().missionHistory.map((h) => ({
        title: h.title,
        result: h.result,
        credits: h.credits,
      })),
      bandChat: this.phoneSystem.getBandChatMessages(),
      socialFeed: this.phoneSystem.getSocialFeed(),
    })

    this.scene.render()
  }

  private updateDynamicCamera(
    dt: number,
    playerPos: Vector3,
    speedKmh: number,
    nitroActive: boolean,
    fatigueJitterMultiplier = 1,
  ): void {
    const speedRatio = Math.min(1, speedKmh / 220)
    const decel = Math.max(0, this.previousSpeedKmh - speedKmh)
    const isHardBraking = decel > 10

    const targetRadius = nitroActive ? 24 : isHardBraking ? 17.5 : 19 + speedRatio * 3
    const cinematicFovBias = this.missionCinematicTimer > 0 ? -0.08 : 0
    const targetFov = (nitroActive ? 1.02 : isHardBraking ? 0.8 : 0.88 + speedRatio * 0.06) + cinematicFovBias
    const targetBeta = nitroActive ? 1.12 : isHardBraking ? 0.96 : 1.05

    const followLerp = Math.min(1, dt * 4.8)
    const radiusLerp = Math.min(1, dt * 3.2)
    const fovLerp = Math.min(1, dt * 2.8)

    const smoothedTarget = Vector3.Lerp(this.camera.target, playerPos, followLerp)
    this.camera.setTarget(smoothedTarget)
    this.camera.radius += (targetRadius - this.camera.radius) * radiusLerp
    this.camera.fov += (targetFov - this.camera.fov) * fovLerp
    this.camera.beta += (targetBeta - this.camera.beta) * Math.min(1, dt * 2.5)

    // Smoothly rotate camera alpha to stay behind the car's heading
    const carDir = this.car.getDirection()
    if (carDir.lengthSquared() > 0.1) {
      const targetAlpha = Math.atan2(-carDir.z, -carDir.x)
      let alphaDiff = targetAlpha - this.camera.alpha
      while (alphaDiff > Math.PI) alphaDiff -= Math.PI * 2
      while (alphaDiff < -Math.PI) alphaDiff += Math.PI * 2
      this.camera.alpha += alphaDiff * Math.min(1, dt * 2.4)
    }

    this.applyScreenShake(dt, fatigueJitterMultiplier)
    this.previousSpeedKmh = speedKmh
  }

  skipIntro(): void {
    if (this.gameState === 'intro') {
      this.introSkipped = true
    }
  }

  private handleIntroSkip = (): void => {
    if (this.gameState === 'intro') {
      this.introSkipped = true
    }
  }

  private handlePhoneControls = (event: KeyboardEvent): void => {
    if (this.gameState !== 'racing') return
    const key = event.key.toLowerCase()
    if (key === 'r') {
      if (this.economy.useQuickRepairKit()) {
        this.vehicleHealth.applyQuickRepair()
        this.phoneSystem.push({
          title: 'Quick Repair Kit Used',
          body: 'Street repair applied to vehicle modules.',
          channel: 'encrypted',
        })
      }
    }
    if (key === 'b') {
      const bribeWorked = this.economy.tryConsumeBribeInHotZone(this.police.isActive())
      if (bribeWorked) {
        this.heatLevel = Math.max(0, this.heatLevel - 1.6)
        this.phoneSystem.push({
          title: 'Bribe Delivered',
          body: 'Heat dropped after black market payment.',
          channel: 'civil',
        })
      } else {
        this.phoneSystem.push({
          title: 'Bribe Failed',
          body: 'Contact betrayed you. Heat remains active.',
          channel: 'encrypted',
        })
      }
    }
    if (key === 'f') {
      if (this.economy.useFuelCannister()) {
        this.survival.applyFuelCannister()
        this.phoneSystem.push({
          title: 'Fuel Cannister Used',
          body: 'Emergency refuel applied on street.',
          channel: 'encrypted',
        })
      }
    }
    if (key === 'm') {
      this.phoneSystem.toggleMissionApp()
      event.preventDefault()
      return
    }
    if (!this.phoneSystem.isMissionAppOpen()) return
    if (key === '1') {
      this.phoneSystem.setTab('missions')
      event.preventDefault()
      return
    }
    if (key === '2') {
      this.phoneSystem.setTab('market')
      event.preventDefault()
      return
    }
    if (this.phoneSystem.getTab() === 'market') {
      const marketSize = 6
      if (key === 'arrowdown' || key === 's') {
        this.marketMenuIndex = (this.marketMenuIndex + 1) % marketSize
        event.preventDefault()
        return
      }
      if (key === 'arrowup' || key === 'w') {
        this.marketMenuIndex = (this.marketMenuIndex - 1 + marketSize) % marketSize
        event.preventDefault()
        return
      }
      if (key === 'enter') {
        const profile = this.reputation.getProfile()
        const cityMultiplier = this.cityEvents.getActiveEvent().allyCostMultiplier
        const prices = {
          quickRepair: this.economy.getDynamicPrice('quick-repair', this.heatLevel, profile.streetCred, cityMultiplier),
          bribe: this.economy.getDynamicPrice('bribe', this.heatLevel, profile.streetCred, cityMultiplier),
          armor: this.economy.getDynamicPrice('armor', this.heatLevel, profile.streetCred, cityMultiplier),
          allyStandard: this.economy.getDynamicPrice('ally-standard', this.heatLevel, profile.streetCred, cityMultiplier),
          allyElite: this.economy.getDynamicPrice('ally-elite', this.heatLevel, profile.streetCred, cityMultiplier),
          fuelCannister: this.economy.getDynamicPrice('fuel-cannister', this.heatLevel, profile.streetCred, cityMultiplier),
        }
        const activeZone = this.survival.getSafeZoneTelemetry(
          this.car.getPosition(),
          this.police.isActive() ? this.police.getPosition() : null,
          this.allySecurityByZone,
        ).find((z) => z.isNear)?.id ?? this.survival.getSafeZoneRefs()[0]?.id
        let ok = false
        if (this.marketMenuIndex === 0) ok = this.economy.buyQuickRepairKit(prices.quickRepair)
        else if (this.marketMenuIndex === 1) ok = this.economy.buyBribe(prices.bribe)
        else if (this.marketMenuIndex === 2) {
          ok = this.economy.spendCredits(prices.armor)
          if (ok) this.vehicleHealth.upgradeArmor(1)
        } else if (this.marketMenuIndex === 3 && activeZone) {
          ok = this.economy.spendCredits(prices.allyStandard)
          if (ok) this.allies.hireAlly(activeZone, false)
        } else if (this.marketMenuIndex === 4 && activeZone) {
          ok = this.economy.spendCredits(prices.allyElite)
          if (ok) this.allies.hireAlly(activeZone, true)
        } else if (this.marketMenuIndex === 5) {
          ok = this.economy.buyFuelCannister(prices.fuelCannister)
        }
        this.phoneSystem.push({
          title: ok ? 'Black Market Purchase' : 'Insufficient Credits',
          body:
            this.marketMenuIndex === 0
              ? ok
                ? 'Quick Repair Kit delivered.'
                  : `Need ${prices.quickRepair} BOND Credits for Quick Repair Kit.`
              : this.marketMenuIndex === 1
                ? ok
                  ? 'Bribe token delivered.'
                  : `Need ${prices.bribe} BOND Credits for Bribe token.`
                : this.marketMenuIndex === 2
                  ? ok
                    ? 'Armor upgrade installed.'
                    : `Need ${prices.armor} BOND Credits for armor upgrade.`
                  : this.marketMenuIndex === 3
                    ? ok
                      ? 'Standard ally deployed.'
                      : `Need ${prices.allyStandard} BOND Credits for standard ally.`
                    : ok
                      ? 'Elite ally deployed.'
                      : this.marketMenuIndex === 4
                        ? `Need ${prices.allyElite} BOND Credits for elite ally.`
                        : ok
                          ? 'Fuel cannister delivered.'
                          : `Need ${prices.fuelCannister} BOND Credits for fuel cannister.`,
          channel: ok ? 'encrypted' : 'civil',
        })
        event.preventDefault()
      }
      return
    }
    const offers = this.missionManager.getAvailableMissions()
    if (offers.length === 0) return
    if (key === 'arrowdown' || key === 's') {
      this.missionMenuIndex = (this.missionMenuIndex + 1) % offers.length
      event.preventDefault()
      return
    }
    if (key === 'arrowup' || key === 'w') {
      this.missionMenuIndex = (this.missionMenuIndex - 1 + offers.length) % offers.length
      event.preventDefault()
      return
    }
    if (key === 'enter') {
      const chosen = offers[this.missionMenuIndex]
      if (!chosen) return
      this.missionManager.acceptMission(chosen.id)
      this.missionMenuIndex = 0
      event.preventDefault()
      return
    }
    if (key === 'backspace' || key === 'delete' || key === 'x') {
      const chosen = offers[this.missionMenuIndex]
      if (!chosen) return
      this.missionManager.rejectMission(chosen.id)
      this.missionMenuIndex = 0
      event.preventDefault()
    }
  }

  private updateIntroCamera(dt: number): void {
    const t = this.introTimer
    const leadPos = this.introLeadRoot?.position ?? this.car.getPosition()
    const rivalPos = this.introRivalRoot?.position ?? leadPos.add(new Vector3(-4, 0, 0))
    const policePos = this.introPoliceRoot?.position ?? rivalPos.add(new Vector3(0, 0, -6))
    const helicopterPos = this.introHelicopters[0]?.root.position ?? leadPos.add(new Vector3(0, 14, -8))

    // Determine which shot we're in and teleport on cut
    let phase = 0
    if (t < 2.8) phase = 0 // mountain opening
    else if (t < 5.8) phase = 1 // drift side-focus
    else if (t < 8.8) phase = 2 // city traffic weave
    else if (t < 11.8) phase = 3 // police pressure
    else if (t < 14.8) phase = 4 // helicopter overhead
    else phase = 5 // cinematic pull-back to menu

    if (phase !== this.lastIntroPhase) {
      this.lastIntroPhase = phase
      if (phase === 0) {
        this.camera.setTarget(leadPos.add(new Vector3(0, 0.8, 0)))
        this.camera.setPosition(leadPos.add(new Vector3(0, 18, -26)))
      } else if (phase === 1) {
        this.camera.setTarget(leadPos.add(new Vector3(-0.8, 0.6, 0.4)))
        this.camera.setPosition(leadPos.add(new Vector3(-3.8, 0.55, -1.6)))
      } else if (phase === 2) {
        this.camera.setTarget(leadPos.add(new Vector3(0, 0.7, 1.8)))
        this.camera.setPosition(leadPos.add(new Vector3(5, 1.1, 5.2)))
      } else if (phase === 3) {
        this.camera.setTarget(policePos.add(new Vector3(0, 0.7, 2)))
        this.camera.setPosition(policePos.add(new Vector3(-3.1, 1.2, -3.2)))
      } else if (phase === 4) {
        this.camera.setTarget(leadPos.add(new Vector3(0, 0.5, 0)))
        this.camera.setPosition(helicopterPos.add(new Vector3(0, -2.2, -2.8)))
      }
    }

    if (phase === 0) {
      this.camera.position = Vector3.Lerp(this.camera.position, leadPos.add(new Vector3(0, 15, -22)), Math.min(1, dt * 1.8))
      this.camera.setTarget(Vector3.Lerp(this.camera.target, leadPos.add(new Vector3(0, 0.8, 0)), Math.min(1, dt * 2)))
      this.camera.fov += (0.54 - this.camera.fov) * Math.min(1, dt * 1.8)
    } else if (phase === 1) {
      const targetPos = leadPos.add(new Vector3(-3.3, 0.58, -1.5))
      this.camera.position = Vector3.Lerp(this.camera.position, targetPos, Math.min(1, dt * 1.8))
      this.camera.setTarget(Vector3.Lerp(this.camera.target, leadPos.add(new Vector3(-0.4, 0.62, 0.9)), Math.min(1, dt * 2.2)))
      this.camera.fov += (0.48 - this.camera.fov) * Math.min(1, dt * 2.4)
    } else if (phase === 2) {
      const trafficLead = this.introTrafficCars[0]?.position ?? leadPos.add(new Vector3(-3.5, 0, 5))
      const center = leadPos.add(trafficLead).scale(0.5)
      this.camera.position = Vector3.Lerp(this.camera.position, center.add(new Vector3(4.5, 1, 4.2)), Math.min(1, dt * 2))
      this.camera.setTarget(Vector3.Lerp(this.camera.target, leadPos.add(new Vector3(0, 0.7, 2)), Math.min(1, dt * 2.2)))
      this.camera.fov += (0.56 - this.camera.fov) * Math.min(1, dt * 2)
    } else if (phase === 3) {
      this.camera.position = Vector3.Lerp(this.camera.position, policePos.add(new Vector3(-3.4, 1.15, -3.4)), Math.min(1, dt * 2))
      this.camera.setTarget(Vector3.Lerp(this.camera.target, leadPos.add(new Vector3(0, 0.65, 1.6)), Math.min(1, dt * 2.2)))
      this.camera.fov += (0.52 - this.camera.fov) * Math.min(1, dt * 2.1)
    } else if (phase === 4) {
      const orbit = this.introTimer * 0.55
      const topPos = leadPos.add(new Vector3(Math.cos(orbit) * 8, 5.8, Math.sin(orbit) * 8))
      this.camera.position = Vector3.Lerp(this.camera.position, topPos, Math.min(1, dt * 1.7))
      this.camera.setTarget(Vector3.Lerp(this.camera.target, leadPos.add(new Vector3(0, 0.45, 0.6)), Math.min(1, dt * 2)))
      this.camera.fov += (0.6 - this.camera.fov) * Math.min(1, dt * 1.7)
    } else {
      // Ease into menu cam
      const menuPos = this.car.getPosition().add(new Vector3(-0.7, 0.7, -2.6))
      const menuTgt = this.car.getPosition().add(new Vector3(-0.2, 0.7, -1.6))
      this.camera.position = Vector3.Lerp(this.camera.position, menuPos, Math.min(1, dt * 2.8))
      this.camera.setTarget(Vector3.Lerp(this.camera.target, menuTgt, Math.min(1, dt * 2.8)))
      this.camera.fov += (0.78 - this.camera.fov) * Math.min(1, dt * 2.8)
    }

    if (phase !== this.lastIntroCameraPhase) {
      this.lastIntroCameraPhase = phase
      this.audio.playTrailerImpact(1 + phase * 0.08)
      this.triggerScreenShake(0.28 + phase * 0.03)
      this.speedPipeline.chromaticAberration.aberrationAmount = 9 + phase * 1.4
    }
  }

  private createIntroRaceActors(): void {
    const makeCar = (
      name: string,
      color: Color3,
      emissive: Color3,
    ): { root: Mesh; stages: [Mesh[], Mesh[], Mesh[]] } => {
      const root = MeshBuilder.CreateBox(`${name}_root`, { width: 2.1, height: 0.72, depth: 4.3 }, this.scene)
      const bodyMat = new StandardMaterial(`${name}_body`, this.scene)
      bodyMat.diffuseColor = color
      bodyMat.emissiveColor = emissive
      root.material = bodyMat

      const roof = MeshBuilder.CreateBox(`${name}_roof`, { width: 1.35, height: 0.46, depth: 1.7 }, this.scene)
      roof.parent = root
      roof.position = new Vector3(0, 0.45, -0.2)
      roof.material = bodyMat

      const makePart = (
        partName: string,
        opts: { width: number; height: number; depth: number },
        position: Vector3,
        stage: 0 | 1 | 2,
      ) => {
        const part = MeshBuilder.CreateBox(`${name}_${partName}`, opts, this.scene)
        part.parent = root
        part.position = position
        const mat = new StandardMaterial(`${part.name}_mat`, this.scene)
        mat.diffuseColor = new Color3(0.02, 0.02, 0.03)
        mat.emissiveColor = new Color3(0.03, 0.03, 0.04)
        part.material = mat
        part.scaling.set(0.2, 0.2, 0.2)
        return { part, stage }
      }

      const stages: [Mesh[], Mesh[], Mesh[]] = [[], [], []]

      // STAGE 1: front aero kit
      const frontBumper = makePart('front_bumper', { width: 2.08, height: 0.22, depth: 0.36 }, new Vector3(0, -0.18, 2.18), 0)
      const splitter = makePart('splitter', { width: 2.0, height: 0.06, depth: 0.42 }, new Vector3(0, -0.31, 2.28), 0)
      stages[frontBumper.stage].push(frontBumper.part, splitter.part)

      // STAGE 2: hood + canards
      const hood = makePart('hood', { width: 1.48, height: 0.08, depth: 1.45 }, new Vector3(0, 0.34, 0.72), 1)
      const canardL = makePart('canard_l', { width: 0.08, height: 0.08, depth: 0.45 }, new Vector3(-0.96, -0.12, 1.96), 1)
      const canardR = makePart('canard_r', { width: 0.08, height: 0.08, depth: 0.45 }, new Vector3(0.96, -0.12, 1.96), 1)
      stages[hood.stage].push(hood.part, canardL.part, canardR.part)

      // STAGE 3: race stance + wings/flares
      const spoiler = MeshBuilder.CreateBox(`${name}_spoiler`, { width: 1.2, height: 0.12, depth: 0.26 }, this.scene)
      spoiler.parent = root
      spoiler.position = new Vector3(0, 0.62, -1.9)
      const sideSkirtL = MeshBuilder.CreateBox(`${name}_skirt_l`, { width: 0.12, height: 0.18, depth: 3.5 }, this.scene)
      sideSkirtL.parent = root
      sideSkirtL.position = new Vector3(-1.05, -0.26, 0)
      const sideSkirtR = MeshBuilder.CreateBox(`${name}_skirt_r`, { width: 0.12, height: 0.18, depth: 3.5 }, this.scene)
      sideSkirtR.parent = root
      sideSkirtR.position = new Vector3(1.05, -0.26, 0)
      const flareL = MeshBuilder.CreateBox(`${name}_flare_l`, { width: 0.1, height: 0.24, depth: 0.82 }, this.scene)
      flareL.parent = root
      flareL.position = new Vector3(-1.08, -0.16, -1.2)
      const flareR = MeshBuilder.CreateBox(`${name}_flare_r`, { width: 0.1, height: 0.24, depth: 0.82 }, this.scene)
      flareR.parent = root
      flareR.position = new Vector3(1.08, -0.16, -1.2)
      ;[spoiler, sideSkirtL, sideSkirtR, flareL, flareR].forEach((p) => {
        const mat = new StandardMaterial(`${p.name}_mat`, this.scene)
        mat.diffuseColor = new Color3(0.02, 0.02, 0.03)
        mat.emissiveColor = new Color3(0.03, 0.03, 0.04)
        p.material = mat
        p.scaling.set(0.25, 0.25, 0.25)
      })
      stages[2].push(spoiler, sideSkirtL, sideSkirtR, flareL, flareR)
      return { root, stages }
    }

    const lead = makeCar('introLead', new Color3(0.12, 0.12, 0.18), new Color3(0.08, 0.18, 0.28))
    const rival = makeCar('introRival', new Color3(0.18, 0.08, 0.1), new Color3(0.24, 0.07, 0.11))
    this.introLeadRoot = lead.root
    this.introRivalRoot = rival.root
    this.introLeadStageParts = lead.stages
    this.introRivalStageParts = rival.stages

    this.introLeadRoot.position = new Vector3(-1.4, 0.65, -20)
    this.introRivalRoot.position = new Vector3(1.4, 0.65, -21.5)

    this.introPoliceRoot = MeshBuilder.CreateBox('introPolice_root', { width: 2.2, height: 0.76, depth: 4.4 }, this.scene)
    this.introPoliceRoot.position = new Vector3(0, 0.65, -28)
    const policeMat = new StandardMaterial('introPoliceMat', this.scene)
    policeMat.diffuseColor = new Color3(0.08, 0.08, 0.1)
    policeMat.emissiveColor = new Color3(0.08, 0.08, 0.12)
    this.introPoliceRoot.material = policeMat

    const sirenRed = new PointLight('introSirenRed', new Vector3(0.45, 1.05, 0), this.scene)
    const sirenBlue = new PointLight('introSirenBlue', new Vector3(-0.45, 1.05, 0), this.scene)
    sirenRed.parent = this.introPoliceRoot
    sirenBlue.parent = this.introPoliceRoot
    sirenRed.diffuse = new Color3(1, 0.2, 0.25)
    sirenBlue.diffuse = new Color3(0.2, 0.5, 1)
    sirenRed.intensity = 0
    sirenBlue.intensity = 0
    this.introPoliceLights = [sirenRed, sirenBlue]

    // Additional traffic actors for trailer feeling.
    for (let i = 0; i < 5; i += 1) {
      const traffic = MeshBuilder.CreateBox(`introTraffic_${i}`, { width: 1.9, height: 0.7, depth: 3.8 }, this.scene)
      const lane = (i % 3) - 1
      traffic.position = new Vector3(lane * 3.1, 0.6, -9 - i * 7)
      const tMat = new StandardMaterial(`introTrafficMat_${i}`, this.scene)
      tMat.diffuseColor = new Color3(0.08 + i * 0.03, 0.08, 0.1 + (i % 2) * 0.03)
      tMat.emissiveColor = new Color3(0.05, 0.05, 0.08)
      traffic.material = tMat
      this.introTrafficCars.push(traffic)
    }

    // Helicopters for pursuit mood.
    for (let i = 0; i < 2; i += 1) {
      const root = MeshBuilder.CreateBox(`introHeliRoot_${i}`, { width: 1.4, height: 0.6, depth: 2.2 }, this.scene)
      root.position = new Vector3(-7 + i * 14, 7.8 + i * 0.8, -16 - i * 7)
      const hMat = new StandardMaterial(`introHeliMat_${i}`, this.scene)
      hMat.diffuseColor = new Color3(0.08, 0.09, 0.12)
      hMat.emissiveColor = new Color3(0.05, 0.07, 0.1)
      root.material = hMat

      const bladeMain = MeshBuilder.CreateBox(`introHeliBladeMain_${i}`, { width: 4.8, height: 0.05, depth: 0.16 }, this.scene)
      bladeMain.parent = root
      bladeMain.position = new Vector3(0, 0.45, 0)
      const bladeTail = MeshBuilder.CreateBox(`introHeliBladeTail_${i}`, { width: 0.06, height: 0.5, depth: 0.12 }, this.scene)
      bladeTail.parent = root
      bladeTail.position = new Vector3(0, 0.1, -1.26)

      this.introHelicopters.push({ root, bladeMain, bladeTail })
    }

    // Crowd clones on side lines for race-event ambience.
    for (let i = 0; i < 10; i += 1) {
      const side = i % 2 === 0 ? -1 : 1
      const crowd = MeshBuilder.CreateCapsule(`introCrowd_${i}`, { radius: 0.28, height: 1.65, tessellation: 6 }, this.scene)
      crowd.position = new Vector3(side * (7.6 + Math.random() * 2.4), 0.83, -24 + i * 5.2)
      const cMat = new StandardMaterial(`introCrowdMat_${i}`, this.scene)
      cMat.diffuseColor = new Color3(0.04, 0.04, 0.05)
      cMat.emissiveColor = i % 3 === 0 ? new Color3(0.25, 0.08, 0.12) : new Color3(0.08, 0.22, 0.28)
      crowd.material = cMat
      this.introCrowdClones.push(crowd)
      this.glowLayer?.addIncludedOnlyMesh(crowd)
    }

    this.setIntroActorsEnabled(false)
  }

  private setIntroActorsEnabled(enabled: boolean): void {
    this.introLeadRoot?.setEnabled(enabled)
    this.introRivalRoot?.setEnabled(enabled)
    this.introPoliceRoot?.setEnabled(enabled)
    this.introTrafficCars.forEach((m) => m.setEnabled(enabled))
    this.introHelicopters.forEach((h) => h.root.setEnabled(enabled))
    this.introCrowdClones.forEach((m) => m.setEnabled(enabled))
    if (!enabled) {
      this.introPoliceLights.forEach((l) => (l.intensity = 0))
    }
  }

  private updateIntroRaceSequence(dt: number): void {
    if (!this.introLeadRoot || !this.introRivalRoot || !this.introPoliceRoot) {
      return
    }
    this.setIntroActorsEnabled(true)

    const progress = Math.min(1, this.introTimer / this.INTRO_DURATION)
    this.introCarSpeed = 10 + progress * 16
    const forwardStep = this.introCarSpeed * dt
    this.introLeadRoot.position.z += forwardStep
    this.introRivalRoot.position.z += forwardStep * 1.03
    this.introPoliceRoot.position.z += forwardStep * 1.08

    // Keep actors in a looping chase corridor.
    const wrapZ = 30
    const resetZ = -30
    if (this.introLeadRoot.position.z > wrapZ) {
      const delta = this.introLeadRoot.position.z - wrapZ
      this.introLeadRoot.position.z = resetZ + delta
      this.introRivalRoot.position.z = resetZ - 1.5 + delta
      this.introPoliceRoot.position.z = resetZ - 8 + delta
    }

    this.introLeadRoot.position.x = -1.3 + Math.sin(this.introTimer * 1.2) * 0.25
    this.introRivalRoot.position.x = 1.3 + Math.cos(this.introTimer * 1.25) * 0.25
    this.introPoliceRoot.position.x =
      (this.introLeadRoot.position.x + this.introRivalRoot.position.x) * 0.5 + Math.sin(this.introTimer * 2) * 0.18
    this.introLeadRoot.rotation.y = Math.sin(this.introTimer * 1.6) * 0.11
    this.introRivalRoot.rotation.y = Math.cos(this.introTimer * 1.5) * 0.1

    // Drift showcase shots.
    const driftWindow = this.introTimer > 3.1 && this.introTimer < 7.2
    if (driftWindow) {
      const driftPulse = Math.sin(this.introTimer * 8)
      this.introLeadRoot.rotation.z = driftPulse * 0.03
      this.introRivalRoot.rotation.z = -driftPulse * 0.028
    } else {
      this.introLeadRoot.rotation.z *= 0.9
      this.introRivalRoot.rotation.z *= 0.9
    }

    // Traffic crossing and weaving.
    this.introTrafficCars.forEach((traffic, idx) => {
      traffic.position.z += (6.5 + idx * 0.6) * dt
      traffic.position.x += Math.sin(this.introTimer * 0.9 + idx * 0.7) * dt * 0.9
      traffic.rotation.y = Math.sin(this.introTimer * 0.8 + idx) * 0.06
      if (traffic.position.z > 24) {
        traffic.position.z = -34 - idx * 4.5
      }
    })

    // Helicopter motion + rotor spin.
    this.introHelicopters.forEach((heli, idx) => {
      heli.root.position.z += (8.5 + idx) * dt
      heli.root.position.x = -9 + idx * 18 + Math.sin(this.introTimer * (0.9 + idx * 0.15)) * 2.2
      heli.root.position.y = 8 + idx * 0.7 + Math.sin(this.introTimer * (1.4 + idx * 0.2)) * 0.7
      heli.bladeMain.rotation.y += dt * 24
      heli.bladeTail.rotation.x += dt * 28
      if (heli.root.position.z > 28) {
        heli.root.position.z = -34 - idx * 6
      }
    })
    const heliLead = this.introHelicopters[0]
    if (heliLead) {
      const toLead = heliLead.root.position.subtract(this.introLeadRoot.position)
      const near = 1 - Math.min(1, toLead.length() / 30)
      const pan = Math.max(-1, Math.min(1, toLead.x / 14))
      this.audio.updateIntroHelicopterAmbience(true, near, pan)
    } else {
      this.audio.updateIntroHelicopterAmbience(false, 0, 0)
    }

    // Animated crowd pulses.
    this.introCrowdClones.forEach((crowd, idx) => {
      const hop = 1 + Math.abs(Math.sin(this.introTimer * 3 + idx * 0.55)) * 0.08
      crowd.scaling.y = hop
      crowd.position.y = 0.83 + (hop - 1) * 0.25
    })

    // Transformation stages: visible part swaps with synchronized stage labels.
    const upgrade = (parts: Mesh[], p: number, colorBias = 0): void => {
      const grow = 0.25 + p * 0.95
      parts.forEach((part) => {
        part.scaling.set(grow, grow, grow)
        if (part.material instanceof StandardMaterial) {
          part.material.emissiveColor = new Color3(
            0.05 + colorBias + p * 0.2,
            0.09 + p * 0.3,
            0.12 + p * 0.35,
          )
        }
      })
    }
    const stage1 = Math.min(1, Math.max(0, (this.introTimer - 1.1) / 1.0))
    const stage2 = Math.min(1, Math.max(0, (this.introTimer - 3.0) / 1.0))
    const stage3 = Math.min(1, Math.max(0, (this.introTimer - 4.8) / 1.15))
    const rivalLag = 0.45
    const rivalStage1 = Math.min(1, Math.max(0, (this.introTimer - (1.1 + rivalLag)) / 1.0))
    const rivalStage2 = Math.min(1, Math.max(0, (this.introTimer - (3.0 + rivalLag)) / 1.0))
    const rivalStage3 = Math.min(1, Math.max(0, (this.introTimer - (4.8 + rivalLag)) / 1.15))

    upgrade(this.introLeadStageParts[0], stage1)
    upgrade(this.introLeadStageParts[1], stage2, 0.03)
    upgrade(this.introLeadStageParts[2], stage3, 0.05)
    upgrade(this.introRivalStageParts[0], rivalStage1)
    upgrade(this.introRivalStageParts[1], rivalStage2, 0.02)
    upgrade(this.introRivalStageParts[2], rivalStage3, 0.04)

    const stance = stage1 * 0.04 + stage2 * 0.04 + stage3 * 0.045
    const rivalStance = rivalStage1 * 0.04 + rivalStage2 * 0.04 + rivalStage3 * 0.045
    this.introLeadRoot.scaling.y = 1 - stance
    this.introRivalRoot.scaling.y = 1 - rivalStance

    if (stage3 > 0.1) this.introStageLabel = 'STAGE 3'
    else if (stage2 > 0.1) this.introStageLabel = 'STAGE 2'
    else if (stage1 > 0.1) this.introStageLabel = 'STAGE 1'
    else this.introStageLabel = undefined

    if (this.introTimer < 5.8) this.introSceneLabel = 'MOUNTAIN PASS DRIFT'
    else if (this.introTimer < 11.8) this.introSceneLabel = 'CITY TRAFFIC PURSUIT'
    else this.introSceneLabel = 'AIR SUPPORT LOCKDOWN'

    if (this.introTimer < 3.2) this.introNarration = 'Two rivals. One night. No mercy.'
    else if (this.introTimer < 6.8) this.introNarration = 'Steel, smoke and mountain drifts.'
    else if (this.introTimer < 10.5) this.introNarration = 'Through city traffic at full boost.'
    else if (this.introTimer < 14.5) this.introNarration = 'Police lock the grid. Keep pushing.'
    else if (this.introTimer < 17.3) this.introNarration = 'The streets choose who becomes legend.'
    else this.introNarration = undefined

    const voiceLines = [
      { t: 2.2, text: 'Tonight, only speed earns respect.' },
      { t: 5.6, text: 'Drift the mountain. Burn the skyline.' },
      { t: 9.4, text: 'Traffic closes in. Rivals stay on you.' },
      { t: 12.9, text: 'Sirens above. No exits left.' },
      { t: 16.0, text: 'One city. One crown. One winner.' },
    ]
    let activeVoice: string | undefined
    for (let i = voiceLines.length - 1; i >= 0; i -= 1) {
      if (this.introTimer >= voiceLines[i].t) {
        activeVoice = voiceLines[i].text
        if (this.lastVoiceLineIndex !== i) {
          this.lastVoiceLineIndex = i
          this.audio.playTrailerVoiceLine(i)
        }
        break
      }
    }
    this.introVoiceSubtitle = activeVoice
    this.introVoiceSubtitleAlpha += ((this.introVoiceSubtitle ? 1 : 0) - this.introVoiceSubtitleAlpha) * 0.12

    this.introFinalCardAlpha = this.introTimer < 15.8 ? 0 : Math.min(1, (this.introTimer - 15.8) / 1.1) * Math.max(0, (this.INTRO_DURATION - this.introTimer) / 2.2)

    const sirenPulse = Math.sin(this.introTimer * 13)
    this.introPoliceLights[0].intensity = Math.max(0, sirenPulse) * 18
    this.introPoliceLights[1].intensity = Math.max(0, -sirenPulse) * 18
  }

  startRace(): void {
    if (this.gameState !== 'menu' || this.startSequenceActive) return
    this.audio.playEngineRevStart()
    this.audio.setRaceMusicOpenFilter(true)
    this.whipPanTimer = 0.55
    this.startSequenceActive = true
    this.countdownValue = 3
    this.countdownTimer = 1
    this.menuTransitionTimer = 0.5
    this.triggerExhaustFireBurst()
  }

  playUiHover(): void {
    this.audio.playUiHover()
  }

  private updateMenuCamera(dt: number): void {
    if (this.gameState === 'loading' || this.gameState === 'intro') {
      return
    }
    if (this.gameState === 'menu') {
      if (!this.menuAmbienceStarted) {
        this.audio.setMenuAmbience(true)
        this.menuAmbienceStarted = true
      }
      const target = this.car.getPosition()
      this.menuShotTimer += dt * 0.36
      const desiredPos = computeMenuOrbitPosition(target, this.menuShotTimer)
      const desiredTarget = target.add(new Vector3(0, 0.72, 0))
      this.camera.position = Vector3.Lerp(this.camera.position, desiredPos, Math.min(1, dt * 2.8))
      this.camera.setTarget(Vector3.Lerp(this.camera.target, desiredTarget, Math.min(1, dt * 3.6)))
      this.camera.fov += (0.72 - this.camera.fov) * Math.min(1, dt * 2.6)
      // Aggressive cinematic DOF in menu: focused car, soft/blurry city.
      this.speedPipeline.depthOfField.fStop += (0.92 - this.speedPipeline.depthOfField.fStop) * Math.min(1, dt * 3.2)
      this.speedPipeline.depthOfField.focusDistance += (820 - this.speedPipeline.depthOfField.focusDistance) * Math.min(1, dt * 3.2)
      this.speedPipeline.depthOfField.focalLength += (210 - this.speedPipeline.depthOfField.focalLength) * Math.min(1, dt * 2.8)
      return
    }
    this.speedPipeline.depthOfField.fStop += (1.6 - this.speedPipeline.depthOfField.fStop) * Math.min(1, dt * 2.4)
    this.speedPipeline.depthOfField.focusDistance += (2200 - this.speedPipeline.depthOfField.focusDistance) * Math.min(1, dt * 2.4)
    this.speedPipeline.depthOfField.focalLength += (160 - this.speedPipeline.depthOfField.focalLength) * Math.min(1, dt * 2.4)
    if (this.menuTransitionTimer > 0) {
      this.menuTransitionTimer = Math.max(0, this.menuTransitionTimer - dt)
      const target = this.car.getPosition().add(new Vector3(0, 0.85, 0))
      this.camera.setTarget(Vector3.Lerp(this.camera.target, target, Math.min(1, dt * 9)))
      this.camera.radius += (10.5 - this.camera.radius) * Math.min(1, dt * 7.2)
      if (this.whipPanTimer > 0) {
        this.whipPanTimer = Math.max(0, this.whipPanTimer - dt)
        const whipStrength = this.whipPanTimer / 0.55
        this.camera.alpha += dt * 8.2 * whipStrength
        this.camera.beta += dt * 0.55 * whipStrength
        this.camera.fov += (1.05 - this.camera.fov) * Math.min(1, dt * 14)
        this.speedPipeline.chromaticAberration.aberrationAmount = 10 + whipStrength * 22
      }
    }
  }

  private updateStartSequence(dt: number): void {
    if (!this.startSequenceActive) {
      return
    }
    if (this.starterModel) {
      this.starterModel.position.y = Math.max(0.8, this.starterModel.position.y - dt * 0.55)
    }
    this.countdownTimer -= dt
    if (this.countdownTimer > 0) return
    if (this.countdownValue > 0) {
      this.countdownValue -= 1
      this.countdownTimer = this.countdownValue === 0 ? 0.55 : 1
      return
    }
    this.flashAlpha = 1
    this.audio.playTireScreech()
    this.audio.setRaceMusicOpenFilter(true)
    this.audio.setMenuAmbience(false)
    this.gameState = 'racing'
    this.startSequenceActive = false
    this.menuTransitionTimer = 0.6
    this.camera.radius = 12.5
    this.camera.fov = 0.84
    this.camera.detachControl()
    if (this.menuSmoke) {
      this.menuSmoke.emitRate = 0
    }
  }

  private createEnvironment(): void {
    const hemi = new HemisphericLight('ambient', new Vector3(0, 1, 0), this.scene)
    hemi.intensity = 0.36
    this.hemiLight = hemi
    this.scene.fogMode = Scene.FOGMODE_EXP2
    this.scene.fogDensity = 0.014
    this.scene.fogColor = new Color3(0.03, 0.04, 0.09)
    this.scene.environmentTexture = new HDRCubeTexture(
      '/assets/hdr/night_city_polyhaven_1k.hdr',
      this.scene,
      512,
    )

    const streetSpots = [
      { p: new Vector3(20, 12, 20), c: new Color3(0, 0.9, 1) },
      { p: new Vector3(-20, 12, 20), c: new Color3(1, 0, 0.45) },
      { p: new Vector3(-20, 12, -20), c: new Color3(0, 0.9, 1) },
      { p: new Vector3(20, 12, -20), c: new Color3(1, 0, 0.45) },
    ]
    streetSpots.forEach((spot, idx) => {
      const light = new SpotLight(
        `streetSpot${idx}`,
        spot.p,
        new Vector3(0, -1, 0),
        Math.PI / 2.8,
        3,
        this.scene,
      )
      light.diffuse = spot.c
      light.intensity = 1400
    })

    for (let i = -2; i <= 2; i += 1) {
      const p = new PointLight(`roadLightBlue${i}`, new Vector3(i * 12, 3, -16), this.scene)
      p.diffuse = new Color3(0, 0.9, 1)
      p.intensity = 30
      const m = MeshBuilder.CreateSphere(`roadBulbBlue${i}`, { diameter: 0.5 }, this.scene)
      m.position = p.position.clone()
      const emissive = new PBRMaterial(`bulbBlueMat${i}`, this.scene)
      emissive.emissiveColor = new Color3(0, 1, 1)
      m.material = emissive
    }

    const asphalt = new PBRMaterial('wetAsphaltMat', this.scene)
    asphalt.albedoColor = new Color3(0.03, 0.03, 0.04)
    asphalt.metallic = 0.78
    asphalt.roughness = 0.04
    asphalt.bumpTexture = this.createNoiseNormalTexture('asphaltNormalTex')
    asphalt.clearCoat.isEnabled = true
    asphalt.clearCoat.intensity = 1.0
    asphalt.clearCoat.roughness = 0.01
    this.asphaltMaterial = asphalt
    const pavementMat = new StandardMaterial('pavementMat', this.scene)
    pavementMat.diffuseColor = new Color3(0.015, 0.015, 0.02)
    pavementMat.specularColor = new Color3(0.01, 0.01, 0.01)
    this.createRoadNetwork(asphalt, pavementMat)
    this.buildingLayout.push(...this.generateModularBuildings())

    this.scene.createDefaultSkybox(this.scene.environmentTexture, true, 1200, 0.35)
    this.glowLayer = new GlowLayer('neonGlow', this.scene)
    this.glowLayer.intensity = 1.5
    this.createAtmosphereParticles(this.glowLayer)
    this.createLensFlares()

    const groundBody = new CANNON.Body({
      mass: 0,
      shape: new CANNON.Plane(),
      quaternion: new CANNON.Quaternion().setFromEuler(-Math.PI / 2, 0, 0),
    })
    this.world.addBody(groundBody)
  }

  private createCamera(): ArcRotateCamera {
    const camera = new ArcRotateCamera(
      'playerCam',
      -Math.PI / 2,
      1.05,
      22,
      Vector3.Zero(),
      this.scene,
    )
    camera.attachControl(this.engine.getRenderingCanvas(), true)
    camera.lowerRadiusLimit = 9
    camera.upperRadiusLimit = 28
    camera.wheelDeltaPercentage = 0.01
    return camera
  }

  private enableSpeedPipeline(camera: ArcRotateCamera): DefaultRenderingPipeline {
    const pipeline = new DefaultRenderingPipeline('speedPipeline', true, this.scene, [camera])
    pipeline.imageProcessingEnabled = true
    pipeline.samples = 4
    pipeline.bloomEnabled = true
    pipeline.bloomKernel = 64
    pipeline.bloomScale = 0.7
    pipeline.bloomThreshold = 0.65
    pipeline.bloomWeight = 0.55
    pipeline.chromaticAberrationEnabled = true
    pipeline.chromaticAberration.aberrationAmount = 7
    pipeline.sharpenEnabled = true
    pipeline.sharpen.edgeAmount = 0.18
    pipeline.sharpen.colorAmount = 1.05
    pipeline.depthOfFieldEnabled = true
    pipeline.depthOfField.focalLength = 160
    pipeline.depthOfField.fStop = 1.6
    pipeline.depthOfField.focusDistance = 2200
    return pipeline
  }

  private createMiniMapMarkers(playerPos: Vector3): HudMarker[] {
    const mapSpace = (pos: Vector3) => ({
      x: Math.max(6, Math.min(94, ((pos.x + this.mapHalfSize) / (this.mapHalfSize * 2)) * 100)),
      y: Math.max(6, Math.min(94, ((pos.z + this.mapHalfSize) / (this.mapHalfSize * 2)) * 100)),
    })

    const markers: HudMarker[] = [
      { ...mapSpace(playerPos), kind: 'player' },
      { ...mapSpace(this.enemy.getPosition()), kind: 'enemy' },
    ]
    if (this.police.isActive()) {
      markers.push({ ...mapSpace(this.police.getPosition()), kind: 'police' })
    }
    this.traffic.getPositions().slice(0, 5).forEach((trafficPos) => {
      markers.push({ ...mapSpace(trafficPos), kind: 'traffic' })
    })
    const policePos = this.police.isActive() ? this.police.getPosition() : null
    const zoneMarkers = this.survival.getSafeZoneTelemetry(playerPos, policePos, this.allySecurityByZone)
    zoneMarkers.forEach((zone) => {
      markers.push({
        ...mapSpace(new Vector3(zone.x, 0, zone.y)),
        kind: zone.isBlocked ? 'safezone-hot' : 'safezone-safe',
      })
    })
    return markers
  }

  private createCheckpoints() {
    const positions = [new Vector3(42, 2.5, 8), new Vector3(-14, 2.5, 42), new Vector3(-38, 2.5, -16)]
    return positions.map((position, idx) => {
      const ring = MeshBuilder.CreateTorus(
        `checkpoint_${idx}`,
        { diameter: 8.8, thickness: 0.48, tessellation: 36 },
        this.scene,
      )
      ring.position = position
      ring.rotation.x = Math.PI / 2
      const mat = new StandardMaterial(`checkpointMat_${idx}`, this.scene)
      mat.emissiveColor = idx % 2 === 0 ? new Color3(0, 0.9, 1) : new Color3(1, 0, 0.45)
      ring.material = mat
      return ring
    })
  }

  private createMissionRoute(playerPos: Vector3): { x: number; y: number }[] {
    const mission = this.missionManager.getActiveMission()
    if (!mission) return []
    const path = this.navigation.findPath(playerPos, mission.target, this.currentCityEventKind)
    const route: { x: number; y: number }[] = []
    for (const p of path) {
      route.push({
        x: Math.max(6, Math.min(94, ((p.x + this.mapHalfSize) / (this.mapHalfSize * 2)) * 100)),
        y: Math.max(6, Math.min(94, ((p.z + this.mapHalfSize) / (this.mapHalfSize * 2)) * 100)),
      })
    }
    return route
  }

  private toHudPoints(points: Vector3[]): { x: number; y: number }[] {
    return points.map((p) => ({
      x: Math.max(6, Math.min(94, ((p.x + this.mapHalfSize) / (this.mapHalfSize * 2)) * 100)),
      y: Math.max(6, Math.min(94, ((p.z + this.mapHalfSize) / (this.mapHalfSize * 2)) * 100)),
    }))
  }

  private createPoliceBlockades(): Mesh[] {
    const points = [new Vector3(0, 0.6, -12), new Vector3(12, 0.6, 0), new Vector3(-12, 0.6, 0)]
    return points.map((p, idx) => {
      const block = MeshBuilder.CreateBox(`policeBlockade_${idx}`, { width: 6.4, height: 1.2, depth: 1.2 }, this.scene)
      block.position = p
      block.rotation.y = idx === 0 ? 0 : Math.PI / 2
      const mat = new StandardMaterial(`policeBlockadeMat_${idx}`, this.scene)
      mat.diffuseColor = new Color3(0.26, 0.26, 0.3)
      mat.emissiveColor = new Color3(0.45, 0.1, 0.14)
      block.material = mat
      block.setEnabled(false)
      return block
    })
  }

  private createPoliceBlockadeBodies(): CANNON.Body[] {
    const points = [new Vector3(0, 0.6, -12), new Vector3(12, 0.6, 0), new Vector3(-12, 0.6, 0)]
    return points.map((p, idx) => {
      const isVertical = idx !== 0
      const halfX = isVertical ? 0.6 : 3.2
      const halfZ = isVertical ? 3.2 : 0.6
      const body = new CANNON.Body({
        mass: 0,
        shape: new CANNON.Box(new CANNON.Vec3(halfX, 0.6, halfZ)),
        position: new CANNON.Vec3(p.x, p.y, p.z),
      })
      this.world.addBody(body)
      return body
    })
  }

  private updateCheckpointRace(dt: number, playerPos: Vector3, enemyPos: Vector3): void {
    if (this.victory || this.defeat) {
      return
    }
    this.raceTimeSec += dt
    this.raceMessageTimer = Math.max(0, this.raceMessageTimer - dt)
    const minimumFinishTimeSec = 18

    const playerTarget = this.checkpoints[this.checkpointIndex]
    if (Vector3.Distance(playerPos, playerTarget.position) < 6) {
      this.checkpointIndex += 1
      this.raceMessage = 'CHECKPOINT!'
      this.raceMessageTimer = 1.2
      if (this.checkpointIndex >= this.checkpoints.length) {
        if (this.enemyCheckpointIndex < this.checkpoints.length && this.raceTimeSec >= minimumFinishTimeSec) {
          this.victory = true
          const repBoost = 5 + Math.min(10, this.heatLevel * 1.6)
          this.reputation.addStreetCred(repBoost)
          this.raceMessage = 'VICTORY'
          this.raceMessageTimer = 99
        } else {
          this.defeat = true
          this.raceMessage = 'RACE LOST'
          this.raceMessageTimer = 99
        }
      }
    }

    if (this.enemyCheckpointIndex < this.checkpoints.length) {
      const enemyTarget = this.checkpoints[this.enemyCheckpointIndex]
      if (Vector3.Distance(enemyPos, enemyTarget.position) < 6.5) {
        this.enemyCheckpointIndex += 1
        if (
          this.enemyCheckpointIndex >= this.checkpoints.length &&
          this.checkpointIndex < this.checkpoints.length &&
          this.raceTimeSec >= minimumFinishTimeSec
        ) {
          this.defeat = true
          this.raceMessage = 'RACE LOST'
          this.raceMessageTimer = 99
        }
      }
    }
  }

  private createAtmosphereParticles(glow: GlowLayer): void {
    const drizzle = new ParticleSystem('drizzle', 2200, this.scene)
    drizzle.particleTexture = this.createParticleTexture('drizzleTex', new Color3(0.72, 0.88, 1))
    drizzle.minEmitBox = new Vector3(-70, 8, -70)
    drizzle.maxEmitBox = new Vector3(70, 22, 70)
    drizzle.color1 = new Color4(0.65, 0.85, 1, 0.16)
    drizzle.color2 = new Color4(0.5, 0.75, 1, 0.08)
    drizzle.minLifeTime = 2
    drizzle.maxLifeTime = 4
    drizzle.minSize = 0.02
    drizzle.maxSize = 0.09
    drizzle.emitRate = 650
    drizzle.direction1 = new Vector3(0.2, -0.55, 0.12)
    drizzle.direction2 = new Vector3(0.28, -0.7, 0.18)
    drizzle.gravity = new Vector3(0, -0.18, 0)
    drizzle.start()

    ;[
      new Vector3(8, 0.1, -4),
      new Vector3(-18, 0.1, 12),
      new Vector3(26, 0.1, 26),
    ].forEach((pos, idx) => {
      const smoke = MeshBuilder.CreateGround(`neonSmoke_${idx}`, { width: 10, height: 10 }, this.scene)
      smoke.position = pos
      smoke.rotation.x = Math.PI / 2
      const smokeMat = new StandardMaterial(`neonSmokeMat_${idx}`, this.scene)
      smokeMat.diffuseTexture = this.createSmokeTexture(`neonSmokeTex_${idx}`)
      smokeMat.opacityTexture = smokeMat.diffuseTexture
      smokeMat.alpha = 0.24
      smokeMat.emissiveColor = new Color3(0, 0.35, 0.5)
      smokeMat.disableLighting = true
      smoke.material = smokeMat
      glow.addIncludedOnlyMesh(smoke)
    })
  }

  private createSpeedOverlays(): {
    rainLayer: Layer
    speedLinesLayer: Layer
    lightTrailsLayer: Layer
    radialBlurLayer: Layer
  } {
    const rainLayer = new Layer(
      'rainDropsOverlay',
      '',
      this.scene,
      true,
    )
    rainLayer.alphaBlendingMode = Constants.ALPHA_COMBINE
    rainLayer.color = new Color4(0.6, 0.8, 1, 0)

    const speedLinesLayer = new Layer(
      'speedLinesOverlay',
      '',
      this.scene,
      true,
    )
    speedLinesLayer.alphaBlendingMode = Constants.ALPHA_ADD
    speedLinesLayer.color = new Color4(0.45, 0.88, 1, 0)

    const lightTrailsLayer = new Layer(
      'lightTrailsOverlay',
      '',
      this.scene,
      true,
    )
    lightTrailsLayer.alphaBlendingMode = Constants.ALPHA_ADD
    lightTrailsLayer.color = new Color4(1, 0.12, 0.2, 0.06)

    const radialBlurLayer = new Layer(
      'radialBlurOverlay',
      '',
      this.scene,
      true,
    )
    radialBlurLayer.alphaBlendingMode = Constants.ALPHA_ADD
    radialBlurLayer.color = new Color4(0.85, 0.95, 1, 0)

    return { rainLayer, speedLinesLayer, lightTrailsLayer, radialBlurLayer }
  }

  private updateSpeedFX(speedKmh: number, nitroActive: boolean): void {
    const speedNorm = Math.min(1, Math.max(0, (speedKmh - 70) / 180))
    const rainBase = this.environment.getRainIntensity()
    this.rainLayer.color.a += ((speedNorm > 0 ? 0.08 + rainBase * 0.16 : rainBase * 0.05) - this.rainLayer.color.a) * 0.08
    this.speedLinesLayer.color.a += ((nitroActive ? 0.2 : 0) - this.speedLinesLayer.color.a) * 0.14
    const nitroBoost = nitroActive ? 0.28 : 0
    this.lightTrailsLayer.color.a += ((speedNorm > 0.3 ? 0.1 : 0.03) - this.lightTrailsLayer.color.a) * 0.07
    this.radialBlurLayer.color.a += (nitroBoost - this.radialBlurLayer.color.a) * 0.16
    this.speedPipeline.chromaticAberration.aberrationAmount = 5 + speedNorm * 11 + (nitroActive ? 12 : 0)
    this.speedPipeline.bloomWeight = nitroActive ? 0.9 : 0.55
    if (nitroActive) {
      this.triggerScreenShake(0.22)
    }
  }

  private updateTrailerEffects(dt: number): void {
    this.neonBeatTime += dt
    this.crowdAnimTime += dt
    const beat = 0.8 + Math.abs(Math.sin(this.neonBeatTime * 2.4)) * 0.45
    this.neonBillboardMats.forEach((mat, idx) => {
      const localOffset = idx * 0.22
      const pulse = 0.8 + Math.abs(Math.sin(this.neonBeatTime * 2.4 + localOffset)) * 0.75
      mat.emissiveColor = new Color3(2.1 * pulse, 1.4 * pulse, 2.4 * pulse)
    })
    this.crowdMeshes.forEach((mesh, idx) => {
      const jump = 1 + Math.abs(Math.sin(this.crowdAnimTime * 3.2 + idx * 0.8)) * 0.12
      mesh.scaling.y = jump
      mesh.position.y = 0.9 + (jump - 1) * 0.35
    })
    if (this.glowLayer) {
      this.glowLayer.intensity = 1.35 + beat * 0.25
    }
    if (this.menuSmoke && this.gameState === 'menu') {
      const [rearLeft, rearRight] = this.car.getRearWheelPositions()
      const midpoint = rearLeft.add(rearRight).scale(0.5)
      this.menuSmoke.emitter = midpoint
      const halfWidth = Math.max(0.15, Vector3.Distance(rearLeft, rearRight) * 0.5)
      this.menuSmoke.minEmitBox = new Vector3(-halfWidth, -0.05, -0.35)
      this.menuSmoke.maxEmitBox = new Vector3(halfWidth, 0.2, 0.1)
      if (this.menuWheelSmokeL) {
        this.menuWheelSmokeL.emitter = rearLeft
      }
      if (this.menuWheelSmokeR) {
        this.menuWheelSmokeR.emitter = rearRight
      }
      if (this.menuExhaustSmoke) {
        this.menuExhaustSmoke.emitter = this.car.getMesh()
      }
    }
  }

  private createRoadNetwork(asphaltMat: PBRMaterial, pavementMat: StandardMaterial): void {
    const cityBase = MeshBuilder.CreateGround(
      'cityBase',
      { width: this.mapHalfSize * 2.3, height: this.mapHalfSize * 2.3, subdivisions: 1 },
      this.scene,
    )
    cityBase.material = pavementMat
    cityBase.checkCollisions = true
    cityBase.freezeWorldMatrix()

    const roadSpecs = [
      { w: 150, h: 14, x: 0, z: -12 },
      { w: 150, h: 14, x: 0, z: 12 },
      { w: 14, h: 150, x: -12, z: 0 },
      { w: 14, h: 150, x: 12, z: 0 },
      { w: 120, h: 12, x: 0, z: 0 },
      { w: 12, h: 120, x: 0, z: 0 },
      { w: 140, h: 10, x: 0, z: -56 },
      { w: 140, h: 10, x: 0, z: 56 },
      { w: 10, h: 140, x: -56, z: 0 },
      { w: 10, h: 140, x: 56, z: 0 },
    ]
    roadSpecs.forEach((spec, idx) => {
      const road = MeshBuilder.CreateGround(
        `roadMesh_${idx}`,
        { width: spec.w, height: spec.h, subdivisions: 1 },
        this.scene,
      )
      road.position.set(spec.x, 0.02, spec.z)
      road.material = asphaltMat
      road.checkCollisions = true
      road.receiveShadows = true
      road.freezeWorldMatrix()
    })
  }

  private generateModularBuildings(): BuildingLayoutEntry[] {
    const layout: BuildingLayoutEntry[] = []
    const windowTexture = this.createBuildingWindowsTexture('buildingWindowTex')
    windowTexture.uScale = 2
    windowTexture.vScale = 4

    const blocks = [
      { x: -76, z: -76 }, { x: -76, z: -36 }, { x: -76, z: 36 }, { x: -76, z: 76 },
      { x: 76, z: -76 }, { x: 76, z: -36 }, { x: 76, z: 36 }, { x: 76, z: 76 },
      { x: -36, z: -76 }, { x: 36, z: -76 }, { x: -36, z: 76 }, { x: 36, z: 76 },
    ]

    blocks.forEach((block, idx) => {
      const sx = 10 + (idx % 3) * 4
      const sz = 10 + (idx % 4) * 3
      const sy = 18 + (idx % 5) * 8
      const mesh = MeshBuilder.CreateBox(
        `modBuilding_${idx}`,
        { width: sx, depth: sz, height: sy },
        this.scene,
      )
      mesh.position.set(block.x, sy * 0.5, block.z)
      const mat = new StandardMaterial(`modBuildingMat_${idx}`, this.scene)
      mat.diffuseTexture = windowTexture
      mat.emissiveTexture = windowTexture
      mat.emissiveColor = new Color3(0.7, 0.72, 0.84)
      mat.specularColor = new Color3(0.05, 0.05, 0.07)
      mesh.material = mat
      mesh.checkCollisions = true
      mesh.freezeWorldMatrix()

      const buildingBody = new CANNON.Body({
        mass: 0,
        shape: new CANNON.Box(new CANNON.Vec3(sx / 2, sy / 2, sz / 2)),
        position: new CANNON.Vec3(block.x, sy * 0.5, block.z),
      })
      this.world.addBody(buildingBody)

      layout.push({ x: block.x, y: sy * 0.5, z: block.z, sx, sy, sz })
    })
    return layout
  }

  private createLensFlares(): void {
    this.lensFlareEmitter = new PointLight('flareEmitter', new Vector3(0, 10, 0), this.scene)
    this.lensFlareEmitter.intensity = 0
    const system = new LensFlareSystem('cityLensFlares', this.lensFlareEmitter, this.scene)
    new LensFlare(0.3, 0, new Color3(0.8, 0.95, 1), '', system)
    new LensFlare(0.12, 0.25, new Color3(1, 0.2, 0.5), '', system)
    new LensFlare(0.08, 0.55, new Color3(0.2, 0.9, 1), '', system)
  }

  private createUndergroundMeetSet(): void {
    const carPos = this.car.getPosition()
    this.menuSmoke = new ParticleSystem('menuBurnoutSmoke', 1700, this.scene)
    this.menuSmoke.particleTexture = this.createSmokeTexture('menuSmokeTex')
    this.menuSmoke.emitter = this.car.getMesh()
    this.menuSmoke.minEmitBox = new Vector3(-0.95, -0.5, -1.75)
    this.menuSmoke.maxEmitBox = new Vector3(0.95, -0.5, -1.2)
    this.menuSmoke.color1 = new Color4(0.6, 0.6, 0.62, 0.6)
    this.menuSmoke.color2 = new Color4(0.4, 0.4, 0.45, 0.3)
    this.menuSmoke.minLifeTime = 0.6
    this.menuSmoke.maxLifeTime = 1.5
    this.menuSmoke.minSize = 0.4
    this.menuSmoke.maxSize = 1.1
    this.menuSmoke.emitRate = 720
    this.menuSmoke.direction1 = new Vector3(-0.3, 0.5, -0.7)
    this.menuSmoke.direction2 = new Vector3(0.3, 0.8, -1)
    this.menuSmoke.gravity = new Vector3(0, 0.1, 0)
    this.menuSmoke.start()
    this.menuSmoke.preWarmCycles = 8
    this.menuSmoke.preWarmStepOffset = 4

    // Dedicated heavy burnout plume from rear wheels.
    const wheelSmokeTex = this.createSmokeTexture('menuWheelSmokeTex')
    this.menuWheelSmokeL = new ParticleSystem('menuWheelSmokeL', 1200, this.scene)
    this.menuWheelSmokeR = new ParticleSystem('menuWheelSmokeR', 1200, this.scene)
    ;[this.menuWheelSmokeL, this.menuWheelSmokeR].forEach((wheelSmoke, idx) => {
      wheelSmoke.particleTexture = wheelSmokeTex
      wheelSmoke.emitter = this.car.getMesh()
      wheelSmoke.minEmitBox = new Vector3(-0.2, -0.45, -1.7)
      wheelSmoke.maxEmitBox = new Vector3(0.2, -0.38, -1.35)
      wheelSmoke.color1 = new Color4(0.66, 0.66, 0.68, 0.7)
      wheelSmoke.color2 = new Color4(0.35, 0.35, 0.38, 0.34)
      wheelSmoke.minLifeTime = 0.65
      wheelSmoke.maxLifeTime = 1.75
      wheelSmoke.minSize = 0.48
      wheelSmoke.maxSize = 1.28
      wheelSmoke.emitRate = 840
      const dirX = idx === 0 ? -0.18 : 0.18
      wheelSmoke.direction1 = new Vector3(dirX, 0.45, -0.8)
      wheelSmoke.direction2 = new Vector3(dirX * 0.6, 0.9, -1.1)
      wheelSmoke.gravity = new Vector3(0, 0.08, 0)
      wheelSmoke.start()
      wheelSmoke.preWarmCycles = 6
      wheelSmoke.preWarmStepOffset = 4
    })

    // Exhaust smoke cones to make the start line feel alive and dirty.
    this.menuExhaustSmoke = new ParticleSystem('menuExhaustSmoke', 900, this.scene)
    this.menuExhaustSmoke.particleTexture = this.createSmokeTexture('menuExhaustSmokeTex')
    this.menuExhaustSmoke.emitter = this.car.getMesh()
    this.menuExhaustSmoke.minEmitBox = new Vector3(-0.38, 0.44, -2.24)
    this.menuExhaustSmoke.maxEmitBox = new Vector3(0.38, 0.58, -1.92)
    this.menuExhaustSmoke.color1 = new Color4(0.5, 0.5, 0.52, 0.55)
    this.menuExhaustSmoke.color2 = new Color4(0.22, 0.22, 0.25, 0.25)
    this.menuExhaustSmoke.minLifeTime = 0.32
    this.menuExhaustSmoke.maxLifeTime = 0.85
    this.menuExhaustSmoke.minSize = 0.22
    this.menuExhaustSmoke.maxSize = 0.68
    this.menuExhaustSmoke.emitRate = 640
    this.menuExhaustSmoke.direction1 = new Vector3(0, 0.2, -1.4)
    this.menuExhaustSmoke.direction2 = new Vector3(0, 0.4, -2)
    this.menuExhaustSmoke.gravity = new Vector3(0, 0.16, 0)
    this.menuExhaustSmoke.start()
    this.menuExhaustSmoke.preWarmCycles = 6
    this.menuExhaustSmoke.preWarmStepOffset = 4

    const crowdRows = [
      { z: 11.7, y: 0.9, xStart: -12, xEnd: 12, step: 2.4 },
      { z: 14.2, y: 0.9, xStart: -10.5, xEnd: 10.5, step: 2.1 },
    ]
    let crowdIndex = 0
    crowdRows.forEach((row) => {
      for (let x = row.xStart; x <= row.xEnd; x += row.step) {
        const idx = crowdIndex
        crowdIndex += 1
        const jitter = (Math.random() - 0.5) * 0.32
        const person = MeshBuilder.CreateCapsule(
          `crowdSilhouette_${idx}`,
          { radius: 0.34, height: 1.75, tessellation: 8 },
          this.scene,
        )
        person.position = new Vector3(x + jitter, row.y, row.z + (Math.random() - 0.5) * 0.35)
        const mat = new StandardMaterial(`crowdMat_${idx}`, this.scene)
        mat.diffuseColor = new Color3(0.05, 0.05, 0.06)
        mat.emissiveColor = idx % 2 === 0 ? new Color3(0.08, 0.28, 0.35) : new Color3(0.28, 0.08, 0.16)
        person.material = mat
        this.crowdMeshes.push(person)
        this.glowLayer?.addIncludedOnlyMesh(person)
      }
    })
    const sideCrowdAngles = [3.6, 4.2, 5.1]
    sideCrowdAngles.forEach((a, idx) => {
      const person = MeshBuilder.CreateCapsule(
        `crowdSideSilhouette_${idx}`,
        { radius: 0.35, height: 1.8, tessellation: 8 },
        this.scene,
      )
      person.position = new Vector3(carPos.x + Math.cos(a) * 7, 0.9, carPos.z + Math.sin(a) * 7)
      const mat = new StandardMaterial(`crowdMat_${idx}`, this.scene)
      mat.diffuseColor = new Color3(0.05, 0.05, 0.06)
      mat.emissiveColor = idx % 2 === 0 ? new Color3(0.08, 0.28, 0.35) : new Color3(0.28, 0.08, 0.16)
      person.material = mat
      this.crowdMeshes.push(person)
      this.glowLayer?.addIncludedOnlyMesh(person)
    })

    this.starterModel = MeshBuilder.CreatePlane(
      'starterSignal',
      { width: 1.4, height: 2.8 },
      this.scene,
    )
    this.starterModel.position = carPos.add(new Vector3(0, 1.65, 6))
    const starterMat = new StandardMaterial('starterSignalMat', this.scene)
    starterMat.diffuseTexture = this.createStarterSignTexture('starterSignTex')
    starterMat.opacityTexture = starterMat.diffuseTexture
    starterMat.emissiveColor = new Color3(0.3, 0.2, 0.26)
    starterMat.backFaceCulling = false
    this.starterModel.material = starterMat
    this.starterModel.billboardMode = Mesh.BILLBOARDMODE_Y
    this.glowLayer?.addIncludedOnlyMesh(this.starterModel)

    for (let i = -6; i <= 6; i += 2) {
      const jersey = MeshBuilder.CreateBox(`safetyJersey_${i}`, { width: 1.6, height: 1.1, depth: 0.9 }, this.scene)
      jersey.position = new Vector3(i * 2.2, 0.55, 9.2)
      const jerseyMat = new StandardMaterial(`safetyJerseyMat_${i}`, this.scene)
      jerseyMat.diffuseColor = new Color3(0.6, 0.6, 0.2)
      jersey.material = jerseyMat
      const blink = MeshBuilder.CreateSphere(`jerseyBlink_${i}`, { diameter: 0.16 }, this.scene)
      blink.parent = jersey
      blink.position = new Vector3(0, 0.46, 0.35)
      const blinkMat = new StandardMaterial(`jerseyBlinkMat_${i}`, this.scene)
      blinkMat.emissiveColor = new Color3(1, 0.72, 0.2)
      blink.material = blinkMat
      this.glowLayer?.addIncludedOnlyMesh(blink)
    }

    const adSpots = [
      new Vector3(-28, 14, -18),
      new Vector3(34, 16, 22),
      new Vector3(-40, 13, 28),
    ]
    adSpots.forEach((spot, idx) => {
      const billboard = MeshBuilder.CreatePlane(`adBoard_${idx}`, { width: 16, height: 7 }, this.scene)
      billboard.position = spot
      billboard.rotation.y = idx % 2 === 0 ? Math.PI / 3 : -Math.PI / 3
      const mat = new StandardMaterial(`adBoardMat_${idx}`, this.scene)
      mat.diffuseColor = new Color3(0.12, 0.08, 0.14)
      mat.emissiveColor = new Color3(2.5, 1.8, 2.8)
      billboard.material = mat
      this.neonBillboardMats.push(mat)
      this.glowLayer?.addIncludedOnlyMesh(billboard)
    })

    const propPositions = [
      new Vector3(-18, 0.55, -8),
      new Vector3(14, 0.55, 4),
      new Vector3(26, 0.55, -12),
      new Vector3(-30, 0.55, 16),
    ]
    propPositions.forEach((pos, idx) => {
      const barrel = MeshBuilder.CreateCylinder(`fireBarrel_${idx}`, { diameter: 0.9, height: 1.1 }, this.scene)
      barrel.position = pos
      const barrelMat = new StandardMaterial(`fireBarrelMat_${idx}`, this.scene)
      barrelMat.diffuseColor = new Color3(0.1, 0.1, 0.12)
      barrel.material = barrelMat
      const fire = MeshBuilder.CreateSphere(`fireBarrelGlow_${idx}`, { diameter: 0.28 }, this.scene)
      fire.position = pos.add(new Vector3(0, 0.7, 0))
      const fireMat = new StandardMaterial(`fireGlowMat_${idx}`, this.scene)
      fireMat.emissiveColor = new Color3(1, 0.48, 0.08)
      fire.material = fireMat
      this.glowLayer?.addIncludedOnlyMesh(fire)

      const flame = new ParticleSystem(`barrelFlame_${idx}`, 280, this.scene)
      flame.particleTexture = this.createParticleTexture(`barrelFlameTex_${idx}`, new Color3(1, 0.4, 0.1))
      flame.emitter = fire
      flame.minEmitBox = new Vector3(-0.08, -0.06, -0.08)
      flame.maxEmitBox = new Vector3(0.08, 0.06, 0.08)
      flame.color1 = new Color4(1, 0.65, 0.2, 0.95)
      flame.color2 = new Color4(1, 0.2, 0.04, 0.72)
      flame.minLifeTime = 0.15
      flame.maxLifeTime = 0.38
      flame.minSize = 0.14
      flame.maxSize = 0.3
      flame.emitRate = 220
      flame.direction1 = new Vector3(-0.1, 1.2, -0.1)
      flame.direction2 = new Vector3(0.1, 1.7, 0.1)
      flame.gravity = new Vector3(0, 0.6, 0)
      flame.start()
      this.barrelFireParticles.push(flame)
    })

    const conePositions = [
      new Vector3(-8, 0.36, 11),
      new Vector3(-6, 0.36, 12.5),
      new Vector3(9, 0.36, -14),
      new Vector3(11, 0.36, -13.2),
    ]
    conePositions.forEach((pos, idx) => {
      const cone = MeshBuilder.CreateCylinder(
        `trafficCone_${idx}`,
        { diameterTop: 0.05, diameterBottom: 0.45, height: 0.7, tessellation: 10 },
        this.scene,
      )
      cone.position = pos
      cone.rotation.z = idx % 2 === 0 ? 0.12 : -0.2
      const coneMat = new StandardMaterial(`trafficConeMat_${idx}`, this.scene)
      coneMat.diffuseColor = new Color3(1, 0.45, 0.1)
      cone.material = coneMat
    })

    this.exhaustFireBurst = new ParticleSystem('menuExhaustFireBurst', 240, this.scene)
    this.exhaustFireBurst.particleTexture = this.createParticleTexture('exhaustBurstTex', new Color3(1, 0.45, 0.12))
    this.exhaustFireBurst.emitter = this.car.getMesh()
    this.exhaustFireBurst.minEmitBox = new Vector3(-0.35, 0.45, -2.2)
    this.exhaustFireBurst.maxEmitBox = new Vector3(0.35, 0.6, -1.95)
    this.exhaustFireBurst.color1 = new Color4(1, 0.55, 0.18, 1)
    this.exhaustFireBurst.color2 = new Color4(1, 0.2, 0.05, 0.75)
    this.exhaustFireBurst.minLifeTime = 0.08
    this.exhaustFireBurst.maxLifeTime = 0.18
    this.exhaustFireBurst.minSize = 0.1
    this.exhaustFireBurst.maxSize = 0.32
    this.exhaustFireBurst.emitRate = 0
    this.exhaustFireBurst.direction1 = new Vector3(0, 0.08, -1.6)
    this.exhaustFireBurst.direction2 = new Vector3(0, -0.08, -2.3)
    this.exhaustFireBurst.gravity = new Vector3(0, 0.25, 0)
    this.exhaustFireBurst.start()
  }

  private triggerExhaustFireBurst(): void {
    if (!this.exhaustFireBurst) return
    this.exhaustFireBurst.manualEmitCount = 160
  }

  private triggerScreenShake(impactForce: number): void {
    this.shakeIntensity = Math.min(0.9, this.shakeIntensity + impactForce * 0.17)
    this.shakeTimer = Math.max(this.shakeTimer, 0.26 + impactForce * 0.12)
  }

  private applyScreenShake(dt: number, fatigueJitterMultiplier = 1): void {
    if (this.shakeTimer <= 0 || this.shakeIntensity <= 0.001) {
      return
    }

    this.shakeTimer = Math.max(0, this.shakeTimer - dt)
    this.shakeIntensity *= Math.max(0, 1 - dt * 7)
    const jitter = new Vector3(
      (Math.random() - 0.5) * this.shakeIntensity * 0.9 * fatigueJitterMultiplier,
      Math.random() * this.shakeIntensity * 0.28 * fatigueJitterMultiplier,
      (Math.random() - 0.5) * this.shakeIntensity * 0.9 * fatigueJitterMultiplier,
    )
    this.camera.target.addInPlace(jitter)
  }

  private updateMissionEvents(): void {
    const events = this.missionManager.consumeEvents()
    if (events.length === 0) return
    for (const event of events) {
      if (event.type === 'started') {
        this.missionCinematicTimer = event.cinematicSeconds
        this.missionCinematicText = event.cinematicText
        this.raceMessage = `MISSION: ${event.mission.title.toUpperCase()}`
        this.raceMessageTimer = 2.6
      } else if (event.type === 'completed' && event.triggerNewsFlash) {
        this.cinematicMedia.triggerNewsFlash(`BREAKING: ${event.mission.title} escape captured`)
        const reward = Math.round(
          (120 + event.mission.policeRisk * 55) * this.cityEvents.getActiveEvent().clandestineRewardMultiplier,
        )
        this.economy.addCredits(reward)
        this.phoneSystem.addCreditsEarned(reward)
        this.phoneSystem.markMissionSuccess()
        this.phoneSystem.logMissionResult(event.mission.title, 'success', reward)
        if (this.cityEvents.getActiveEvent().kind === 'race-night') {
          this.reputation.addStreetCred(event.mission.rewardStreetCred)
        }
      } else if (event.type === 'completed') {
        const reward = Math.round(90 + event.mission.policeRisk * 30)
        this.economy.addCredits(reward)
        this.phoneSystem.addCreditsEarned(reward)
        this.phoneSystem.markMissionSuccess()
        this.phoneSystem.logMissionResult(event.mission.title, 'success', reward)
      } else if (event.type === 'failed') {
        this.missionCinematicText = `Failure: ${event.reason}`
        this.missionCinematicTimer = 2.2
        this.phoneSystem.logMissionResult(event.mission.title, 'fail', 0)
      }
    }
  }

  private applyCityEventToWorld(kind: CityEventKind): void {
    if (this.currentCityEventKind === kind) return
    this.currentCityEventKind = kind
    this.traffic.setEventProfile(kind)
    const policeBlock = kind === 'police-crackdown'
    this.policeBlockades.forEach((b) => b.setEnabled(policeBlock))
    this.policeBlockadeBodies.forEach((b) => {
      b.collisionResponse = policeBlock
    })
    this.phoneSystem.pushSocialPost(
      policeBlock
        ? 'La policia tiene bloqueado el puente norte, eviten la zona.'
        : 'Reportes: trafico variable en avenidas centrales por actividad clandestina.',
    )
  }

  private getDriverRank(streetCred: number): string {
    if (streetCred >= 220) return 'Fantasma de la Ciudad'
    if (streetCred >= 150) return 'Sombra del Asfalto'
    if (streetCred >= 90) return 'Corredor Clandestino'
    if (streetCred >= 45) return 'Operador Nocturno'
    return 'Novato'
  }

  private handleBarricadeCollisions(playerPos: Vector3, nitroActive: boolean, nitroAmount: number): void {
    if (this.currentCityEventKind !== 'police-crackdown') return
    const armor = this.vehicleHealth.getArmorLevel()
    this.policeBlockades.forEach((mesh, idx) => {
      if (!mesh.isEnabled()) return
      const d = Vector3.Distance(playerPos, mesh.position)
      if (d > 3.4) return
      const canBreach = nitroActive && nitroAmount > 0.72 && armor >= 1
      if (canBreach) {
        mesh.setEnabled(false)
        this.policeBlockadeBodies[idx].collisionResponse = false
        this.vehicleHealth.applyTargetedDamage('power', 0.16)
        this.vehicleHealth.applyTargetedDamage('steering', 0.2)
        this.phoneSystem.push({
          title: 'Barricade Breached',
          body: 'Armor held, but modules took heavy stress.',
          channel: 'encrypted',
        })
      } else {
        this.vehicleHealth.applyTargetedDamage('power', 0.3)
        this.vehicleHealth.applyTargetedDamage('steering', 0.36)
      }
    })
  }

  private handleResize = (): void => {
    this.engine.resize()
  }

  private createParticleTexture(name: string, tint: Color3): Texture {
    const size = 128
    const dt = new DynamicTexture(name, { width: size, height: size }, this.scene, false)
    const ctx = dt.getContext()
    const gradient = ctx.createRadialGradient(size / 2, size / 2, 8, size / 2, size / 2, size / 2)
    gradient.addColorStop(0, `rgba(${Math.round(tint.r * 255)}, ${Math.round(tint.g * 255)}, ${Math.round(tint.b * 255)}, 1)`)
    gradient.addColorStop(0.6, `rgba(${Math.round(tint.r * 255)}, ${Math.round(tint.g * 255)}, ${Math.round(tint.b * 255)}, 0.45)`)
    gradient.addColorStop(1, 'rgba(0,0,0,0)')
    ctx.fillStyle = gradient
    ctx.fillRect(0, 0, size, size)
    dt.update()
    return dt
  }

  private createSmokeTexture(name: string): Texture {
    const size = 128
    const dt = new DynamicTexture(name, { width: size, height: size }, this.scene, false)
    const ctx = dt.getContext()
    ctx.clearRect(0, 0, size, size)
    for (let i = 0; i < 9; i += 1) {
      const x = 20 + Math.random() * 88
      const y = 20 + Math.random() * 88
      const r = 10 + Math.random() * 28
      const g = ctx.createRadialGradient(x, y, r * 0.1, x, y, r)
      g.addColorStop(0, 'rgba(220,220,230,0.45)')
      g.addColorStop(1, 'rgba(220,220,230,0)')
      ctx.fillStyle = g
      ctx.fillRect(0, 0, size, size)
    }
    dt.update()
    return dt
  }

  private createBuildingWindowsTexture(name: string): Texture {
    const w = 512
    const h = 512
    const dt = new DynamicTexture(name, { width: w, height: h }, this.scene, false)
    const ctx = dt.getContext()
    ctx.fillStyle = '#10131a'
    ctx.fillRect(0, 0, w, h)
    for (let y = 10; y < h; y += 18) {
      for (let x = 8; x < w; x += 16) {
        const lit = Math.random() > 0.28
        ctx.fillStyle = lit ? 'rgba(255,230,150,0.9)' : 'rgba(35,45,60,0.8)'
        ctx.fillRect(x, y, 9, 12)
      }
    }
    dt.update()
    return dt
  }

  private createStarterSignTexture(name: string): Texture {
    const w = 256
    const h = 512
    const dt = new DynamicTexture(name, { width: w, height: h }, this.scene, false)
    const ctx = dt.getContext()
    ctx.clearRect(0, 0, w, h)
    ctx.fillStyle = 'rgba(255,255,255,0)'
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = 'rgba(255,100,160,0.85)'
    ctx.fillRect(70, 70, 116, 320)
    ctx.fillStyle = 'rgba(0,229,255,0.95)'
    ctx.fillRect(78, 78, 100, 304)
    dt.update()
    return dt
  }

  private createNoiseNormalTexture(name: string): Texture {
    const size = 256
    const dt = new DynamicTexture(name, { width: size, height: size }, this.scene, false)
    const ctx = dt.getContext()
    for (let y = 0; y < size; y += 4) {
      for (let x = 0; x < size; x += 4) {
        const nx = 128 + Math.floor((Math.random() - 0.5) * 36)
        const ny = 128 + Math.floor((Math.random() - 0.5) * 36)
        ctx.fillStyle = `rgba(${nx},${ny},255,1)`
        ctx.fillRect(x, y, 4, 4)
      }
    }
    dt.update()
    return dt
  }
}

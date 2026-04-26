import './hud.css'
import { LoadingScreen } from './LoadingScreen'

export type HudMarker = {
  x: number
  y: number
  kind: 'enemy' | 'police' | 'player' | 'traffic' | 'safezone-safe' | 'safezone-hot'
}
export type HudRoutePoint = { x: number; y: number }
export type HudMissionOffer = {
  id: string
  title: string
  description: string
  kind: 'clandestine' | 'legal'
  rewardStreetCred: number
  rewardCitizenRating: number
  policeRisk: number
}

export type HudTelemetry = {
  gameState?: 'loading' | 'intro' | 'menu' | 'racing'
  loadingProgress?: number
  flashAlpha?: number
  speedKmh: number
  nitro: number
  heatLevel: number
  wantedBlink: boolean
  minimap: HudMarker[]
  missionRoute?: HudRoutePoint[]
  navigationNodes?: HudRoutePoint[]
  phoneNotificationTitle?: string
  phoneNotificationBody?: string
  phoneNotificationChannel?: 'encrypted' | 'civil'
  missionAppOpen?: boolean
  missionMenuIndex?: number
  missionOffers?: HudMissionOffer[]
  activeMissionTitle?: string
  fatigue?: number
  protectorContracts?: number
  vehicleHealth?: number
  bondCentralStatus?: string
  phoneTab?: 'missions' | 'market'
  marketMenuIndex?: number
  bondCredits?: number
  quickRepairKits?: number
  bribes?: number
  vehiclePowerHealth?: number
  vehicleSteeringHealth?: number
  vehicleGripHealth?: number
  engineTemp?: number
  brakeTemp?: number
  cityEventTitle?: string
  profileId?: string
  profileTotalCredits?: number
  profileKm?: number
  profileMissions?: number
  streetCred?: number
  citizenRating?: number
  marketPriceQuickRepair?: number
  marketPriceBribe?: number
  marketPriceArmor?: number
  marketPriceAllyStandard?: number
  marketPriceAllyElite?: number
  marketPriceFuelCannister?: number
  fuelCannisters?: number
  fuel?: number
  driverRank?: string
  missionHistory?: { title: string; result: 'success' | 'fail'; credits: number }[]
  bandChat?: string[]
  socialFeed?: string[]
  missionCinematicText?: string
  raceMessage?: string
  raceTimeSec?: number
  checkpointsCleared?: number
  victory?: boolean
  defeat?: boolean
  introTimer?: number
  introStageLabel?: string
  introSceneLabel?: string
  introNarration?: string
  introFinalCardAlpha?: number
  introVoiceSubtitle?: string
  introVoiceSubtitleAlpha?: number
}

type Props = {
  telemetry: HudTelemetry
  onStartEngine?: () => void
  onMenuHover?: () => void
  onRestart?: () => void
  onSkipIntro?: () => void
}

const clamp01 = (v: number) => Math.max(0, Math.min(1, v))
const fadeIn  = (start: number, end: number, t: number) => clamp01((t - start) / (end - start))
const fadeOut = (start: number, end: number, t: number) => clamp01((end - t) / (end - start))

export function HUD({ telemetry, onStartEngine, onMenuHover, onRestart, onSkipIntro }: Props) {
  const speed    = Math.round(telemetry.speedKmh)
  const nitroPct = Math.round(telemetry.nitro * 100)
  const stars    = Math.min(5, Math.max(0, Math.round(telemetry.heatLevel)))
  const raceTime = telemetry.raceTimeSec ?? 0

  const isLoading = telemetry.gameState === 'loading'
  const isIntro   = telemetry.gameState === 'intro'
  const isMenu    = telemetry.gameState === 'menu'
  const isRacing  = telemetry.gameState === 'racing'

  const it = telemetry.introTimer ?? 0

  // Per-element opacity driven by introTimer
  const logoOpacity     = fadeIn(0, 0.45, it) * fadeOut(1.6, 2.1, it)
  const blackoutOpacity = fadeOut(2.0, 2.8, it)
  const barsOpacity     = fadeIn(1.9, 2.5, it) * fadeOut(7.2, 8.0, it)
  const taglineOpacity  = fadeIn(2.9, 3.5, it) * fadeOut(4.3, 4.8, it)
  const carTextOpacity  = fadeIn(4.6, 5.1, it) * fadeOut(5.4, 5.8, it)
  const titleOpacity    = fadeIn(5.5, 6.0, it)
  const subtitleOpacity = fadeIn(6.2, 6.8, it)
  const skipOpacity     = fadeIn(0.5, 1.2, it) * fadeOut(7.0, 7.8, it)

  return (
    <div id="hud-container">
      {/* ── LOADING ─────────────────────────────────────────── */}
      {isLoading ? <LoadingScreen progress={telemetry.loadingProgress ?? 0} /> : null}

      {/* ── CINEMATIC INTRO ─────────────────────────────────── */}
      {isIntro ? (
        <div className="intro-root" onClick={onSkipIntro}>
          {/* letterbox bars */}
          <div className="cinematic-bar cinematic-bar-top"    style={{ opacity: barsOpacity }} />
          <div className="cinematic-bar cinematic-bar-bottom" style={{ opacity: barsOpacity }} />

          {/* full blackout behind logo */}
          <div className="intro-blackout" style={{ opacity: blackoutOpacity }} />

          {/* BOND STUDIOS logo */}
          <div className="intro-studio-logo" style={{ opacity: logoOpacity }}>
            <span className="studio-badge">BOND STUDIOS</span>
            <span className="studio-tagline-small">PRESENTS</span>
          </div>

          {/* shot 1 text: city tagline */}
          <div className="intro-copy intro-copy-left" style={{ opacity: taglineOpacity }}>
            <span>No rules.</span>
            <span>No limits.</span>
          </div>

          {/* shot 2 text: underground text */}
          <div className="intro-copy intro-copy-center" style={{ opacity: carTextOpacity }}>
            <span className="intro-underground">UNDERGROUND</span>
          </div>

          {/* game title smash */}
          <div className="intro-title-wrap" style={{ opacity: titleOpacity }}>
            <div className="intro-title-word intro-title-nitro">NITRO</div>
            <div className="intro-title-word intro-title-pulse">PULSE</div>
          </div>

          {/* subtitle under title */}
          <div className="intro-game-subtitle" style={{ opacity: subtitleOpacity }}>
            Underground Racing
          </div>

          {/* skip hint */}
          <div className="intro-skip" style={{ opacity: skipOpacity }}>
            Press any key to skip
          </div>

          {telemetry.introStageLabel ? (
            <div className="intro-stage-tag">
              {telemetry.introStageLabel}
            </div>
          ) : null}
          {telemetry.introSceneLabel ? (
            <div className="intro-scene-tag">
              {telemetry.introSceneLabel}
            </div>
          ) : null}
          {telemetry.introNarration ? (
            <div className="intro-narration">
              {telemetry.introNarration}
            </div>
          ) : null}
          {telemetry.introVoiceSubtitle ? (
            <div
              className="intro-voice-subtitle"
              style={{ opacity: telemetry.introVoiceSubtitleAlpha ?? 1 }}
            >
              {telemetry.introVoiceSubtitle}
            </div>
          ) : null}
          {(telemetry.introFinalCardAlpha ?? 0) > 0 ? (
            <div className="intro-final-card" style={{ opacity: telemetry.introFinalCardAlpha ?? 0 }}>
              <span>THE STREETS DECIDE</span>
            </div>
          ) : null}
        </div>
      ) : null}

      {/* ── MENU ────────────────────────────────────────────── */}
      {isMenu ? (
        <div className="menu-screen">
          <div className="menu-grain" />
          <div className="menu-vignette" />

          <div className="menu-logo-wrap bond-os-menu">
            <p className="menu-subtitle">BOND OS // Street Cyber Interface</p>
            <h1 className="glitch-title" data-text="NITRO PULSE">NITRO PULSE</h1>
            <p className="menu-subtitle">Glass Ops Console</p>
          </div>

          <div className="menu-actions">
            <button
              type="button"
              className="start-engine-btn"
              onMouseEnter={onMenuHover}
              onClick={onStartEngine}
            >
              <span className="btn-icon">▶</span>
              START ENGINE
            </button>
          </div>

          <div className="menu-controls-card">
            <div className="ctrl-row"><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> <span>Drive</span></div>
            <div className="ctrl-row"><kbd>SHIFT</kbd> <span>Nitro boost</span></div>
          </div>
        </div>
      ) : null}

      {/* ── FLASH ───────────────────────────────────────────── */}
      {(telemetry.flashAlpha ?? 0) > 0 ? (
        <div className="screen-flash" style={{ opacity: telemetry.flashAlpha ?? 0 }} />
      ) : null}

      {/* ── RACING HUD ──────────────────────────────────────── */}
      {isRacing ? (
        <>
          <div className="hud-panel race-panel">
            <div className="panel-title">RACE EVENT</div>
            <div className="race-time">{raceTime.toFixed(1)} s</div>
            <div className="race-progress">CP {telemetry.checkpointsCleared ?? 0} / 3</div>
            <div className="race-progress">Fatigue {Math.round((telemetry.fatigue ?? 0) * 100)}%</div>
            <div className="race-progress">Protectors {telemetry.protectorContracts ?? 0}</div>
          </div>

          <div className="hud-panel minimap-panel">
            <div className="panel-title">CITY RADAR</div>
            <div className="minimap">
              <span className="radar-scan" />
              {(telemetry.navigationNodes ?? []).map((p, idx) => (
                <span
                  key={`nav-${idx}`}
                  className="dot dot-nav-node"
                  style={{ left: `${p.x}%`, top: `${p.y}%` }}
                />
              ))}
              {(telemetry.missionRoute ?? []).map((p, idx) => (
                <span
                  key={`route-${idx}`}
                  className="dot dot-route"
                  style={{ left: `${p.x}%`, top: `${p.y}%` }}
                />
              ))}
              {telemetry.minimap.map((marker, index) => (
                <span
                  key={`${marker.kind}-${index}`}
                  className={`dot dot-${marker.kind} ${marker.kind === 'police' && telemetry.wantedBlink ? 'dot-alert' : ''}`}
                  style={{ left: `${marker.x}%`, top: `${marker.y}%` }}
                />
              ))}
            </div>
          </div>

          <div className="hud-panel heat-panel">
            <div className="panel-title">HEAT LEVEL</div>
            <div className={`heat-icons ${telemetry.wantedBlink ? 'blink' : ''}`}>
              {Array.from({ length: 5 }, (_, i) => (
                <span key={i} className={i < stars ? 'active' : ''}>🔥</span>
              ))}
            </div>
          </div>

          <div className="hud-panel speed-panel">
            <div className="speed-ring">
              <div className="speed-value">{speed}</div>
              <div className="speed-unit">KM/H</div>
            </div>
            <div className="nitro-wrap">
              <div className="nitro-label">NOS</div>
              <div className="nitro-bar">
                <div
                  className={`nitro-fill ${nitroPct > 80 ? 'nitro-charged' : ''}`}
                  style={{ width: `${nitroPct}%` }}
                />
              </div>
            </div>
            <div className="nitro-wrap">
              <div className="nitro-label">FATIGUE</div>
              <div className="nitro-bar">
                <div
                  className="nitro-fill"
                  style={{ width: `${Math.round((telemetry.fatigue ?? 0) * 100)}%`, background: 'linear-gradient(90deg,#7bffcf,#00e5ff)' }}
                />
              </div>
            </div>
            <div className="nitro-wrap">
              <div className="nitro-label">VEHICLE DMG</div>
              <div className="nitro-bar">
                <div
                  className="nitro-fill"
                  style={{
                    width: `${Math.round((1 - (telemetry.vehicleHealth ?? 1)) * 100)}%`,
                    background: 'linear-gradient(90deg,#ff9a66,#ff0055)',
                  }}
                />
              </div>
            </div>
            <div className="nitro-wrap">
              <div className="nitro-label">MOTOR</div>
              <div className="nitro-bar">
                <div className="nitro-fill" style={{ width: `${Math.round((telemetry.vehiclePowerHealth ?? 1) * 100)}%` }} />
              </div>
            </div>
            <div className="nitro-wrap">
              <div className="nitro-label">SUSPENSION</div>
              <div className="nitro-bar">
                <div className="nitro-fill" style={{ width: `${Math.round((telemetry.vehicleSteeringHealth ?? 1) * 100)}%` }} />
              </div>
            </div>
            <div className="nitro-wrap">
              <div className="nitro-label">NEUMATICOS</div>
              <div className="nitro-bar">
                <div className="nitro-fill" style={{ width: `${Math.round((telemetry.vehicleGripHealth ?? 1) * 100)}%` }} />
              </div>
            </div>
            <div className="nitro-wrap">
              <div className="nitro-label">ENG TEMP</div>
              <div className="nitro-bar">
                <div className="nitro-fill" style={{ width: `${Math.round((telemetry.engineTemp ?? 0) * 100)}%`, background: 'linear-gradient(90deg,#00e5ff,#ff0055)' }} />
              </div>
            </div>
            <div className="nitro-wrap">
              <div className="nitro-label">BRK TEMP</div>
              <div className="nitro-bar">
                <div className="nitro-fill" style={{ width: `${Math.round((telemetry.brakeTemp ?? 0) * 100)}%`, background: 'linear-gradient(90deg,#7be2ff,#ff7a59)' }} />
              </div>
            </div>
            <div className="nitro-wrap">
              <div className="nitro-label">FUEL</div>
              <div className="nitro-bar">
                <div className="nitro-fill" style={{ width: `${Math.round((telemetry.fuel ?? 0) * 100)}%`, background: 'linear-gradient(90deg,#7bffcf,#7be2ff)' }} />
              </div>
            </div>
          </div>

          {telemetry.missionAppOpen ? (
            <div className="hud-panel phone-app-panel">
              <div className="panel-title">BOND OS // Mission App // M to close</div>
              <div className="phone-app-active">{telemetry.bondCentralStatus ?? 'Conectando con BOND Ecosystem...'}</div>
              <div className="phone-app-tabs">
                <span className={telemetry.phoneTab === 'missions' ? 'tab-active' : ''}>[1] Missions</span>
                <span className={telemetry.phoneTab === 'market' ? 'tab-active' : ''}>[2] Black Market</span>
              </div>
              <div className="phone-profile-card">
                <div>ID: {telemetry.profileId ?? 'BOND-UNKNOWN'}</div>
                <div>Total Credits: {telemetry.profileTotalCredits ?? 0}</div>
                <div>KM Driven: {(telemetry.profileKm ?? 0).toFixed(1)}</div>
                <div>Missions: {telemetry.profileMissions ?? 0}</div>
                <div>Rank: {telemetry.driverRank ?? 'Novato'}</div>
                <div>StreetCred: {Math.round(telemetry.streetCred ?? 0)}</div>
                <div>CitizenRating: {Math.round(telemetry.citizenRating ?? 0)}</div>
                <div>Fuel Sync: {Math.round((telemetry.fuel ?? 0) * 100)}%</div>
                <div>Vehicle Sync: {Math.round((telemetry.vehicleHealth ?? 1) * 100)}%</div>
                <div>City Event: {telemetry.cityEventTitle ?? 'None'}</div>
              </div>
              <div className="phone-app-active">
                Active: {telemetry.activeMissionTitle ?? 'None'}
              </div>
              {telemetry.phoneTab === 'market' ? (
                <>
                  <div className="phone-app-help">Arrows/W-S: select | Enter: buy | R: use kit | B: use bribe | F: fuel can</div>
                  <div className="phone-mission-meta">Credits: {telemetry.bondCredits ?? 0} | Kits: {telemetry.quickRepairKits ?? 0} | Bribes: {telemetry.bribes ?? 0} | Fuel cans: {telemetry.fuelCannisters ?? 0}</div>
                  <div className="phone-mission-list">
                    {[
                      `Quick Repair Kit // ${telemetry.marketPriceQuickRepair ?? 0}`,
                      `Bribe Token // ${telemetry.marketPriceBribe ?? 0}`,
                      `Armor Upgrade // ${telemetry.marketPriceArmor ?? 0}`,
                      `Hire Ally (Standard) // ${telemetry.marketPriceAllyStandard ?? 0}`,
                      `Hire Ally (Elite) // ${telemetry.marketPriceAllyElite ?? 0}`,
                      `Fuel Cannister // ${telemetry.marketPriceFuelCannister ?? 0}`,
                    ].map((item, idx) => (
                      <div key={item} className={`phone-mission-item ${idx === (telemetry.marketMenuIndex ?? 0) ? 'selected market-loading' : ''}`}>
                        <div className="phone-mission-title">{item}</div>
                      </div>
                    ))}
                  </div>
                </>
              ) : (
                <>
                  <div className="phone-app-help">Arrows/W-S: select | Enter: accept | X/Delete: reject</div>
                  <div className="phone-mission-list">
                    {(telemetry.missionOffers ?? []).length === 0 ? (
                      <div className="phone-mission-empty">No available missions right now.</div>
                    ) : (
                      (telemetry.missionOffers ?? []).map((mission, idx) => (
                        <div
                          key={mission.id}
                          className={`phone-mission-item ${idx === (telemetry.missionMenuIndex ?? 0) ? 'selected' : ''}`}
                        >
                          <div className="phone-mission-title">
                            {mission.title} <span>[{mission.kind.toUpperCase()}]</span>
                          </div>
                          <div className="phone-mission-body">{mission.description}</div>
                          <div className="phone-mission-meta">
                            +SC {mission.rewardStreetCred} | +CR {mission.rewardCitizenRating} | Risk {mission.policeRisk}/5
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                  <div className="phone-mission-meta">Last 5 Missions</div>
                  <div className="phone-mission-list">
                    {(telemetry.missionHistory ?? []).map((h, idx) => (
                      <div key={`${h.title}-${idx}`} className="phone-mission-item">
                        <div className="phone-mission-title">{h.title}</div>
                        <div className="phone-mission-meta">{h.result.toUpperCase()} // +{h.credits} CR</div>
                      </div>
                    ))}
                  </div>
                  <div className="phone-mission-meta">Band Chat</div>
                  <div className="phone-mission-list">
                    {(telemetry.bandChat ?? []).slice(0, 3).map((m, idx) => (
                      <div key={`${idx}-${m}`} className="phone-mission-item">
                        <div className="phone-mission-body">{m}</div>
                      </div>
                    ))}
                  </div>
                  <div className="phone-mission-meta">Social Feed</div>
                  <div className="phone-mission-list">
                    {(telemetry.socialFeed ?? []).slice(0, 3).map((m, idx) => (
                      <div key={`${idx}-${m}`} className="phone-mission-item">
                        <div className="phone-mission-body">{m}</div>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </div>
          ) : null}
        </>
      ) : null}

      {/* ── RACE MESSAGES ───────────────────────────────────── */}
      {telemetry.raceMessage ? (
        <div className="race-message">{telemetry.raceMessage}</div>
      ) : null}
      {telemetry.missionCinematicText ? (
        <div className="race-message mission-cinematic-message">{telemetry.missionCinematicText}</div>
      ) : null}

      {telemetry.phoneNotificationTitle ? (
        <div className={`phone-toast ${telemetry.phoneNotificationChannel === 'encrypted' ? 'phone-encrypted' : 'phone-civil'}`}>
          <div className="phone-title">{telemetry.phoneNotificationTitle}</div>
          <div className="phone-body">{telemetry.phoneNotificationBody}</div>
        </div>
      ) : null}

      {/* ── OUTCOME SCREENS ─────────────────────────────────── */}
      {telemetry.victory ? (
        <div className="outcome-screen outcome-victory">
          <div className="outcome-title-wrap">
            <h1>VICTORY</h1>
            <p>You own these streets. Respect earned.</p>
            <p className="outcome-time">Race time: {raceTime.toFixed(1)} s</p>
          </div>
          <button type="button" className="start-engine-btn" onClick={onRestart}>
            RACE AGAIN
          </button>
        </div>
      ) : null}

      {telemetry.defeat ? (
        <div className="outcome-screen outcome-defeat">
          <div className="outcome-title-wrap">
            <h1>RACE LOST</h1>
            <p>The rival crossed the finish line first.</p>
          </div>
          <button type="button" className="start-engine-btn" onClick={onRestart}>
            TRY AGAIN
          </button>
        </div>
      ) : null}
    </div>
  )
}

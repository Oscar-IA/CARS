import { useEffect, useRef, useState } from 'react'
import { GameScene, type GameTelemetry } from './engine/GameScene'
import { HUD } from './ui/HUD'

function App() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const gameRef = useRef<GameScene | null>(null)
  const [telemetry, setTelemetry] = useState<GameTelemetry>({
    gameState: 'loading',
    loadingProgress: 0,
    speedKmh: 0,
    nitro: 1,
    heatLevel: 0,
    wantedBlink: false,
    minimap: [],
  })

  useEffect(() => {
    if (!canvasRef.current) {
      return
    }

    const game = new GameScene(canvasRef.current, setTelemetry)
    gameRef.current = game
    return () => {
      gameRef.current = null
      game.dispose()
    }
  }, [])

  return (
    <div className="app-root">
      <canvas ref={canvasRef} className="game-canvas" />
      <HUD
        telemetry={telemetry}
        onMenuHover={() => gameRef.current?.playUiHover()}
        onStartEngine={() => gameRef.current?.startRace()}
        onRestart={() => window.location.reload()}
        onSkipIntro={() => gameRef.current?.skipIntro()}
      />
    </div>
  )
}

export default App

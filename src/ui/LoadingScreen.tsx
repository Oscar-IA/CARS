type Props = {
  progress: number
}

export function LoadingScreen({ progress }: Props) {
  const loadingPct = Math.round(progress * 100)
  return (
    <div className="loading-screen">
      <div className="bond-logo">BOND STUDIOS</div>
      <div className="loading-track">
        <div className="loading-fill" style={{ width: `${loadingPct}%` }} />
      </div>
    </div>
  )
}

// Shared by the Next.js invitation and demo.html.
// Loading this file alone must not touch the DOM: the caller mounts it
// explicitly (React useEffect post-hydration, or the demo bootstrap),
// otherwise the mutations would race React hydration (error #418).
window.mountBackgroundMusic = ({ button, audio, status }) => {
  if (!button || !audio || button.dataset.musicMounted) return () => {}
  button.dataset.musicMounted = 'true'
  const label = button.querySelector('[data-music-label]')
  const vinyl = button.querySelector('[data-vinyl]')

  // The disc spins only while audio is actually playing, never on intent.
  function setVinyl(playing) {
    vinyl?.classList.toggle('is-playing', playing)
  }

  // Music is ON by default: `wanted` is the user's intent for this visit.
  // It stays true while autoplay is merely blocked by the browser
  // (`waiting`), so the toggle offers "Tắt nhạc" and can cancel the
  // pending start. Only an explicit toggle-off (or a real failure)
  // clears it. The token keeps a late play() result from undoing a toggle.
  let wanted = true
  let waiting = false
  let attempt = 0

  function sync() {
    button.setAttribute('aria-pressed', String(wanted))
    if (label) label.textContent = wanted ? 'Tắt nhạc' : 'Bật nhạc'
    if (audio.paused) setVinyl(false)
  }

  function setStatus(text) {
    if (status) status.textContent = text
  }

  function showFailure() {
    wanted = false
    waiting = false
    setVinyl(false)
    setStatus('Không phát được nhạc.')
    sync()
  }

  function showWaiting() {
    waiting = true
    setVinyl(false)
    setStatus('Chạm vào trang để phát nhạc.')
    sync()
  }

  async function playIntent() {
    const token = ++attempt
    try {
      await audio.play()
    } catch (e) {
      // Stale rejection (superseded request or explicit off): the newer
      // intent owns the label/status, so touch nothing.
      if (token !== attempt || !wanted) return
      if (e && e.name === 'NotAllowedError') return showWaiting()
      return showFailure()
    }
    // Stale success of a superseded request while a newer one is wanted:
    // never pause the newer playback. Only pause when music is no
    // longer wanted at all (explicit off / failure of the newest try).
    if (token !== attempt && wanted) return
    if (!wanted) {
      audio.pause()
      return
    }
    waiting = false
    setVinyl(true)
    setStatus('')
    sync()
  }

  function start() {
    wanted = true
    waiting = false
    setStatus('')
    sync()
    void playIntent()
  }

  function stop() {
    wanted = false
    waiting = false
    attempt++
    setVinyl(false)
    setStatus('')
    audio.pause()
    sync()
  }

  function onToggle() {
    if (wanted) stop()
    else start()
  }

  // Autoplay was rejected only because no gesture happened yet: retry on
  // the first interaction elsewhere. The toggle itself is excluded — its
  // click already decides on/off — and an explicit off leaves `waiting`
  // false, so nothing restarts music for the rest of this visit.
  function unlock(event) {
    if (!wanted || !waiting || !audio.paused) return
    if (event.target instanceof Element && event.target.closest('[data-music-toggle]')) return
    start()
  }

  function onPlay() {
    if (!wanted) {
      setVinyl(false)
      return audio.pause()
    }
    waiting = false
    setVinyl(true)
    setStatus('')
    sync()
  }

  function onPause() {
    setVinyl(false)
    sync()
  }

  function onError() {
    if (wanted) showFailure()
  }

  const unlockTypes = ['pointerdown', 'click', 'keydown', 'touchstart']
  button.addEventListener('click', onToggle)
  for (const type of unlockTypes) {
    document.addEventListener(type, unlock, { passive: true, capture: true })
  }
  audio.addEventListener('play', onPlay)
  audio.addEventListener('pause', onPause)
  audio.addEventListener('error', onError)
  sync()
  void playIntent()

  return () => {
    wanted = false
    waiting = false
    attempt++
    button.removeEventListener('click', onToggle)
    for (const type of unlockTypes) {
      document.removeEventListener(type, unlock, { capture: true })
    }
    setVinyl(false)
    audio.removeEventListener('play', onPlay)
    audio.removeEventListener('pause', onPause)
    audio.removeEventListener('error', onError)
    delete button.dataset.musicMounted
    audio.pause()
  }
}

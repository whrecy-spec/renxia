import { useCallback, useEffect, useRef, useState } from 'react'
import {
  clampVolume,
  getBgmPlaylist,
  loadBgmSettings,
  saveBgmSettings,
  type BgmSettings,
  type BgmTrack,
  type BgmCollection,
} from './bgm'

export interface BgmState {
  tracks: BgmTrack[]
  playlist: number[]
  settings: BgmSettings
  playing: boolean
  needsGesture: boolean
  setEnabled: (enabled: boolean) => void
  setVolume: (volume: number) => void
  selectTrack: (index: number) => void
  selectCollection: (collection: BgmCollection) => void
  setAutoNext: (autoNext: boolean) => void
}

export function useBgm(packId: string, tracks: BgmTrack[]): BgmState {
  const [settings, setSettings] = useState<BgmSettings>(() => loadBgmSettings(packId, tracks))
  const [playing, setPlaying] = useState(false)
  const [needsGesture, setNeedsGesture] = useState(false)
  const audioRef = useRef<HTMLAudioElement | null>(null)
  const settingsRef = useRef(settings)
  const unlocked = useRef(false)
  const playlist = getBgmPlaylist(tracks, settings.collection)

  const update = useCallback((patch: Partial<BgmSettings>) => {
    const next = { ...settingsRef.current, ...patch }
    settingsRef.current = next
    setSettings(next)
    saveBgmSettings(packId, tracks, next)
  }, [packId, tracks])

  const play = useCallback(() => {
    const audio = audioRef.current
    const current = settingsRef.current
    const track = tracks[current.trackIndex] ?? tracks[0]
    if (!audio || !track || !unlocked.current || !current.enabled) return
    if (audio.getAttribute('src') === track.data) {
      if (!audio.paused) return
    } else {
      audio.src = track.data
    }
    const rejected = () => {
      if (audioRef.current === audio && settingsRef.current.enabled && audio.paused) setNeedsGesture(true)
    }
    try {
      void audio.play()?.catch(rejected)
    } catch {
      rejected()
    }
  }, [tracks])

  useEffect(() => {
    if (typeof Audio === 'undefined' || tracks.length === 0) return
    const audio = new Audio()
    audio.preload = 'auto'
    audioRef.current = audio
    const onPlaying = () => {
      setPlaying(true)
      setNeedsGesture(false)
    }
    const onPause = () => setPlaying(false)
    const onEnded = () => {
      const current = settingsRef.current
      if (!current.enabled || !current.autoNext) return
      const list = getBgmPlaylist(tracks, current.collection)
      if (list.length < 2) return
      update({ trackIndex: list[(list.indexOf(current.trackIndex) + 1) % list.length] })
      play()
    }
    audio.addEventListener('playing', onPlaying)
    audio.addEventListener('pause', onPause)
    audio.addEventListener('ended', onEnded)

    // 在原生点击（包括触屏轻点）内直接起播。切后台后被暂停时，也用下一次点击续播。
    const onGesture = () => {
      unlocked.current = true
      play()
    }
    window.addEventListener('click', onGesture, true)
    window.addEventListener('keydown', onGesture, true)
    return () => {
      window.removeEventListener('click', onGesture, true)
      window.removeEventListener('keydown', onGesture, true)
      audio.removeEventListener('playing', onPlaying)
      audio.removeEventListener('pause', onPause)
      audio.removeEventListener('ended', onEnded)
      audioRef.current = null
      if (!audio.paused) audio.pause()
    }
  }, [play, tracks.length, update])

  useEffect(() => {
    const audio = audioRef.current
    if (audio) {
      audio.volume = settings.volume / 100
      audio.loop = playlist.length === 1 || !settings.autoNext
    }
  }, [settings.volume, settings.autoNext, playlist.length])

  const setEnabled = (enabled: boolean) => {
    update({ enabled })
    if (enabled) play()
    else if (audioRef.current && !audioRef.current.paused) audioRef.current.pause()
  }
  const selectTrack = (index: number) => {
    if (!getBgmPlaylist(tracks, settingsRef.current.collection).includes(index)) return
    update({ trackIndex: index })
    play()
  }
  const selectCollection = (collection: BgmCollection) => {
    const indices = getBgmPlaylist(tracks, collection)
    if (!indices.length) return
    const current = settingsRef.current.trackIndex
    update({ collection, trackIndex: indices.includes(current) ? current : indices[0] })
    play()
  }

  return {
    tracks, playlist, settings, playing, needsGesture, setEnabled, selectTrack, selectCollection,
    setVolume: (volume) => update({ volume: clampVolume(volume) }),
    setAutoNext: (autoNext) => update({ autoNext }),
  }
}

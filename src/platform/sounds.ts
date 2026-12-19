import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio'

const sources = {
  created: require('../../assets/sounds/created.wav'),
  done: require('../../assets/sounds/done.wav'),
  saved: require('../../assets/sounds/saved.wav'),
  deleted: require('../../assets/sounds/deleted.wav'),
  start: require('../../assets/sounds/start.wav'),
  pause: require('../../assets/sounds/pause.wav'),
  finish: require('../../assets/sounds/finish.wav'),
  tick: require('../../assets/sounds/tick.wav'),
  note: require('../../assets/sounds/note.wav'),
  record: require('../../assets/sounds/record.wav'),
  stop: require('../../assets/sounds/stop.wav'),
  photo: require('../../assets/sounds/photo.wav'),
  error: require('../../assets/sounds/error.wav'),
  sparkle: require('../../assets/sounds/sparkle.wav'),
} as const
export type SoundName = keyof typeof sources

let enabled = true
let ready = false
const players = new Map<SoundName, AudioPlayer>()

export const setSounds = (value: boolean) => { enabled = value }

function prepare() {
  if (ready) return
  ready = true
  // Interface sounds follow the ring/silent switch and mix with the user's music.
  void setAudioModeAsync({ playsInSilentMode: false, interruptionMode: 'mixWithOthers' }).catch(() => undefined)
}

function player(name: SoundName) {
  let item = players.get(name)
  if (!item) {
    item = createAudioPlayer(sources[name])
    item.volume = 0.8
    players.set(name, item)
  }
  return item
}

/** Loads the common sounds so the first tap plays instantly. */
export function preloadSounds() {
  try {
    prepare()
    for (const name of ['created', 'done', 'saved', 'tick', 'sparkle'] as SoundName[]) player(name)
  } catch { /* audio unavailable */ }
}

export function play(name: SoundName) {
  if (!enabled) return
  try {
    prepare()
    const item = player(name)
    void item.seekTo(0).then(() => item.play(), () => item.play())
  } catch { /* never let a sound break an action */ }
}

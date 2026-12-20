import { createAudioPlayer, setAudioModeAsync } from 'expo-audio';

let configured = false;

export function newPlayer(file: number) {
  if (!configured) {
    configured = true;
    void setAudioModeAsync({
      playsInSilentMode: false, interruptionMode: 'mixWithOthers', shouldPlayInBackground: false,
    }).catch(() => { configured = false; });
  }
  return createAudioPlayer(file);
}

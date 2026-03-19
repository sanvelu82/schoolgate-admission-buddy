let successAudio: HTMLAudioElement | null = null;
let warningAudio: HTMLAudioElement | null = null;

function playAudio(audio: HTMLAudioElement | null) {
  if (!audio) return;
  audio.currentTime = 0;
  void audio.play();
}

function getSuccessAudio() {
  if (!successAudio) {
    successAudio = new Audio("/alert.wav");
    successAudio.preload = "auto";
  }
  return successAudio;
}

function getWarningAudio() {
  if (!warningAudio) {
    warningAudio = new Audio("/warning.wav");
    warningAudio.preload = "auto";
  }
  return warningAudio;
}

export function playScanSuccessSound() {
  playAudio(getSuccessAudio());
}

export function playScanDuplicateSound() {
  playAudio(getWarningAudio());
}

let successAudio: HTMLAudioElement | null = null;
let warningAudio: HTMLAudioElement | null = null;
let parentAlertAudio: HTMLAudioElement | null = null;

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

function getParentAlertAudio() {
  if (!parentAlertAudio) {
    parentAlertAudio = new Audio("/alert_parent.wav");
    parentAlertAudio.preload = "auto";
  }
  return parentAlertAudio;
}

export function playParentAlertSound() {
  playAudio(getParentAlertAudio());
}

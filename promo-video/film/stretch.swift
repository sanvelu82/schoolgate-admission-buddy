// Re-times an audio loop with Apple's own audio engine (offline): varispeed
// (tape-style: pitch and tempo together), then time-stretch (tempo only).
// music.py calls this to fit GarageBand loops to the film's tempo and key.
//
//   swift stretch.swift in.wav out.wav <varispeed rate> <time-stretch rate> [repeats]
//
// The input is played `repeats` times back to back (default 3) so the middle
// copy can be cut out as a seamless loop. Output: 48 kHz stereo float WAV.
import AVFoundation

let a = CommandLine.arguments
guard a.count >= 5, let vr = Float(a[3]), let tr = Float(a[4]) else {
    print("usage: swift stretch.swift in.wav out.wav <varispeed rate> <time-stretch rate> [repeats]"); exit(1)
}
let repeats = a.count > 5 ? Int(a[5])! : 3
let file = try AVAudioFile(forReading: URL(fileURLWithPath: a[1]))
let fmt = AVAudioFormat(standardFormatWithSampleRate: 48000, channels: 2)!  // float32, non-interleaved

let engine = AVAudioEngine()
let player = AVAudioPlayerNode()
let vari = AVAudioUnitVarispeed()
let pitch = AVAudioUnitTimePitch()
vari.rate = vr
pitch.rate = tr
pitch.pitch = 0
pitch.overlap = 24  // higher = smoother stretch
[player, vari, pitch].forEach { engine.attach($0) }
engine.connect(player, to: vari, format: file.processingFormat)
engine.connect(vari, to: pitch, format: file.processingFormat)
engine.connect(pitch, to: engine.mainMixerNode, format: fmt)
try engine.enableManualRenderingMode(.offline, format: fmt, maximumFrameCount: 4096)
try engine.start()
for _ in 0..<repeats { player.scheduleFile(file, at: nil) }
player.play()

let inSeconds = Double(file.length) / file.processingFormat.sampleRate * Double(repeats)
let total = AVAudioFramePosition(inSeconds / Double(vr * tr) * 48000) + 48000  // + 1 s tail
// (in a function, so the file is closed and its header written when it returns)
func render() throws {
    let out = try AVAudioFile(forWriting: URL(fileURLWithPath: a[2]), settings: fmt.settings, commonFormat: .pcmFormatFloat32, interleaved: false)
    let buf = AVAudioPCMBuffer(pcmFormat: engine.manualRenderingFormat, frameCapacity: engine.manualRenderingMaximumFrameCount)!
    while engine.manualRenderingSampleTime < total {
        let n = min(AVAudioFrameCount(total - engine.manualRenderingSampleTime), buf.frameCapacity)
        let status = try engine.renderOffline(n, to: buf)
        if status == .success { try out.write(from: buf) } else if status == .error { print("render error"); exit(1) }
    }
}
try render()
engine.stop()
print("wrote \(a[2]) (\(total) frames)")

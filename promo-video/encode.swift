// Joins the rendered frames (and the music) into an H.264 MP4 with Apple's
// built-in encoder. No ffmpeg needed.
//   swift promo-video/encode.swift promo-video/frames 30 promo-video/danube-promo.mp4 promo-video/music.wav
// Set BITRATE_MBPS (default 14) for a smaller file, e.g. BITRATE_MBPS=5.
// Set FRAME_STEP=2 to use every 2nd frame (pass half the fps).
import AVFoundation
import CoreGraphics
import Foundation
import ImageIO

let args = CommandLine.arguments
guard args.count >= 4, let fps = Int32(args[2]) else {
  print("usage: swift encode.swift <framesDir> <fps> <out.mp4> [audio.wav]")
  exit(1)
}
let framesDir = URL(fileURLWithPath: args[1])
let outURL = URL(fileURLWithPath: args[3])
let audioURL = args.count > 4 ? URL(fileURLWithPath: args[4]) : nil
try? FileManager.default.removeItem(at: outURL)

// FRAME_STEP=2 keeps every 2nd frame (e.g. 60 fps frames → a 30 fps video).
let step = max(1, Int(ProcessInfo.processInfo.environment["FRAME_STEP"] ?? "") ?? 1)
let files = try FileManager.default.contentsOfDirectory(atPath: framesDir.path)
  .filter { $0.hasSuffix(".jpg") || $0.hasSuffix(".png") }
  .sorted()
  .enumerated().filter { $0.offset % step == 0 }.map { $0.element }
guard !files.isEmpty else { print("no frames in \(framesDir.path)"); exit(1) }

let width = 1920, height = 1080
let writer = try AVAssetWriter(outputURL: outURL, fileType: .mp4)
writer.shouldOptimizeForNetworkUse = true

let videoInput = AVAssetWriterInput(mediaType: .video, outputSettings: [
  AVVideoCodecKey: AVVideoCodecType.h264,
  AVVideoWidthKey: width,
  AVVideoHeightKey: height,
  AVVideoCompressionPropertiesKey: [
    AVVideoAverageBitRateKey: Int((Double(ProcessInfo.processInfo.environment["BITRATE_MBPS"] ?? "") ?? 14) * 1_000_000),
    AVVideoProfileLevelKey: AVVideoProfileLevelH264HighAutoLevel,
    AVVideoMaxKeyFrameIntervalKey: 60,
    AVVideoExpectedSourceFrameRateKey: fps,
  ],
  AVVideoColorPropertiesKey: [
    AVVideoColorPrimariesKey: AVVideoColorPrimaries_ITU_R_709_2,
    AVVideoTransferFunctionKey: AVVideoTransferFunction_ITU_R_709_2,
    AVVideoYCbCrMatrixKey: AVVideoYCbCrMatrix_ITU_R_709_2,
  ],
])
videoInput.expectsMediaDataInRealTime = false
let adaptor = AVAssetWriterInputPixelBufferAdaptor(assetWriterInput: videoInput, sourcePixelBufferAttributes: [
  kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA,
  kCVPixelBufferWidthKey as String: width,
  kCVPixelBufferHeightKey as String: height,
])
writer.add(videoInput)

var audioInput: AVAssetWriterInput?
var reader: AVAssetReader?
var audioOutput: AVAssetReaderTrackOutput?
if let audioURL {
  let asset = AVURLAsset(url: audioURL)
  guard let track = try await asset.loadTracks(withMediaType: .audio).first else { print("no audio track"); exit(1) }
  let r = try AVAssetReader(asset: asset)
  let out = AVAssetReaderTrackOutput(track: track, outputSettings: [
    AVFormatIDKey: kAudioFormatLinearPCM,
    AVLinearPCMBitDepthKey: 16,
    AVLinearPCMIsFloatKey: false,
    AVLinearPCMIsBigEndianKey: false,
    AVLinearPCMIsNonInterleaved: false,
  ])
  r.add(out)
  let input = AVAssetWriterInput(mediaType: .audio, outputSettings: [
    AVFormatIDKey: kAudioFormatMPEG4AAC,
    AVSampleRateKey: 48000,
    AVNumberOfChannelsKey: 2,
    AVEncoderBitRateKey: 192_000,
  ])
  input.expectsMediaDataInRealTime = false
  writer.add(input)
  audioInput = input
  reader = r
  audioOutput = out
}

guard writer.startWriting() else { print("can't start: \(String(describing: writer.error))"); exit(1) }
writer.startSession(atSourceTime: .zero)
reader?.startReading()

let group = DispatchGroup()
let colorSpace = CGColorSpace(name: CGColorSpace.sRGB)!
var index = 0

group.enter()
videoInput.requestMediaDataWhenReady(on: DispatchQueue(label: "video")) {
  while videoInput.isReadyForMoreMediaData {
    if index >= files.count {
      videoInput.markAsFinished()
      group.leave()
      return
    }
    autoreleasepool {
      let url = framesDir.appendingPathComponent(files[index])
      guard let src = CGImageSourceCreateWithURL(url as CFURL, nil),
            let image = CGImageSourceCreateImageAtIndex(src, 0, nil) else { fatalError("can't read \(url.path)") }
      var pixelBuffer: CVPixelBuffer?
      CVPixelBufferPoolCreatePixelBuffer(nil, adaptor.pixelBufferPool!, &pixelBuffer)
      guard let buffer = pixelBuffer else { fatalError("no pixel buffer") }
      CVPixelBufferLockBaseAddress(buffer, [])
      let ctx = CGContext(
        data: CVPixelBufferGetBaseAddress(buffer), width: width, height: height, bitsPerComponent: 8,
        bytesPerRow: CVPixelBufferGetBytesPerRow(buffer), space: colorSpace,
        bitmapInfo: CGImageAlphaInfo.premultipliedFirst.rawValue | CGBitmapInfo.byteOrder32Little.rawValue)!
      ctx.draw(image, in: CGRect(x: 0, y: 0, width: width, height: height))
      CVPixelBufferUnlockBaseAddress(buffer, [])
      if !adaptor.append(buffer, withPresentationTime: CMTime(value: CMTimeValue(index), timescale: fps)) {
        fatalError("append failed: \(String(describing: writer.error))")
      }
      index += 1
      if index % 500 == 0 { print("video \(index)/\(files.count)") }
    }
  }
}

if let audioInput, let audioOutput {
  group.enter()
  audioInput.requestMediaDataWhenReady(on: DispatchQueue(label: "audio")) {
    while audioInput.isReadyForMoreMediaData {
      if let sample = audioOutput.copyNextSampleBuffer() {
        audioInput.append(sample)
      } else {
        audioInput.markAsFinished()
        group.leave()
        return
      }
    }
  }
}

group.wait()
let done = DispatchSemaphore(value: 0)
writer.finishWriting { done.signal() }
done.wait()
guard writer.status == .completed else { print("failed: \(String(describing: writer.error))"); exit(1) }
print("wrote \(outURL.path) (\(files.count) frames)")

import AVFoundation
import UIKit

enum FrameExtractor {
  // Saves JPEG stills at the given fractions of the video's length (0.0-1.0), scaled so the longest side is at
  // most `maxSize` pixels. `exact` takes the exact frame at each moment (slower) instead of the nearest keyframe,
  // so stills close together aren't repeats. Returns the video's length and the stills, like the Android module.
  static func extract(input: URL, outputDir: URL, fractions: [Double], maxSize: Int, exact: Bool) async throws -> [String: Any] {
    let asset = AVURLAsset(url: input)
    let duration = try await asset.load(.duration)
    let seconds = CMTimeGetSeconds(duration)
    guard seconds.isFinite, seconds > 0 else {
      return ["durationMs": 0, "frames": [[String: Any]]()]
    }
    let durationMs = Int(seconds * 1000)
    try FileManager.default.createDirectory(at: outputDir, withIntermediateDirectories: true)

    let generator = AVAssetImageGenerator(asset: asset)
    generator.appliesPreferredTrackTransform = true  // upright, as the video is shown
    generator.maximumSize = CGSize(width: maxSize, height: maxSize)
    if exact {
      generator.requestedTimeToleranceBefore = .zero
      generator.requestedTimeToleranceAfter = .zero
    }

    let stamp = Int(Date().timeIntervalSince1970 * 1000)
    var frames: [[String: Any]] = []
    for (i, fraction) in fractions.enumerated() {
      let timeMs = min(Int(Double(durationMs) * min(max(fraction, 0), 1)), max(durationMs - 1, 0))
      let time = CMTime(value: CMTimeValue(timeMs), timescale: 1000)
      guard let still = try? await generator.image(at: time) else { continue }
      guard let jpeg = UIImage(cgImage: still.image).jpegData(compressionQuality: 0.82) else { continue }
      let file = outputDir.appendingPathComponent("frame-\(stamp)-\(i).jpg")
      do {
        try jpeg.write(to: file)
      } catch {
        continue
      }
      frames.append(["uri": file.absoluteString, "timeMs": timeMs])
    }
    return ["durationMs": durationMs, "frames": frames]
  }
}

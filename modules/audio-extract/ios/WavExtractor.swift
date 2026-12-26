import AVFoundation
import ExpoModulesCore

enum WavExtractor {
  static let targetRate = 16_000

  struct Result {
    let durationMs: Int
    let sourceSampleRate: Int
    let sourceChannels: Int
  }

  // Reads the first sound track, converted by AVFoundation to 16 kHz mono 16-bit samples, at most `maxSeconds`.
  static func extract(input: URL, output: URL, maxSeconds: Double) async throws -> Result {
    let asset = AVURLAsset(url: input)
    let tracks = try await asset.loadTracks(withMediaType: .audio)
    guard let track = tracks.first else {
      // The app looks for "no audio track" in the message.
      throw Exception(name: "NoAudioTrack", description: "This video has no audio track.")
    }

    var sourceRate = 0
    var sourceChannels = 0
    let formats = try await track.load(.formatDescriptions)
    if let format = formats.first, let basic = CMAudioFormatDescriptionGetStreamBasicDescription(format)?.pointee {
      sourceRate = Int(basic.mSampleRate)
      sourceChannels = Int(basic.mChannelsPerFrame)
    }

    let duration = try await asset.load(.duration)
    let seconds = CMTimeGetSeconds(duration)
    let reader = try AVAssetReader(asset: asset)
    if seconds.isFinite && seconds > maxSeconds {
      reader.timeRange = CMTimeRange(start: .zero, duration: CMTime(seconds: maxSeconds, preferredTimescale: 600))
    }
    let settings: [String: Any] = [
      AVFormatIDKey: kAudioFormatLinearPCM,
      AVSampleRateKey: targetRate,
      AVNumberOfChannelsKey: 1,
      AVLinearPCMBitDepthKey: 16,
      AVLinearPCMIsFloatKey: false,
      AVLinearPCMIsBigEndianKey: false,
      AVLinearPCMIsNonInterleaved: false,
    ]
    let trackOutput = AVAssetReaderAudioMixOutput(audioTracks: [track], audioSettings: settings)
    trackOutput.alwaysCopiesSampleData = false
    guard reader.canAdd(trackOutput) else {
      throw Exception(name: "AudioReadFailed", description: "Couldn't read the video's audio.")
    }
    reader.add(trackOutput)

    let files = FileManager.default
    if files.fileExists(atPath: output.path) {
      try files.removeItem(at: output)
    }
    try files.createDirectory(at: output.deletingLastPathComponent(), withIntermediateDirectories: true)
    guard files.createFile(atPath: output.path, contents: wavHeader(dataBytes: 0)) else {
      throw Exception(name: "AudioWriteFailed", description: "Couldn't save the video's audio.")
    }
    let handle = try FileHandle(forWritingTo: output)
    defer { try? handle.close() }
    _ = try handle.seekToEnd()

    guard reader.startReading() else {
      throw reader.error ?? (Exception(name: "AudioReadFailed", description: "Couldn't read the video's audio.") as Error)
    }
    var dataBytes = 0
    while let sample = trackOutput.copyNextSampleBuffer() {
      guard let block = CMSampleBufferGetDataBuffer(sample) else { continue }
      let length = CMBlockBufferGetDataLength(block)
      if length == 0 { continue }
      var chunk = Data(count: length)
      let status = chunk.withUnsafeMutableBytes { bytes -> OSStatus in
        guard let base = bytes.baseAddress else { return -1 }
        return CMBlockBufferCopyDataBytes(block, atOffset: 0, dataLength: length, destination: base)
      }
      if status != noErr { continue }
      try handle.write(contentsOf: chunk)
      dataBytes += length
    }
    if reader.status == .failed {
      throw reader.error ?? (Exception(name: "AudioReadFailed", description: "Couldn't read the video's audio.") as Error)
    }
    try handle.seek(toOffset: 0)
    try handle.write(contentsOf: wavHeader(dataBytes: dataBytes))

    let durationMs = Int(Double(dataBytes) / 2.0 / Double(targetRate) * 1000.0)
    return Result(durationMs: durationMs, sourceSampleRate: sourceRate, sourceChannels: sourceChannels)
  }

  // The 44-byte header of a 16 kHz mono 16-bit PCM WAV file.
  static func wavHeader(dataBytes: Int) -> Data {
    var data = Data()
    func text(_ s: String) { data.append(contentsOf: Array(s.utf8)) }
    func u32(_ v: UInt32) { withUnsafeBytes(of: v.littleEndian) { data.append(contentsOf: $0) } }
    func u16(_ v: UInt16) { withUnsafeBytes(of: v.littleEndian) { data.append(contentsOf: $0) } }
    let rate = UInt32(targetRate)
    text("RIFF")
    u32(UInt32(36 + dataBytes))
    text("WAVE")
    text("fmt ")
    u32(16)  // size of the format chunk
    u16(1)  // PCM
    u16(1)  // mono
    u32(rate)
    u32(rate * 2)  // bytes per second
    u16(2)  // bytes per sample
    u16(16)  // bits per sample
    text("data")
    u32(UInt32(dataBytes))
    return data
  }
}

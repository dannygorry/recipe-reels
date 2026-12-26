import ExpoModulesCore

// The same functions as the Android module, so the app's code is shared (see ../index.ts).
public class AudioExtractModule: Module {
  public func definition() -> ModuleDefinition {
    Name("AudioExtract")

    // Decodes the sound of a video and writes it as 16 kHz mono 16-bit PCM WAV, which the iPhone's speech
    // recognizer reads.
    AsyncFunction("extractWavAsync") { (inputUri: String, outputUri: String, maxSeconds: Double) async throws -> [String: Any] in
      let output = fileURL(outputUri)
      let result = try await WavExtractor.extract(input: fileURL(inputUri), output: output, maxSeconds: maxSeconds)
      return [
        "uri": output.absoluteString,
        "durationMs": result.durationMs,
        "sourceSampleRate": result.sourceSampleRate,
        "sourceChannels": result.sourceChannels,
      ]
    }

    // Saves JPEG stills spread through the video, so one can be used as the recipe's photo.
    AsyncFunction("extractFramesAsync") { (inputUri: String, outputDirUri: String, fractions: [Double], maxSize: Int) async throws -> [String: Any] in
      try await FrameExtractor.extract(
        input: fileURL(inputUri), outputDir: fileURL(outputDirUri), fractions: fractions, maxSize: maxSize, exact: false
      )
    }

    // The same, taking the exact frame at each moment: for frames close together, like one every second.
    AsyncFunction("extractExactFramesAsync") { (inputUri: String, outputDirUri: String, fractions: [Double], maxSize: Int) async throws -> [String: Any] in
      try await FrameExtractor.extract(
        input: fileURL(inputUri), outputDir: fileURL(outputDirUri), fractions: fractions, maxSize: maxSize, exact: true
      )
    }
  }
}

// "file:///..." or a plain path.
func fileURL(_ uri: String) -> URL {
  if uri.hasPrefix("file:"), let url = URL(string: uri) {
    return url
  }
  return URL(fileURLWithPath: uri)
}

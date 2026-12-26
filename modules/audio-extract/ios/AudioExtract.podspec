# The iPhone half of the app's small video module (see ../android for the Android half).
Pod::Spec.new do |s|
  s.name           = 'AudioExtract'
  s.version        = '1.0.0'
  s.summary        = 'Takes the sound and stills out of a video file'
  s.description    = 'Writes a video file\'s sound as 16 kHz mono WAV for speech recognition, and saves JPEG stills.'
  s.author         = ''
  s.homepage       = 'https://docs.expo.dev/modules/'
  s.license        = 'MIT'
  s.platforms      = { :ios => '16.4' }
  s.swift_version  = '5.9'
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'

  s.source_files = "**/*.swift"
  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES'
  }
end

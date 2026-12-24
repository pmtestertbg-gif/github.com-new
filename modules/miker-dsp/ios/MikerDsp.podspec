Pod::Spec.new do |s|
  s.name           = 'MikerDsp'
  s.version        = '1.0.0'
  s.summary        = 'Korektor 10-pasmowy, wizualizacja i płynne przejścia dla Miker Player'
  s.description    = s.summary
  s.license        = 'MIT'
  s.author         = 'PM MIKER STUDIO'
  s.homepage       = 'https://github.com/'
  s.platforms      = { :ios => '16.4' }
  s.swift_version  = '5.9'
  s.source         = { git: '' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.frameworks     = 'AVFoundation', 'AudioToolbox', 'MediaToolbox'
  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES' }
  s.source_files   = '*.{h,c,m,swift}'
end

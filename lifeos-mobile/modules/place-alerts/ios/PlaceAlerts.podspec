Pod::Spec.new do |s|
  s.name           = 'PlaceAlerts'
  s.version        = '1.0.0'
  s.summary        = 'Notifications the iPhone shows by itself when you get to or leave a place'
  s.description    = s.summary
  s.license        = 'MIT'
  s.author         = 'LifeOS'
  s.homepage       = 'https://github.com/shafkatsaruwar/lifeos'
  s.platforms      = { :ios => '15.1' }
  s.swift_version  = '5.9'
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'
  s.frameworks = 'CoreLocation', 'UserNotifications'

  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES' }
  s.source_files = '**/*.swift'
end

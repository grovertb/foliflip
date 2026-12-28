Pod::Spec.new do |s|
  s.name             = 'foliflip_pdf'
  s.version          = '0.1.0'
  s.summary          = 'Opens a PDF in the page-flip viewer foliflip.'
  s.homepage         = 'https://github.com/grovertb/foliflip'
  s.license          = { :type => 'MIT', :file => '../LICENSE' }
  s.author           = 'foliflip contributors'
  s.source           = { :path => '.' }
  s.source_files     = 'foliflip_pdf/Sources/foliflip_pdf/**/*.swift'
  s.resource_bundles = { 'foliflip_pdf_privacy' => ['foliflip_pdf/Sources/foliflip_pdf/PrivacyInfo.xcprivacy'] }
  s.dependency 'Flutter'
  s.platform = :ios, '13.0'

  # Flutter.framework does not contain a i386 slice.
  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES', 'EXCLUDED_ARCHS[sdk=iphonesimulator*]' => 'i386' }
  s.swift_version = '5.0'
end

require "json"

package = JSON.parse(File.read(File.join(__dir__, "package.json")))

Pod::Spec.new do |s|
  s.name         = "FoliflipPdf"
  s.version      = package["version"]
  s.summary      = package["description"]
  s.homepage     = package["homepage"]
  s.license      = package["license"]
  s.author       = package["author"]
  s.source       = { :git => "https://github.com/grovertb/foliflip.git", :tag => "@foliflip/react-native-pdf@#{s.version}" }
  s.platforms    = { :ios => min_ios_version_supported }
  s.source_files = "ios/**/*.{h,m,mm}"
  s.frameworks   = "PDFKit", "UIKit"

  install_modules_dependencies(s)
end

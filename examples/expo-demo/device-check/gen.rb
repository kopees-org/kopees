require 'xcodeproj'
p = Xcodeproj::Project.new('DeviceCheck.xcodeproj')
t = p.new_target(:ui_test_bundle, 'DeviceCheck', :ios, '17.0')
t.add_file_references([p.new_file('DeviceCheck.swift')])
t.build_configurations.each { |c| c.build_settings.merge!('GENERATE_INFOPLIST_FILE' => 'YES', 'PRODUCT_BUNDLE_IDENTIFIER' => 'com.kopees.devicecheck', 'SWIFT_VERSION' => '5.0', 'CODE_SIGNING_ALLOWED' => 'NO', 'INFOPLIST_KEY_NSAppTransportSecurity' => '') }
p.save
s = Xcodeproj::XCScheme.new; s.add_test_target(t); s.save_as(p.path, 'DeviceCheck')

// swift-tools-version: 5.9

import PackageDescription

let package = Package(
    name: "foliflip_pdf",
    platforms: [
        .iOS("13.0")
    ],
    products: [
        .library(name: "foliflip-pdf", targets: ["foliflip_pdf"])
    ],
    dependencies: [
        .package(name: "FlutterFramework", path: "../FlutterFramework")
    ],
    targets: [
        .target(
            name: "foliflip_pdf",
            dependencies: [
                .product(name: "FlutterFramework", package: "FlutterFramework")
            ],
            resources: [
                .process("PrivacyInfo.xcprivacy")
            ]
        )
    ]
)

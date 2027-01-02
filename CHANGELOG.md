# Changelog

## [4.4.3](https://github.com/webdriverio/mcp/compare/v4.4.2...v4.4.3) (2027-01-02)

### Features

* **snapshot:** add fileOnly option and dispose agent sessions on close ([#184](https://github.com/webdriverio/mcp/issues/184)) ([f1721a7](https://github.com/webdriverio/mcp/commit/f1721a727fa3270299e63589f416772a39635f71))

## [4.4.2](https://github.com/webdriverio/mcp/compare/v4.4.1...v4.4.2) (2027-01-01)

### Bug Fixes

* **local-appium:** pass browserName and disable auto-detach for mobile browsers ([#252](https://github.com/webdriverio/mcp/issues/252)) ([5b039f4](https://github.com/webdriverio/mcp/commit/5b039f4fe33fb2e318053ae118870fe92c58011d))
* **resources:** keep cloud access keys out of tool and resource output ([#267](https://github.com/webdriverio/mcp/issues/267)) ([581c2bc](https://github.com/webdriverio/mcp/commit/581c2bcff5b5552b65658fab491630d74a8a5a8a))
* **tools:** keep WebdriverIO's default drag duration in drag_and_drop ([#262](https://github.com/webdriverio/mcp/issues/262)) ([825971e](https://github.com/webdriverio/mcp/commit/825971e1c8d2cc126e0080daa9fe56210a0d9b5b))

## [4.4.1](https://github.com/webdriverio/mcp/compare/v4.4.0...v4.4.1) (2026-12-26)

### Bug Fixes

* **release:** build after the version bump so lib/ reports the published version ([#260](https://github.com/webdriverio/mcp/issues/260)) ([cbc9b6f](https://github.com/webdriverio/mcp/commit/cbc9b6f0ed9bb8167dcf6250d6ecb2154ce2c945))

## [4.4.0](https://github.com/webdriverio/mcp/compare/v4.3.0...v4.4.0) (2026-12-26)

### Features

* migrate to MCP SDK v2 and negotiate MCP 2026-07-28 ([#251](https://github.com/webdriverio/mcp/issues/251)) ([02115e0](https://github.com/webdriverio/mcp/commit/02115e0cc6d01a0e9286daf67cbce19598936158)), closes [#231](https://github.com/webdriverio/mcp/issues/231) [#231](https://github.com/webdriverio/mcp/issues/231)
* steer agents to the docs via server instructions and a query_docs absence guard ([#257](https://github.com/webdriverio/mcp/issues/257)) ([7fbbb80](https://github.com/webdriverio/mcp/commit/7fbbb80d3f9327c9a0da359fe6d96d3561810995))

### Bug Fixes

* cut agent friction in find, hints, headed start and script output ([#250](https://github.com/webdriverio/mcp/issues/250)) ([a500209](https://github.com/webdriverio/mcp/commit/a5002094b8b1d3d8658540415200787660661762))
* record execute_script as it ran and type secrets from env vars ([#249](https://github.com/webdriverio/mcp/issues/249)) ([e8b3319](https://github.com/webdriverio/mcp/commit/e8b33191a713d8c7bf5f2a7ee27cec19c441378b))

## [4.3.0](https://github.com/webdriverio/mcp/compare/v4.2.0...v4.3.0) (2026-12-02)

### Features

* add save_code tool to write generated session code to a file ([9c0dd21](https://github.com/webdriverio/mcp/commit/9c0dd2155201539bd97e71db3f6e312a78c0bb44)), closes [#206](https://github.com/webdriverio/mcp/issues/206)
* gate tool listing by default, add --all-tools ([#240](https://github.com/webdriverio/mcp/issues/240)) ([0fdde0c](https://github.com/webdriverio/mcp/commit/0fdde0c0ac92627c5c0822cd7b9e27239f67a7e0))
* list every tool for tool-search clients and map tool families in instructions ([32489f4](https://github.com/webdriverio/mcp/commit/32489f44d0fcb884037d95e5946e5af1bbd5bae5)), closes [#203](https://github.com/webdriverio/mcp/issues/203) [#204](https://github.com/webdriverio/mcp/issues/204)
* log the connecting MCP client at the handshake ([116543d](https://github.com/webdriverio/mcp/commit/116543d95afd1d83d8097d8e62c39d0456254d07))

### Bug Fixes

* abandon agent actions that time out ([23af591](https://github.com/webdriverio/mcp/commit/23af5916eaabedb4bcd042de880d624747aaf3f5)), closes [#201](https://github.com/webdriverio/mcp/issues/201)
* **client-info:** strip line and paragraph separators from client name ([2cf0895](https://github.com/webdriverio/mcp/commit/2cf08951bf27b786fc937938c2eed9e5408375eb))
* **deps:** move pnpm overrides to pnpm-workspace.yaml and refresh lockfile for alerts ([#235](https://github.com/webdriverio/mcp/issues/235)) ([95a2811](https://github.com/webdriverio/mcp/commit/95a281185899f891b63d3175f91b20d023fe8265))
* **http:** listen on loopback only unless --host is given ([67f15be](https://github.com/webdriverio/mcp/commit/67f15be383a2d7bd56cbe1c9c7861fcddc119fa5))
* **recording:** drop tool-side tab index lookup and scope test cleanup ([bb44924](https://github.com/webdriverio/mcp/commit/bb449243697d1a55b7d31c6b816d83d61e002099))
* **recording:** preserve handle replay for attach_session and handle precedence in switch_tab ([4985159](https://github.com/webdriverio/mcp/commit/4985159dd0cfc80b58c92c0d02a0a7bc0a6f62d0))
* **recording:** record and generate code for switch_context, rotate_device, hide_keyboard, switch_tab and emulate_device ([cbb9783](https://github.com/webdriverio/mcp/commit/cbb9783a559bc3a633faef0b62d9304dbfd63e7b))
* **recording:** record tab index for handle-based switch_tab replay and test server registrations ([fdf3bb6](https://github.com/webdriverio/mcp/commit/fdf3bb6058fd10c4ef213bce5b408993b42c0ec7))
* show the real listen address in the HTTP banner and ask for client name in issue forms ([7250c87](https://github.com/webdriverio/mcp/commit/7250c87a699d0f69b2aa8a54e2c34a252afa72cd))
* stop data: popups from wedging get_tabs, switch_tab and snapshot ([#233](https://github.com/webdriverio/mcp/issues/233)) ([a99e82a](https://github.com/webdriverio/mcp/commit/a99e82a6ffbacf5456aa05bd561ee3a362dd056a))
* trim start_session descriptions to cut its tools/list payload ([#230](https://github.com/webdriverio/mcp/issues/230)) ([642a5eb](https://github.com/webdriverio/mcp/commit/642a5ebbab2dfd5cb672b41862fbdfdfad08eb76)), closes [#205](https://github.com/webdriverio/mcp/issues/205)

## [4.2.0](https://github.com/webdriverio/mcp/compare/v4.1.0...v4.2.0) (2026-11-24)

### Features

* collect elements via @wdio/elements and deprecate the local accessibility tree ([a457933](https://github.com/webdriverio/mcp/commit/a457933bf8dcd5b317baad578582f2c0120bec69))
* deprecate ./snapshot, ./trace and wdio-show-trace ahead of v5 ([cb33cf5](https://github.com/webdriverio/mcp/commit/cb33cf5dccebc3d28ea2befbcdaf8acd2a3a7ff0))
* **elements:** return the snapshot tree with selectors from get_elements ([7156400](https://github.com/webdriverio/mcp/commit/7156400e44eda721ed6d51dfd9a57d7fa41a2b7d))
* route cookie tools through the session agent and record more steps ([16cfb9d](https://github.com/webdriverio/mcp/commit/16cfb9dd90ad09e9016f8cf2f3ad97966b41d39b))
* **trace:** trace remaining Appium mobile tools ([#191](https://github.com/webdriverio/mcp/issues/191)) ([cdb7607](https://github.com/webdriverio/mcp/commit/cdb7607b38c665defa8c5d33f7ecf2b37f3ae1d3)), closes [#190](https://github.com/webdriverio/mcp/issues/190)

### Bug Fixes

* **cloud:** BrowserStack mobile browser result marking, appium:app and browser caps, Sauce Labs marking errors ([#193](https://github.com/webdriverio/mcp/issues/193)) ([a10aa9c](https://github.com/webdriverio/mcp/commit/a10aa9cb118c46b6ebe8d7560bbdf9f4e5772c1e))
* **cookies:** read the whole cookie jar on BiDi sessions ([bfd8b2f](https://github.com/webdriverio/mcp/commit/bfd8b2fdbbb4252796ed2a8ac1d6f02acf340574))
* **electron:** end Electron sessions once and stop the app on close ([9cbb201](https://github.com/webdriverio/mcp/commit/9cbb2018803a943b9a4b5c2fd33508849b5ab9db))
* **elements:** steer truncated get_elements output to snapshot find ([0f52e60](https://github.com/webdriverio/mcp/commit/0f52e607007ddbc65e489d42ea4028364af3432a))
* **local-browser:** disable AutomationControlled only in headless Chrome/Edge ([#186](https://github.com/webdriverio/mcp/issues/186)) ([b62dff3](https://github.com/webdriverio/mcp/commit/b62dff31b816f1959ef9f57b97b0957e22c47652)), closes [#185](https://github.com/webdriverio/mcp/issues/185)
* **recording:** rewrite only the session-start declaration in generated code ([1157bca](https://github.com/webdriverio/mcp/commit/1157bcab722fea5adba44c73daab8c6f51424d73))
* treat BiDi as the default session protocol ([d853c23](https://github.com/webdriverio/mcp/commit/d853c23a1f152dbb698fe9e73c9af982e91c3e1b))

## [4.1.0](https://github.com/webdriverio/mcp/compare/v4.0.1...v4.1.0) (2026-10-30)

### Features

* fetch performance log entries in browser session logs resource ([#176](https://github.com/webdriverio/mcp/issues/176)) ([aec5074](https://github.com/webdriverio/mcp/commit/aec507486cddda3365bfab5a2ae724d503ef20e0))
* **session:** Support concurrent, routable sessions ([#177](https://github.com/webdriverio/mcp/issues/177)) ([1345a7d](https://github.com/webdriverio/mcp/commit/1345a7d18aa44e0ed2988d09fb2a17f54336b999)), closes [#170](https://github.com/webdriverio/mcp/issues/170) [#180](https://github.com/webdriverio/mcp/issues/180)

### Refactoring

* Fix chrome process and server fails, update webdriverio to v10.1.0 ([#181](https://github.com/webdriverio/mcp/issues/181)) ([3ab11dc](https://github.com/webdriverio/mcp/commit/3ab11dc569e4949f944fa09063b5ccf1b6172e9d))

## [4.0.1](https://github.com/webdriverio/mcp/compare/v4.0.0...v4.0.1) (2026-10-25)

### Bug Fixes

* require Node.js 22.23.4, 24.22.1 or 26.12.1 for the eMudhra intermediate CA compromise ([#173](https://github.com/webdriverio/mcp/issues/173)) ([0cc99e7](https://github.com/webdriverio/mcp/commit/0cc99e7af3551d973ca4fd7071128a0f82572091))

## [4.0.0](https://github.com/webdriverio/mcp/compare/v3.14.0...v4.0.0) (2026-10-08)

### Features

* drive browsers and apps through the typed session agent ([#157](https://github.com/webdriverio/mcp/issues/157)) ([b0ee38d](https://github.com/webdriverio/mcp/commit/b0ee38dd0c72c8e865b3d7b04d1ab7d87021bb29)), closes [webdriverio/webdriverio#15943](https://github.com/webdriverio/webdriverio/issues/15943)

### Bug Fixes

* fail fast and fix web-only gaps found in benchmark runs ([#159](https://github.com/webdriverio/mcp/issues/159)) ([7da0954](https://github.com/webdriverio/mcp/commit/7da0954a9b2a2d812e9013e420b530a96df7300c))

### Performance

* browser page model from @wdio/session, smaller tool list, close sessions on shutdown ([#155](https://github.com/webdriverio/mcp/issues/155)) ([6204d4f](https://github.com/webdriverio/mcp/commit/6204d4f17e4ec4cb7dc0ff712df5cb38e246b8cc))

## [3.14.0](https://github.com/webdriverio/mcp/compare/v3.13.0...v3.14.0) (2026-09-23)

### Features

* **docs:** Introduce query_docs tooling based on llms.txt on webdriver.io ([#152](https://github.com/webdriverio/mcp/issues/152)) ([541f55b](https://github.com/webdriverio/mcp/commit/541f55b12adfd86a6f0a605bd218a861a5acf018))
* **mock:** introduce browser mocking tool for mcp sessions ([#153](https://github.com/webdriverio/mcp/issues/153)) ([47d5937](https://github.com/webdriverio/mcp/commit/47d5937ada7c28637f080b591c814f48e3904cf2))

## [3.13.0](https://github.com/webdriverio/mcp/compare/v3.12.1...v3.13.0) (2026-09-15)

### Features

* **electron:** Add session-scoped API mocking tools ([#146](https://github.com/webdriverio/mcp/issues/146)) ([11bb1b5](https://github.com/webdriverio/mcp/commit/11bb1b560e72e6e93940a6f50cedafa4b82f32a1))

## [3.12.1](https://github.com/webdriverio/mcp/compare/v3.12.0...v3.12.1) (2026-09-12)

### Features

* Enhance automationName handling and add lowercase platform support in LocalAppiumProvider ([4b61fce](https://github.com/webdriverio/mcp/commit/4b61fcef2e9c6f77d47afdbd07778f2b8f3fa357))

## [3.12.0](https://github.com/webdriverio/mcp/compare/v3.11.1...v3.12.0) (2026-09-04)

### Features

* **platform:** Add electron support ([#140](https://github.com/webdriverio/mcp/issues/140)) ([322b426](https://github.com/webdriverio/mcp/commit/322b4268164092d21fa1ba3b0e4764a217e33b48))

## [3.11.1](https://github.com/webdriverio/mcp/compare/v3.11.0...v3.11.1) (2026-07-21)

### Bug Fixes

* **saucelabs:** preserve user sauce:options and omit empty tunnelName ([0608a15](https://github.com/webdriverio/mcp/commit/0608a15ea185e3383df15f8f6cbe9b7462e34818))
* **saucelabs:** reorder and reintroduce test for merging user sauce:options in mobile native app mode ([1324871](https://github.com/webdriverio/mcp/commit/1324871a0b68239d93db9e7338ea2d7a8a32d584))

## [3.11.0](https://github.com/webdriverio/mcp/compare/v3.10.1...v3.11.0) (2026-07-17)

### Features

* attach to existing WebDriver sessions ([e01a356](https://github.com/webdriverio/mcp/commit/e01a35636202da09285492ef6ffe1366e9a7866d))

### Refactoring

* separate existing session attachment ([792ea2d](https://github.com/webdriverio/mcp/commit/792ea2dac5eaaf52691e4472ef55db9e05ef3827))

## [3.10.1](https://github.com/webdriverio/mcp/compare/v3.10.0...v3.10.1) (2026-07-08)

### Features

* **digitalai:** support mobile browser sessions, fix doc parity gaps ([9580afd](https://github.com/webdriverio/mcp/commit/9580afd670ccb210f4dbd137cb7f11cd698daf1e))

### Bug Fixes

* **bin:** Add default command for `npx -y` startup ([f1807ad](https://github.com/webdriverio/mcp/commit/f1807ad604500b72314e58257f05da7452eff6f0))

## [3.10.0](https://github.com/webdriverio/mcp/compare/v3.9.0...v3.10.0) (2026-07-06)

### Features

* add external WebDriver provider ([2f83435](https://github.com/webdriverio/mcp/commit/2f83435da29fb51a560c12e2707abf7cd32043da))

## [3.9.0](https://github.com/webdriverio/mcp/compare/v3.8.0...v3.9.0) (2026-06-18)

## [3.8.0](https://github.com/webdriverio/mcp/compare/v3.7.0...v3.8.0) (2026-06-16)

### Features

* **providers:** add Digital.ai Testing cloud provider ([76e4542](https://github.com/webdriverio/mcp/commit/76e4542b8fde9084bcc468647e42680125df1af3))

## [3.7.0](https://github.com/webdriverio/mcp/compare/v3.6.0...v3.7.0) (2026-06-09)

### Features

* **logs:** Introduce new resource `wdio://session/current/logs` that returns crash and browser logs ([6a1e166](https://github.com/webdriverio/mcp/commit/6a1e166d1844bb0c472243908de80d4c4d94c0fe))
* **providers:** add TestingBot cloud provider ([c07886c](https://github.com/webdriverio/mcp/commit/c07886cdf8afae06bae86eaca0fcd9ab2eb33264))

### Bug Fixes

* **testingbot:** avoid "undefined" app ref when app_url is missing from list response ([df3c7c6](https://github.com/webdriverio/mcp/commit/df3c7c62c6192ffa30de2eade505034c1ad82ce8))
* **testingbot:** make tunnel-already-running detection case-insensitive ([dd11ec4](https://github.com/webdriverio/mcp/commit/dd11ec47ec34492dcd709d33bf860b354beb97bc))
* **testingbot:** scope stopTunnel to the session's handle, drop global killAsync fallback ([4358942](https://github.com/webdriverio/mcp/commit/435894264ff567f3d9a158924a6fa2e5dfd49dae))

## [3.6.0](https://github.com/webdriverio/mcp/compare/v3.5.1...v3.6.0) (2026-06-07)

### Features

* **lambdatest:** Integrate TestMU hub connection with tunnel, mirroring SauceLabs/BrowserStack ([e89b4ae](https://github.com/webdriverio/mcp/commit/e89b4ae42c77f6bf7f95bef9e61e9d3302b11fcb))
* **saucelabs:** Integrate SauceLabs as a cloud provider for WebdriverIO MCP sessions ([a53bbc0](https://github.com/webdriverio/mcp/commit/a53bbc010a7a348bd4ca82cbb60421e6bcf6214d))

### Bug Fixes

* **mobile:** Allow mobile browser sessions to start without appPath ([e20b041](https://github.com/webdriverio/mcp/commit/e20b0412fd8ed59bb253e5537dc92619288d9569))
* **os:** Compute platformName from os + osVersion for browser sessions in case of Testmu and SauceLabs providers ([f3d9404](https://github.com/webdriverio/mcp/commit/f3d940496da52b243848a88f867fbe46a60a542c))
* **region:** Make `region` property session-specific ([ae215b0](https://github.com/webdriverio/mcp/commit/ae215b0261281f26006abf5b5deb4f96c139e2d7))
* **testmu:** Address code review findings for appiumVersion, mobile status, credential deduplication ([0c994a8](https://github.com/webdriverio/mcp/commit/0c994a8e9c6fba3cece3d1235ec98150a0dd6172))
* Use correct ordering of tunnelName in session_start and explicitly include XCUITest with ios platform ([7eb84ec](https://github.com/webdriverio/mcp/commit/7eb84ec841a772adbc37e9aacbbd9b5f353f48c5))

### Refactoring

* **cloud:** Prepare LambdaTest support for cloud-providers ([6071e86](https://github.com/webdriverio/mcp/commit/6071e86445549df678744feed1b60ef8cbece1fa))
* **tunnel:** Use supported `saucelabs` module instead of deprecated npm package ([dfe8128](https://github.com/webdriverio/mcp/commit/dfe8128176f9c2503883412396b239edd6e5d797))

## [3.5.1](https://github.com/webdriverio/mcp/compare/v3.5.0...v3.5.1) (2026-05-25)

### Bug Fixes

* Use correct version resolution (like src/server.ts) in the tracing state ([a1cae64](https://github.com/webdriverio/mcp/commit/a1cae64ece408d5ddd6194f2d69774845f0da02c))

## [3.5.0](https://github.com/webdriverio/mcp/compare/v3.4.4...v3.5.0) (2026-05-19)

### Features

* **trace:** Add support for mobile trace recording ([1cbec6a](https://github.com/webdriverio/mcp/commit/1cbec6aa0029420f48db8e5e29ddc50f8b4431a4))
* **trace:** Vibium-compatible trace recording for browser sessions ([e6d0509](https://github.com/webdriverio/mcp/commit/e6d05099d75a387a8a3de3313c193e7848dd93f2))

### Bug Fixes

* **trace:** Ensure `finalizeTrace` handles browser argument ([10c0b25](https://github.com/webdriverio/mcp/commit/10c0b255657eb0981e4dcf1a5165eff758bebb97))
* **trace:** Manage trace sessions' lifecycle correctly ([2ad506f](https://github.com/webdriverio/mcp/commit/2ad506f21f3f6a38c7f9ec2922700e9e31aa160e))

### Refactoring

* **trace:** Remove `traceMethod` from tool mapping and related functionality ([a19c8a3](https://github.com/webdriverio/mcp/commit/a19c8a3b96d5366ebb833c290b5adaf050f88316))

## [3.4.4](https://github.com/webdriverio/mcp/compare/v3.4.3...v3.4.4) (2026-05-06)

## [3.4.3](https://github.com/webdriverio/mcp/compare/v3.4.2...v3.4.3) (2026-05-06)

### Bug Fixes

* **xmldom:** Fix type errors by importing XMLDocument, XMLElement, XMLNode from @xmldom/xmldom ([c11c204](https://github.com/webdriverio/mcp/commit/c11c20441f7ce9ec09c54d3b07cdc7dd8ef29b71))

## [3.4.2](https://github.com/webdriverio/mcp/compare/v3.4.1...v3.4.2) (2026-05-06)

## [3.4.1](https://github.com/webdriverio/mcp/compare/v3.4.0...v3.4.1) (2026-04-30)

### Refactoring

* Add annotation support for tools to enhance metadata usage ([c196da2](https://github.com/webdriverio/mcp/commit/c196da2c9c0c197fbe43196b721633e5a741ea3a))

## [3.4.0](https://github.com/webdriverio/mcp/compare/v3.3.0...v3.4.0) (2026-04-27)

### Features

* add switch_frame tool for iframe navigation ([ae867a5](https://github.com/webdriverio/mcp/commit/ae867a5988171289095b9591e0d3eea87ffe28a0))

### Bug Fixes

* Include `protocol` in appium configuration for local provider ([e1596df](https://github.com/webdriverio/mcp/commit/e1596df5a12ff8c89e486fb24983b5a9a6f94c15))

## [3.3.0](https://github.com/webdriverio/mcp/compare/v3.2.5...v3.3.0) (2026-04-23)

### Features

* Introduce StreamableHTTP transport at /mcp endpoint ([e00e34c](https://github.com/webdriverio/mcp/commit/e00e34c749a1ce55d5b93befd543bc6cf97164d3))
* Reintroduce tooling for a11y, app_state, contexts, cookies, tabs and screenshot querying ([80e8bfa](https://github.com/webdriverio/mcp/commit/80e8bfa081efc77c9ce0baab5cdd17a9a3db2cd8))

## [3.2.5](https://github.com/webdriverio/mcp/compare/v3.2.4...v3.2.5) (2026-04-18)

## [3.2.4](https://github.com/webdriverio/mcp/compare/v3.2.3...v3.2.4) (2026-04-09)

## [3.2.3](https://github.com/webdriverio/mcp/compare/v3.2.2...v3.2.3) (2026-04-06)

## [3.2.2](https://github.com/webdriverio/mcp/compare/v3.2.1...v3.2.2) (2026-04-01)

### Bug Fixes

* Account for `clickable` attribute in tag filter validation ([3918d22](https://github.com/webdriverio/mcp/commit/3918d22aa5eb9188dc7726246af0993653107374))

## [3.2.1](https://github.com/webdriverio/mcp/compare/v3.2.0...v3.2.1) (2026-04-01)

### Bug Fixes

* Add support for external BrowserStack Local tunnel handling and dynamic connection configurations ([ef016bd](https://github.com/webdriverio/mcp/commit/ef016bd05b680a3009f01c6a60efcb09347ff9c6))

## [3.2.0](https://github.com/webdriverio/mcp/compare/v3.1.1...v3.2.0) (2026-04-01)

### Features

* Integrate auto-start BrowserStack Local tunnel on session start & management ([5827a99](https://github.com/webdriverio/mcp/commit/5827a99a57d621375d25d13fec1e9608ad5f8486))

### Bug Fixes

* Handle existing BrowserStack tunnel gracefully in `start` method ([0084513](https://github.com/webdriverio/mcp/commit/00845133beff9a32c2c5f9c047cbc0bcfbfae5bb))

## [3.1.1](https://github.com/webdriverio/mcp/compare/v3.1.0...v3.1.1) (2026-03-30)

### Bug Fixes

* Add `.js` extensions to type imports for ESM compatibility ([0dbc8b4](https://github.com/webdriverio/mcp/commit/0dbc8b4bc96f6d4631a98c0ed6c9f859fa0d35a2))

## [3.1.0](https://github.com/webdriverio/mcp/compare/v3.0.0...v3.1.0) (2026-03-30)

### Features

* Add BrowserStack Local binary resource with supporting and enhance session handling ([447e266](https://github.com/webdriverio/mcp/commit/447e266dbbecbea73c4aaecac446c0b55d981404))
* Introduce BrowserStack provider and tools ([2904997](https://github.com/webdriverio/mcp/commit/2904997e88432c779fa65aad0aa868e39c378b52))

## [3.0.0](https://github.com/webdriverio/mcp/compare/v2.5.3...v3.0.0) (2026-03-30)

### ⚠ BREAKING CHANGES

* Consolidated session management tooling into 1 single tool.
* Deleted tools: `get_visible_element`, `get_accessibility_tree`, `get_cookie`, `get_tabs`, `get_app_state`, etc. The READ tooling is mainly resources going forward.

### Features

* Initial commit for v3.0.0 ([37831d1](https://github.com/webdriverio/mcp/commit/37831d180d564cb0664d39dfaced928144f5a0da))
* Re-add `get_elements` tool for retrieving interactable page elements ([e0d94c7](https://github.com/webdriverio/mcp/commit/e0d94c7737ef2520660158d2287e12f6d75bea9f))

### Bug Fixes

* Address issues with session management and code generation of new session tool ([9864253](https://github.com/webdriverio/mcp/commit/98642537a76bf0d4cd503ab7226ccae41ea7438e))
* Remove ResourceTemplate usage and simplify resource handlers ([59f83a5](https://github.com/webdriverio/mcp/commit/59f83a539794601af3863f3a289a0a80f8a1e2bb))
* Use `z.coerce` to correctly manage booleans with OpenCode and Codex ([ff37196](https://github.com/webdriverio/mcp/commit/ff371966108fc2cff011be22fd571dc6d45be51b))

### Refactoring

* Refine session lifecycle handling and simplify logic ([4a301fe](https://github.com/webdriverio/mcp/commit/4a301feea864474b9d2be8996763f9bb1c0ee934))
* Separate MCP resources from tools ([e1be10f](https://github.com/webdriverio/mcp/commit/e1be10fbd2a629b388c8e8aa3162dd1b53cb1e16))

## [2.5.3](https://github.com/webdriverio/mcp/compare/v2.5.2...v2.5.3) (2026-03-20)

### Bug Fixes

* Add authentication step for MCP Registry publishing ([610e364](https://github.com/webdriverio/mcp/commit/610e36476e2c6c057deea0befdc15cae66f2fdcf))
* Change mcp-publisher installation method ([94d1d11](https://github.com/webdriverio/mcp/commit/94d1d11cddf6dcc47c0781a419d4869d3fa7f8cc))

## [2.5.2](https://github.com/webdriverio/mcp/compare/v2.5.1...v2.5.2) (2026-03-20)

### Features

* Add `launch_chrome` tool for launching Chrome with remote debugging ([eab139c](https://github.com/webdriverio/mcp/commit/eab139cc22c5e0c0956a154469f6c64adb0782d4))

## [2.5.1](https://github.com/webdriverio/mcp/compare/v2.5.0...v2.5.1) (2026-03-20)

## [2.5.0](https://github.com/webdriverio/mcp/compare/v2.4.1...v2.5.0) (2026-03-18)

### Bug Fixes

* Use correct abstraction for attach_browser, start_app_session, start_browser tools ([9cebdbd](https://github.com/webdriverio/mcp/commit/9cebdbd81237c89cc1dd03f88f05dc0b07df460b))

### Refactoring

* Mark tool errors with `isError` flag for consistent error detection and handling throughout the codebase ([186a03a](https://github.com/webdriverio/mcp/commit/186a03a21ce539101f228e0de1e3456854bbcd14))
* Separate session steps (in JSON) and code generation (in JS) in Resources ([ad7ff03](https://github.com/webdriverio/mcp/commit/ad7ff0318ada815720d07e424b1409033007fee3))

## [2.4.1](https://github.com/webdriverio/mcp/compare/v2.4.0...v2.4.1) (2026-03-17)

### Features

* implement session step recording, history lifecycle, and WebdriverIO code generation ([6c41763](https://github.com/webdriverio/mcp/commit/6c417632fe05414659119e8531bab7394d81318d))

### Bug Fixes

* Use browser.$() for element instead of $() ([630201b](https://github.com/webdriverio/mcp/commit/630201b140b3f6d399ef452796c3a71feca8011a))

## [2.4.0](https://github.com/webdriverio/mcp/compare/v2.3.1...v2.4.0) (2026-03-17)

### Features

* add attach_browser tool for CDP port connection ([5ad9923](https://github.com/webdriverio/mcp/commit/5ad9923785ba1c1399a1eab730466ec758be3b0d))
* add emulate_device tool with BiDi guard and restore support ([49e8b77](https://github.com/webdriverio/mcp/commit/49e8b770f1682a85968ce4f4e5a332566e8a3321))
* add userDataDir param to attach_browser (default: /tmp/chrome-debug) ([7204dd0](https://github.com/webdriverio/mcp/commit/7204dd0b77798241fd19a2f4cc31a0565767b6d0))

## [2.3.1](https://github.com/webdriverio/mcp/compare/v2.3.0...v2.3.1) (2026-03-12)

### Features

* Default browser tool to headless mode and improve script usage guidance ([4ba256b](https://github.com/webdriverio/mcp/commit/4ba256ba7c4a607fa1f3202ccae7f470d82107d1))

## [2.3.0](https://github.com/webdriverio/mcp/compare/v2.2.1...v2.3.0) (2026-02-24)

### Features

* allow custom appium capabilities in start_app_session ([5d8f91e](https://github.com/webdriverio/mcp/commit/5d8f91e26e7969853b056bbf0862d2a527139d91))
* allow start_browser custom capabilities ([8f10b60](https://github.com/webdriverio/mcp/commit/8f10b6016ef59e6ce40286408eb996479f42bdac))
* Enhance browser snapshot scripts with predefined selectors and removed noisy properties ([fd38790](https://github.com/webdriverio/mcp/commit/fd387908320f3d776c4122e69906d256c883b375))

## [2.2.1](https://github.com/webdriverio/mcp/compare/v2.2.0...v2.2.1) (2026-02-08)

### Bug Fixes

* Improve XML node comparison logic for cross-traversal compatibility ([11e8291](https://github.com/webdriverio/mcp/commit/11e8291e97ba84a9a835d47012f4dfb3f232a586))

## [2.2.0](https://github.com/webdriverio/mcp/compare/v2.1.0...v2.2.0) (2026-02-05)

### Features

* Add `snapshot` subpath export and include lightweight element utilities ([e6afa09](https://github.com/webdriverio/mcp/commit/e6afa09868bb663e969afbb719e466620b8b6010))
* Add browser accessibility tree support and improve element handling ([97a4a0f](https://github.com/webdriverio/mcp/commit/97a4a0fb886a91f02e901acc5d671b6a89e1ab9a))
* Rework mobile locator generation ([7e290e1](https://github.com/webdriverio/mcp/commit/7e290e11ba9155c17eaf1ad1dcbed0c68c8c101a))

### Refactoring

* Modularize and clean up locator generation and XML parsing components ([e09e9aa](https://github.com/webdriverio/mcp/commit/e09e9aaeb9037784610c5df1395f0889bdae3127))

## [2.1.0](https://github.com/webdriverio/mcp/compare/v2.0.0...v2.1.0) (2026-01-27)

### Performance

* Use uniform field structures for TOON tabular format across tools and scripts ([1b70736](https://github.com/webdriverio/mcp/commit/1b70736305a00d62afd4547d81d3116144c8822e))

## [2.0.0](https://github.com/webdriverio/mcp/compare/v1.6.1...v2.0.0) (2026-01-23)

### ⚠ BREAKING CHANGES

* Removed deprecated tools (`find_element`, `getElementText`, `longPress`, `isDisplayed`, `clickViaText`, etc.) and unused utilities (`mobile-selectors`, `get_orientation`, `lock_device`, etc.).

### Features

* Add `execute_script` tool for running browser JavaScript and Appium mobile commands ([ade4484](https://github.com/webdriverio/mcp/commit/ade448441f67fdbaba3152f35508669503c6e42c))
* Add `navigationUrl` support to `startBrowserTool` and default dimensions ([bae7ca7](https://github.com/webdriverio/mcp/commit/bae7ca7362cbf5e1432a009496aa02aa389a807e))
* Add `newCommandTimeout` support to session configuration ([ce09399](https://github.com/webdriverio/mcp/commit/ce093996b47d581ebeda47f888693ee7607f1812))
* Simplify tools and consolidate functionality ([ae66bc4](https://github.com/webdriverio/mcp/commit/ae66bc48534f8a8b497554084431508d1d2b396f))

### Refactoring

* Rename scripts for clarity and update imports ([adaa015](https://github.com/webdriverio/mcp/commit/adaa015c8f174fbdb4c1cb918cc171dfd86295e9))
* Simplify `cookies.tool` handling and update object structures ([80291ec](https://github.com/webdriverio/mcp/commit/80291ecddf7327fa561afa9d840a08bd6341677f))

## [1.6.1](https://github.com/webdriverio/mcp/compare/v1.6.0...v1.6.1) (2026-01-22)

### Performance

* Add image processing for screenshots with `sharp` ([e396b0a](https://github.com/webdriverio/mcp/commit/e396b0acf05bacad894c9e44e7e3cf8af61524a8))

## [1.6.0](https://github.com/webdriverio/mcp/compare/v1.5.1...v1.6.0) (2026-01-22)

### Features

* Add pagination support to `get-visible-elements` and `get-accessibility-tree` ([90517e0](https://github.com/webdriverio/mcp/commit/90517e0d79ab79423ed38ab62eb96316788555bc))

### Performance

* Clean up mobile selectors and introduce `includeBounds` options, decrease token size ([187e84b](https://github.com/webdriverio/mcp/commit/187e84b))

## [1.5.1](https://github.com/webdriverio/mcp/compare/1.5.0...1.5.1) (2026-01-20)

### Refactoring

* Replace tool argument exports with unified tool
  definitions ([93a0f4e](https://github.com/webdriverio/mcp/commit/93a0f4e))

# [1.5.0](https://github.com/webdriverio/mcp/compare/1.4.1...1.5.0) (2026-01-20)

### Features

* Add utility for cleaning objects and enhance element visibility
  tool ([c85de0a](https://github.com/webdriverio/mcp/commit/c85de0a9a2a34edd0295c2ee6ddcaed4c54932e0))

## [1.4.1](https://github.com/webdriverio/mcp/compare/1.4.0...1.4.1) (2026-01-07)

### Bug Fixes

* Fix release pipeline ([570f2ee](https://github.com/webdriverio/mcp/commit/570f2ee7ca3eeb58684efdd26db1e70e4ce98e09))
* Remove pnpm version from release
  workflow ([2344fe6](https://github.com/webdriverio/mcp/commit/2344fe6e2c61f1dff2f7196bdcda60d45afc55b7))
* Use correct project naming for
  package.json ([0a79f1f](https://github.com/webdriverio/mcp/commit/0a79f1f715ed076a3d7855c5be87bb7297119251))

### Features

* Add ESLint, TypeScript checking, and Husky for linting; update
  dependencies ([30ccbc5](https://github.com/webdriverio/mcp/commit/30ccbc5ff2615200cd77cd49db4b087abaa61c4a))
* Add GitHub Actions for manual npm publishing, update naming, and improve
  documentation ([6f54819](https://github.com/webdriverio/mcp/commit/6f54819ee90124bbe6a08b0e9a9d1c812e6ce2a1))
* Migrate to pnpm instead of
  npm/shrinkwrap ([b402fc0](https://github.com/webdriverio/mcp/commit/b402fc058207c7ea32b85e2991683e9c66e89ec7))

# [1.4.0](https://github.com/webdriverio/mcp/compare/1.3.0...1.4.0) (2025-12-18)

### Features

* Simplify session management and enhance Appium state
  control ([5ff2efc](https://github.com/webdriverio/mcp/commit/5ff2efc948d7b924ecb4f8752dad8d5283e6945c))

# [1.3.0](https://github.com/webdriverio/mcp/compare/1.2.1...1.3.0) (2025-12-17)

### Features

* Add support for iOS real device testing with UDID
  configuration ([f3a576b](https://github.com/webdriverio/mcp/commit/f3a576bab812b01ea845c55a2ae7028fd25bb6ca))

## [1.2.1](https://github.com/webdriverio/mcp/compare/1.2.0...1.2.1) (2025-12-01)

### Documentation

* Update README and CLAUDE.md for element detection
  enhancements ([c974bce](https://github.com/webdriverio/mcp/commit/c974bce))

### Refactoring

* Improve locator generation for mobile platforms inspired by
  `appium-mcp` ([a9d76d1](https://github.com/webdriverio/mcp/commit/a9d76d1))
* Enhance Appium session options with auto-permission and alert
  handling ([61bb55a](https://github.com/webdriverio/mcp/commit/61bb55a))

# [1.2.0](https://github.com/webdriverio/mcp/compare/1.1.0...1.2.0) (2025-11-20)

### Features

* Add mobile app automation support with Appium
  integration ([7ffbfef](https://github.com/webdriverio/mcp/commit/7ffbfef53cf65950bda0d45223e48713ff4d355c))

# [1.1.0](https://github.com/webdriverio/mcp/compare/1.0.3...1.1.0) (2025-11-18)

### Features

* Add cookie management and accessibility tree
  tools ([2068c8e](https://github.com/webdriverio/mcp/commit/2068c8e04be0c06284e6e3802e9b30254a6b5647))

### Refactoring

* Replace `null` with `undefined` for optional properties and include all elements regardless of viewport
  status ([2b3c7c7](https://github.com/webdriverio/mcp/commit/2b3c7c7))

### Chores

* Adding CLAUDE.md ([f2f075f](https://github.com/webdriverio/mcp/commit/f2f075f))

## [1.0.3](https://github.com/webdriverio/mcp/compare/1.0.2...1.0.3) (2025-08-15)

### Chores

* Update package metadata and enhance element interaction
  behavior ([bf821ca](https://github.com/webdriverio/mcp/commit/bf821ca))

## [1.0.2](https://github.com/webdriverio/mcp/compare/d69476c916f9d2ecacedfe67ba1b9a4615e8531c...1.0.2) (2025-07-02)

### Features

* Introduce MCP WebdriverIO server with core
  tools ([d69476c](https://github.com/webdriverio/mcp/commit/d69476c916f9d2ecacedfe67ba1b9a4615e8531c))

### Bug Fixes

* Update documentation and package configuration for MCP integration while cleaning up
  package.json ([43f0914](https://github.com/webdriverio/mcp/commit/43f09142acd5cbc1aedb317ac76f676d847c217b))

### Chores

* Add repository info to package.json and expand browser dimension
  constraints ([590acd7](https://github.com/webdriverio/mcp/commit/590acd7))

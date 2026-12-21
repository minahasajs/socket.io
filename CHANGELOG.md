# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [0.0.3] - 2026-12-21

### Changed

- The repository example uses the global Minahasa CLI by default. The plugin continues to use the project's core through its existing peer dependency.

## [0.0.2] - 2026-12-20

### Changed

- Support Minahasa 0.0.14 while retaining the previous peer range. Update the minimal example for the separate CLI.

## [0.0.1] - 2026-12-19

### Changed

- Add support for Minahasa 0.0.13 and retain support for core 0.0.12. The required transport peers remain `socket.io@4.8.4` and `engine.io@6.6.13`.

## [0.0.0] - 2026-12-18

### Added

- Initial release.
- Require Minahasa `^0.0.12` because version 0.0.11 lacks `.realtime()`.

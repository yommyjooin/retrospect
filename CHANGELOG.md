# Changelog

## [0.2.0](https://github.com/yommyjooin/retrospect/compare/v0.1.0...v0.2.0) (2026-11-17)


### Features

* **auth:** add SMS OTP login and bearer sessions ([#11](https://github.com/yommyjooin/retrospect/issues/11)) ([0a22d3f](https://github.com/yommyjooin/retrospect/commit/0a22d3fe15b370bb95dfbb934740a62e7e2f2473))

## 0.1.0 (2026-11-16)


### ⚠ BREAKING CHANGES

* **server:** PHONE_ENC_KEY / PHONE_HASH_KEY are replaced by PHONE_AEAD_KEYSET / PHONE_MAC_KEYSET (ADR 0006).

### Features

* **server:** add server foundation with reveal-safe answers and guest claim ([#3](https://github.com/yommyjooin/retrospect/issues/3)) ([d9e9fd4](https://github.com/yommyjooin/retrospect/commit/d9e9fd4ecc78f1b0b128ae6a90d123da9c32c37e))
* **server:** encrypt phone numbers with Tink keysets and KMS envelope encryption ([#5](https://github.com/yommyjooin/retrospect/issues/5)) ([08ac54a](https://github.com/yommyjooin/retrospect/commit/08ac54aa275a11ea29d4b3fce26367efc1ce835a))

# Match Ledger Dev Tools' Nano S Plus artifact names.
BIN := build/nanos2/bin

.PHONY: build run test headless

build:
	cargo ledger build nanosplus -- --locked -Zunstable-options --artifact-dir=$(BIN)
	mv $(BIN)/panel-test $(BIN)/app.elf
	mv $(BIN)/panel-test.apdu $(BIN)/app.apdu

run: build
	python3 emulator.py

test: build
	python3 -m unittest discover -v -s tests

# Browser tests run against the ELF already verified by "test".
headless:
	python3 emulator.py --headless

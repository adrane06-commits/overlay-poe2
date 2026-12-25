#!/bin/sh
# luajit.exe (Windows 64 bits), le programme qui fait tourner le moteur de Path of Building. Compilé sous Linux avec gcc-mingw-w64-x86-64.
# Version : celle que Path of Building utilise lui-même (Dockerfile de PathOfBuilding-PoE2).
set -e
out="$(cd "$(dirname "$0")/.." && pwd)/data/moteur"
dir="$(mktemp -d)"
git clone https://github.com/LuaJIT/LuaJIT "$dir/luajit"
cd "$dir/luajit"
git checkout 2460b3ff93a1c955de3d62cfc825de7d68dc272e
make HOST_CC=gcc CROSS=x86_64-w64-mingw32- TARGET_SYS=Windows BUILDMODE=static TARGET_LDFLAGS=-static
x86_64-w64-mingw32-strip src/luajit.exe
mkdir -p "$out"
cp src/luajit.exe "$out/luajit.exe"
cp COPYRIGHT "$out/LICENSE-LuaJIT.txt"

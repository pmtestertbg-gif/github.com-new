#!/bin/sh
# Generuje prawdziwe pliki audio do testów (wymaga ffmpeg).
set -e
cd "$(dirname "$0")" && mkdir -p .fixtures && cd .fixtures
ff() { ffmpeg -v error -y "$@"; }
ff -f lavfi -i color=c=orange:s=300x300 -frames:v 1 cover.jpg
ff -f lavfi -i color=c=teal:s=300x300 -frames:v 1 cover.png
SRC="-f lavfi -i sine=frequency=440:duration=12:sample_rate=44100"
META="-metadata title=Żółta_łódź -metadata artist=Zażółć -metadata album=Gęślą_jaźń -metadata album_artist=Różni -metadata genre=Rock -metadata date=1998 -metadata track=7/12 -metadata disc=2/3"
ff $SRC -i cover.jpg -map 0 -map 1 -c:v copy -disposition:v attached_pic $META -id3v2_version 3 -b:a 128k v23.mp3
ff $SRC -i cover.png -map 0 -map 1 -c:v copy -disposition:v attached_pic $META -id3v2_version 4 -q:a 4 v24.mp3
ff $SRC -i cover.jpg -map 0 -map 1 -c:v copy -disposition:v attached_pic $META -c:a aac tail.m4a
ff $SRC -i cover.jpg -map 0 -map 1 -c:v copy -disposition:v attached_pic $META -c:a aac -movflags +faststart front.m4a
ff $SRC -i cover.png -map 0 -map 1 -c:v copy -disposition:v attached_pic $META -c:a flac a.flac
ff $SRC $META a.wav
ff $SRC -c:a aac a.aac
ff $SRC -write_xing 0 -id3v2_version 0 -b:a 192k cbr.mp3
ff $SRC -ar 22050 -b:a 64k -id3v2_version 0 -write_id3v1 1 -metadata title=Stary -metadata artist=Zespol mpeg2.mp3

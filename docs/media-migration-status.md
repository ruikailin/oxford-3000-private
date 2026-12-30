# Oxford 3000 companion media migration

2026-12-30: 4,418 illustrations and 23,625 MP3 files (707,713,960 bytes) were copied byte-for-byte to published companion sites. Both repositories' entire media file path, size and SHA lists match the original. 122 live media samples matched; all 1,515 approved word HTML and JSON pairs were switched, and 129 sampled live main files matched the expected bytes. Playback and image rendering were tested for representative 4-, 5-, and 6-letter words. The website layout and learning state logic were not changed.

Only the 28,043 verified original duplicate binary files were removed from the active main source. Backup branch `backup-before-media-split-20261230` retains the original source. The other word groups, homepage, and word index are unchanged.

Image: https://ruikailin.github.io/oxford-3000-image/

Audio: https://ruikailin.github.io/oxford-3000-audio/

Future publishing: upload verified compressed media to each companion first; publish the ready main word page only after online verification. Run `python tools/check_media_capacity.py` before and after each batch. Warn at 800 MB and stop before 900 MB, using decimal bytes.

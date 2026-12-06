# Third-party notices

This product includes third-party material under the licences below. Each licence text is in the file named in the last column. A Creative Commons licence is given by its address, as its terms allow. Each item is licensed to you by its own author under its own licence, not under the product's LICENSE. Nothing in the product's terms narrows what that licence lets you do with the item, and nothing here changes the licence of the product's own files.

## Machine-learning models

The first four are in library/models/, downloaded from the library store. The fifth is in library/models/ in the repository itself. Your own machine downloads the other two from Hugging Face the first time they are needed and keeps them in state/models. They are never in the repository, the library or a release.

| Name | Author / copyright | Licence | Licence text |
| --- | --- | --- | --- |
| BiRefNet-lite (birefnet-lite.onnx), ONNX conversion onnx-community/BiRefNet_lite-ONNX | Copyright (c) 2024 ZhengPeng (ZhengPeng7/BiRefNet) | MIT | library/licences/MIT-BiRefNet.txt |
| Depth Anything V2 Small (depth-anything-v2-small.onnx), ONNX by onnx-community | The Depth Anything V2 authors (depth-anything/Depth-Anything-V2-Small) | Apache-2.0 | library/licences/Apache-2.0.txt |
| MobileSAM image encoder (mobile-sam-encoder.onnx), ONNX by Acly/MobileSAM (MIT) | Copyright Chaoning Zhang and the MobileSAM authors (ChaoningZhang/MobileSAM) | Apache-2.0 | library/licences/Apache-2.0.txt |
| Segment Anything mask decoder (sam-mask-decoder.onnx), ONNX by Acly/MobileSAM (MIT) | Copyright Meta Platforms, Inc. (facebookresearch/segment-anything) | Apache-2.0 | library/licences/Apache-2.0.txt |
| MediaPipe Selfie Segmentation (selfie-segmentation.onnx), ONNX by onnx-community/mediapipe_selfie_segmentation: finds a person on camera for the free motion measure (lib/util/person.js) | Copyright Google LLC (google-ai-edge/mediapipe) | Apache-2.0 | library/licences/Apache-2.0.txt |
| CLIP ViT-B/32 text model (Xenova/clip-vit-base-patch32, an ONNX conversion of openai/clip-vit-base-patch32): downloaded from Hugging Face by lib/vault.js into state/models the first time an asset vault search runs; never in the repository, the library or a release | Copyright (c) 2021 OpenAI (github.com/openai/CLIP) | MIT | LICENSE of github.com/openai/CLIP |
| Kokoro-82M v1.0 with its voices (onnx-community/Kokoro-82M-v1.0-ONNX-timestamped, an ONNX conversion of hexgrad/Kokoro-82M): downloaded by lib/voiceLocal.js through kokoro-js the first time a reel is narrated with no narration key | hexgrad (github.com/hexgrad/kokoro) | Apache-2.0 | library/licences/Apache-2.0.txt |
| Whisper small (onnx-community/whisper-small_timestamped, an ONNX conversion of openai/whisper-small with its alignment heads): downloaded from Hugging Face by lib/transcribe.js into state/models the first time footage or an example is heard with no OpenRouter key; never in the repository, the library or a release | Copyright (c) 2022 OpenAI (github.com/openai/whisper) | MIT | library/licences/MIT-whisper.txt |

## Sound effects (library/sfx/)

The files were trimmed, high-passed, faded, peak-normalised and re-encoded to 48 kHz mp3 for this product. Every file is CC0 or ours: a copy carries no other sound. CC0 sounds need no credit; credit is given anyway. Licence text: library/licences/CC0-1.0.txt. The files from whoosh-sweep.mp3 down are CC0, from freesound's HQ previews (2026-10-20; pop-mouth.mp3 down, recorded foley in place of the tonal blips, 2026-10-26; riser-uplift.mp3 down, in place of the last CC BY files, 2026-10-26; riser-stop.mp3 down, beds, builds, braams and transitions, added 2026-11-15, each licence re-read on its page that day).

| File | Title and author | Licence | Source |
| --- | --- | --- | --- |
| whoosh-fast.mp3 | "Whoosh" by qubodup | CC0 | https://freesound.org/s/60013/ |
| whoosh-airy.mp3 | "Sliding Trailer Woosh" by qubodup | CC0 | https://freesound.org/s/171255/ |
| swipe.mp3 | "Swipe Whoosh" by qubodup | CC0 | https://freesound.org/s/60007/ |
| slide.mp3 | "Woosh slide-in" by _micro | CC0 | https://freesound.org/s/184325/ |
| reverse-swell.mp3 | "Whosh - Reversed/Reverbed breath" by PrdiChlp | CC0 | https://freesound.org/s/181889/ |
| sub-boom.mp3 | "boom" by Snapper4298 | CC0 | https://freesound.org/s/157245/ |
| glitch.mp3 | "Glitch" by AmicaSys | CC0 | https://freesound.org/s/332711/ |
| tick-tock.mp3 | "Ticking Clock" by AntumDeluge | CC0 | https://freesound.org/s/188033/ |
| keyboard-typing.mp3 | "Keyboard typing" by Breviceps | CC0 | https://freesound.org/s/447909/ |
| typewriter.mp3 | "Shortest Sound Typewriter" by fellwell5 | CC0 | https://freesound.org/s/170546/ |
| typewriter-bell.mp3 | "Typewriter Bell" by ramsamba | CC0 | https://freesound.org/s/318687/ |
| correct-ding.mp3 | "Correct" by CogFireStudios | CC0 | https://freesound.org/s/421002/ |
| whoosh-sweep.mp3 | "swoosh" by Halgrimm | CC0 | https://freesound.org/s/169867/ |
| whoosh-quick.mp3 | "quick woosh" by florianreichelt | CC0 | https://freesound.org/s/683101/ |
| whoosh-design.mp3 | "Sound Design Elements Whoosh SFX 048" by AudioPapkin | CC0 | https://freesound.org/s/812685/ |
| riser-synth.mp3 | "Riser sound effect short.wav" by syntheffects | CC0 | https://freesound.org/s/685256/ |
| impact-design.mp3 | "Sound Design Elements Impact SFX PS 017" by AudioPapkin | CC0 | https://freesound.org/s/755054/ |
| boom-subdrop.mp3 | "Sub Drop Smooth.wav" by newagesoup | CC0 | https://freesound.org/s/428073/ |
| boom-bassdrop.mp3 | "Bass Drop" by qubodup | CC0 | https://freesound.org/s/212768/ |
| glitch-burst.mp3 | "glitch096.wav" by syn2x-v0 | CC0 | https://freesound.org/s/2314/ |
| glitch-scifi.mp3 | "Sci Fi Glitch Sound.wav" by waterboy920 | CC0 | https://freesound.org/s/191012/ |
| click-normal.mp3 | "Normal click" by Breviceps | CC0 | https://freesound.org/s/448086/ |
| tick-button.mp3 | "Button Tick" by NenadSimic | CC0 | https://freesound.org/s/268108/ |
| key-tactile.mp3 | "Keyboard_Tactile_9" by StavSounds | CC0 | https://freesound.org/s/766640/ |
| ba-dum-tss.mp3 | "Ba Dum Tss! (classic edition)" by DJczyszy | CC0 | https://freesound.org/s/431811/ |
| wah-wah.mp3 | "horn_fail_wahwah_1.wav" by TaranP | CC0 | https://freesound.org/s/362206/ |
| pop-mouth.mp3 | "Mouth Pop" by qubodup | CC0 | https://freesound.org/s/188797/ |
| pop-bright.mp3 | "Pop!.aif" by oldedgar | CC0 | https://freesound.org/s/97978/ |
| pop-switch.mp3 | "Light Switch Click On and Off" by SomeoneCool15 | CC0 | https://freesound.org/s/423512/ |
| tick-pen.mp3 | "pen tap on coaster" by Elusive Passages | CC0 | https://freesound.org/s/774658/ |
| tick-switch.mp3 | "Switch Flip #2" by IanStarGem | CC0 | https://freesound.org/s/278204/ |
| ding-bell.mp3 | "Small Bell" by NachtmahrTV | CC0 | https://freesound.org/s/553214/ |
| ding-glass.mp3 | "small wine glass.wav" by Tairblenn | CC0 | https://freesound.org/s/549899/ |
| ding-spoon-glass.mp3 | "spoon tapping glass.wav" by Eneasz | CC0 | https://freesound.org/s/206066/ |
| ding-wind-chime.mp3 | "wind chimes - single 03.wav" by Anthousai | CC0 | https://freesound.org/s/398492/ |
| sparkle-bar-chimes.mp3 | "PB Bar Chimes (long)" by petebuchwald | CC0 | https://freesound.org/s/271355/ |
| sparkle-triangle.mp3 | "Triangle_Open_02" by cabled_mess | CC0 | https://freesound.org/s/349503/ |
| sparkle-glockenspiel.mp3 | "Glockenspiel_46_f4_04" by cabled_mess | CC0 | https://freesound.org/s/348924/ |
| riser-uplift.mp3 | "rise5.wav" by soneproject | CC0 | https://freesound.org/s/334525/ |
| reverse-crash.mp3 | "Reversed Crash Cymbal" by TheEndOfACycle | CC0 | https://freesound.org/s/674291/ |
| impact-trailer.mp3 | "Hard Cinematic Hit" by Vendarro | CC0 | https://freesound.org/s/328448/ |
| click-mouse.mp3 | "Mouse click sounds" by Masgame | CC0 | https://freesound.org/s/347544/ |
| shutter-camera.mp3 | "Camera Shutter" by roachpowder | CC0 | https://freesound.org/s/170229/ |
| cash-bell.mp3 | "old cash register open and close with a bing" by clubmydia+ | CC0 | https://freesound.org/s/584168/ |
| scratch-record.mp3 | "Record Scratch #2" by musicvision31 | CC0 | https://freesound.org/s/431773/ |
| tapestop-bar.mp3 | ours: a bar of "Doodles" by HoliznaCC0 (CC0), slowed to a stop | CC0 | library/music/educational/Doodles - HoliznaCC0.mp3 |
| buzz-wrong.mp3 | "Wrong Answer" by -Andreas | CC0 | https://freesound.org/s/648462/ |
| heartbeat-double.mp3 | "heartbeat-60bpm.wav" by loudernoises | CC0 | https://freesound.org/s/332821/ |
| stamp-rubber.mp3 | "Stamp" by kermite607 | CC0 | https://freesound.org/s/362624/ |
| paper-page.mp3 | "Page Turn" by davidbain | CC0 | https://freesound.org/s/136778/ |
| riser-stop.mp3 | "first sunlight cinematic riser sound + abrupt stop and drone" by Johnmode | CC0 | https://freesound.org/s/826672/ |
| riser-subtle.mp3 | "Cinematic Riser #3 subtle" by BeaconStudio | CC0 | https://freesound.org/s/859482/ |
| riser-hit.mp3 | "Riser Hit sfx 121" by AudioPapkin | CC0 | https://freesound.org/s/824937/ |
| reverse-swell-short.mp3 | "Reverse Swell 2.5s" by Qvantor | CC0 | https://freesound.org/s/877966/ |
| braam-brass.mp3 | "Apocalyptic Cinematic Brass Braam Impact" by brktkrgll | CC0 | https://freesound.org/s/856173/ |
| braam-synth.mp3 | "Braam" by unfa | CC0 | https://freesound.org/s/647712/ |
| boom-rumble.mp3 | "Subterranean Deep Sub-Bass Rumble Drop" by brktkrgll | CC0 | https://freesound.org/s/856174/ |
| drone-dark.mp3 | "Dark Atmospheric Drone (Time-Stretched, Seamless Loop)" by kkenny101 | CC0 | https://freesound.org/s/865550/ |
| drone-low.mp3 | "Textured Low Drone 03 - Loop" by kkenny101 | CC0 | https://freesound.org/s/874894/ |
| room-house.mp3 | "House Room Tone" by aleclubin | CC0 | https://freesound.org/s/641306/ |
| tapestop-machine.mp3 | "Tape stop effect" by not_yr | CC0 | https://freesound.org/s/680836/ |
| scratch-needle.mp3 | "Record Player Needle is dropped & Vinyl crackling" by Breviceps | CC0 | https://freesound.org/s/556722/ |
| whip-zoom.mp3 | "Whoosh For Whip Zoom" by BennettFilmTeacher | CC0 | https://freesound.org/s/486234/ |
| downlifter-noise.mp3 | "Noise Downlifter" by Poligonstudio | CC0 | https://freesound.org/s/392038/ |

## Music (library/music/)

Tracks by HoliznaCC0, Komiku, Loyalty Freak Music, Monplaisir, Maarten Schellekens, Amarent, Rafael Archangel, John Bartmann, Ondrosik, Zane Little, Kimiko Ishizaka, TRG Banks, Dorfi, Soft and Furious, Art Flower, Lucas Gonze, Frederic Lardon, SRG774 and Yoiyami, each dedicated to the public domain under CC0 1.0 (library/licences/CC0-1.0.txt), each from its Free Music Archive page, its licence read there (HoliznaCC0's 2026-10-20, Komiku's, Loyalty Freak Music's, Monplaisir's, Maarten Schellekens's and Amarent's 2026-10-26, the others' 2026-10-30, HoliznaCC0's Lullabies No. 2, 4 and 5 2026-11-15: the track page's own sentence "is licensed under a CC0 1.0 Universal License"), SRG774's and Yoiyami's from their OpenGameArt pages, whose License(s) field reads CC0 (read 2026-11-15). Re-encoded to 160 kb/s mp3 at 48 kHz for this product; a track longer than 3 minutes is cut to its first 3 with a 4 s fade; after a measured review (2026-11-05) a few have a silent head, tail or gap trimmed, a fade on an abrupt end, a DC offset filtered or their peaks limited; SRG774's, mastered near -36 to -43 LUFS, are raised by a plain gain to about -2 dBTP, their silent heads trimmed and their abrupt ends faded (2026-11-15). CC0 needs no credit; credit is given anyway.

| File | Title and author | Album | Licence | Source |
| --- | --- | --- | --- | --- |
| Morning Coffee - HoliznaCC0.mp3 (educational) | "Morning Coffee" by HoliznaCC0 | Lo-fi And Chill | CC0 | https://freemusicarchive.org/music/holiznacc0/lo-fi-and-chill/morning-coffee/ |
| Doodles - HoliznaCC0.mp3 (educational) | "Doodles" by HoliznaCC0 | Public Domain Lofi | CC0 | https://freemusicarchive.org/music/holiznacc0/public-domain-lofi/doodles-lofi-happy-mp3/ |
| Bubbles - HoliznaCC0.mp3 (educational) | "Bubbles" by HoliznaCC0 | Public Domain Lofi | CC0 | https://freemusicarchive.org/music/holiznacc0/public-domain-lofi/bubbles-lofi-bright-relaxed/ |
| Tranquil Mindscape - HoliznaCC0.mp3 (educational) | "Tranquil Mindscape" by HoliznaCC0 | Public Domain Lofi | CC0 | https://freemusicarchive.org/music/holiznacc0/public-domain-lofi/tranquil-mindscape-lofi-happy-reflection/ |
| Canon Event - HoliznaCC0.mp3 (emotional) | "Canon Event" by HoliznaCC0 | Public Domain Lofi | CC0 | https://freemusicarchive.org/music/holiznacc0/public-domain-lofi/canon-event-lofi-sad-reflection/ |
| Drifting Piano - HoliznaCC0.mp3 (emotional) | "Drifting Piano" by HoliznaCC0 | Background Music | CC0 | https://freemusicarchive.org/music/holiznacc0/background-music/drifting-piano/ |
| Lullabies For The End Of The World No. 1 - HoliznaCC0.mp3 (emotional) | "Lullabies For The End Of The World No. 1" by HoliznaCC0 | Lullabies For The End Of The World | CC0 | https://freemusicarchive.org/music/holiznacc0/lullabies-for-the-end-of-the-world/lullabies-for-the-end-of-the-world-1/ |
| Too Brief A Time To Be Anything - HoliznaCC0.mp3 (emotional) | "Too Brief A Time To Be Anything" by HoliznaCC0 | Space - Sleep - Meditation | CC0 | https://freemusicarchive.org/music/holiznacc0/space-sleep-meditation/too-brief-a-time-to-be-anything/ |
| ONLY HUMAN - HoliznaCC0.mp3 (inspirational) | "ONLY HUMAN" by HoliznaCC0 | PHONK - AURA FARMING | CC0 | https://freemusicarchive.org/music/holiznacc0/phonk-aura-farming/only-human/ |
| Pantheon - HoliznaCC0.mp3 (inspirational) | "Pantheon" by HoliznaCC0 | PHONK - AURA FARMING | CC0 | https://freemusicarchive.org/music/holiznacc0/phonk-aura-farming/pantheon/ |
| Final Level - HoliznaCC0.mp3 (inspirational) | "Final Level" by HoliznaCC0 | Gamer Beats! | CC0 | https://freemusicarchive.org/music/holiznacc0/gamer-beats/final-level/ |
| Legends - HoliznaCC0.mp3 (inspirational) | "Legends" by HoliznaCC0 | Gamer Beats! | CC0 | https://freemusicarchive.org/music/holiznacc0/gamer-beats/legends/ |
| City In The Rearview - HoliznaCC0.mp3 (storytelling) | "City In The Rearview" by HoliznaCC0 | We Drove All Night | CC0 | https://freemusicarchive.org/music/holiznacc0/we-drove-all-night/city-in-the-rearview/ |
| RetroSpect - HoliznaCC0.mp3 (storytelling) | "RetroSpect" by HoliznaCC0 | We Drove All Night | CC0 | https://freemusicarchive.org/music/holiznacc0/we-drove-all-night/retrospect-1/ |
| Strange Signal - HoliznaCC0.mp3 (storytelling) | "Strange Signal" by HoliznaCC0 | Straight To VHS | CC0 | https://freemusicarchive.org/music/holiznacc0/straight-to-vhs/strange-signal/ |
| ITS A TRAP - HoliznaCC0.mp3 (storytelling) | "ITS A TRAP" by HoliznaCC0 | After Dark | CC0 | https://freemusicarchive.org/music/holiznacc0/after-dark/its-a-trap-1/ |
| Le Grand Village - Komiku.mp3 (emotional) | "Le Grand Village" by Komiku | It's time for adventure ! | CC0 | https://freemusicarchive.org/music/Komiku/Its_time_for_adventure_/Komiku_-_Its_time_for_adventure_-_02_Le_Grand_Village/ |
| Barque sur le lac - Komiku.mp3 (emotional) | "Barque sur le lac" by Komiku | It's time for adventure ! | CC0 | https://freemusicarchive.org/music/Komiku/Its_time_for_adventure_/Komiku_-_Its_time_for_adventure_-_04_Barque_sur_le_lac/ |
| Balance - Komiku.mp3 (storytelling) | "Balance" by Komiku | It's time for adventure ! vol 2 | CC0 | https://freemusicarchive.org/music/Komiku/Its_time_for_adventure__vol_2/Komiku_-_Its_time_for_adventure_vol_2_-_01_Balance/ |
| Time - Komiku.mp3 (storytelling) | "Time" by Komiku | It's time for adventure ! vol 2 | CC0 | https://freemusicarchive.org/music/Komiku/Its_time_for_adventure__vol_2/Komiku_-_Its_time_for_adventure_vol_2_-_04_Time/ |
| The first person crossing the bridge since a century - Komiku.mp3 (emotional) | "The first person crossing the bridge since a century" by Komiku | It's time for adventure ! vol 3 | CC0 | https://freemusicarchive.org/music/Komiku/Its_time_for_adventure__vol_3/Komiku_-_Its_time_for_adventure_vol_3_-_02_The_first_person_crossing_the_bridge_since_a_century/ |
| Tale on the Late (Main Theme) - Komiku.mp3 (storytelling) | "Tale on the Late (Main Theme)" by Komiku | Tale on the Late | CC0 | https://freemusicarchive.org/music/Komiku/Tale_on_the_Late/Komiku_-_Tale_on_the_Late_-_01_Tale_on_the_Late_Main_Theme/ |
| Remember the time we use to play - Komiku.mp3 (emotional) | "Remember the time we use to play" by Komiku | Tale on the Late | CC0 | https://freemusicarchive.org/music/Komiku/Tale_on_the_Late/Komiku_-_Tale_on_the_Late_-_02_Remember_the_time_we_use_to_play/ |
| Love Him - Loyalty Freak Music.mp3 (storytelling) | "Love Him" by Loyalty Freak Music | MELODIES WITH A BEAT | CC0 | https://freemusicarchive.org/music/Loyalty_Freak_Music/MELODIES_WITH_A_BEAT/Loyalty_Freak_Music_-_MELODIES_WITH_A_BEAT_-_03_Love_Him/ |
| Love Her - Loyalty Freak Music.mp3 (storytelling) | "Love Her" by Loyalty Freak Music | MELODIES WITH A BEAT | CC0 | https://freemusicarchive.org/music/Loyalty_Freak_Music/MELODIES_WITH_A_BEAT/Loyalty_Freak_Music_-_MELODIES_WITH_A_BEAT_-_04_Love_Her/ |
| Once more with you - Loyalty Freak Music.mp3 (educational) | "Once more with you" by Loyalty Freak Music | MINIMAL AMBIENT BOUNCE | CC0 | https://freemusicarchive.org/music/Loyalty_Freak_Music/MINIMAL_AMBIENT_BOUNCE/Loyalty_Freak_Music_-_MINIMAL_AMBIENT_BOUNCE_-_01_Once_more_with_you/ |
| Old Key - Loyalty Freak Music.mp3 (educational) | "Old Key" by Loyalty Freak Music | MINIMAL AMBIENT BOUNCE | CC0 | https://freemusicarchive.org/music/Loyalty_Freak_Music/MINIMAL_AMBIENT_BOUNCE/Loyalty_Freak_Music_-_MINIMAL_AMBIENT_BOUNCE_-_03_Old_Key/ |
| Everyone - Loyalty Freak Music.mp3 (inspirational) | "Everyone" by Loyalty Freak Music | TO CHILL AND STAY AWAKE | CC0 | https://freemusicarchive.org/music/Loyalty_Freak_Music/TO_CHILL_AND_STAY_AWAKE/Loyalty_Freak_Music_-_TO_CHILL_AND_STAY_AWAKE_-_02_Everyone/ |
| Chillin with a drink at the club - Loyalty Freak Music.mp3 (educational) | "Chillin with a drink at the club" by Loyalty Freak Music | TO CHILL AND STAY AWAKE | CC0 | https://freemusicarchive.org/music/Loyalty_Freak_Music/TO_CHILL_AND_STAY_AWAKE/Loyalty_Freak_Music_-_TO_CHILL_AND_STAY_AWAKE_-_03_Chillin_with_a_drink_at_the_club/ |
| Four Years - Monplaisir.mp3 (emotional) | "Four Years" by Monplaisir | American Dreams Soundtrack | CC0 | https://freemusicarchive.org/music/Monplaisir/American_Dreams_Soundtrack/Monplaisir_-_American_Dreams_Original_Soundtrack_-_01_Four_Years/ |
| Theme Song - Monplaisir.mp3 (inspirational) | "Theme Song" by Monplaisir | Sous Tensions Original Soundtrack | CC0 | https://freemusicarchive.org/music/Monplaisir/Sous_Tensions_Original_Soundtrack/Monplaisir_-_Sous_Tensions_Soundtrack_-_01_Theme_Song/ |
| Vestiaire - Monplaisir.mp3 (emotional) | "Vestiaire" by Monplaisir | Sous Tensions Original Soundtrack | CC0 | https://freemusicarchive.org/music/Monplaisir/Sous_Tensions_Original_Soundtrack/Monplaisir_-_Sous_Tensions_Soundtrack_-_05_Vestiaire/ |
| Medieval Theme - Maarten Schellekens.mp3 (storytelling) | "Medieval Theme" by Maarten Schellekens | PUBLIC DOMAIN | CC0 | https://freemusicarchive.org/music/maarten-schellekens/public-domain-1/medieval-theme/ |
| Little Ducklin - Maarten Schellekens.mp3 (educational) | "Little Ducklin" by Maarten Schellekens | PUBLIC DOMAIN | CC0 | https://freemusicarchive.org/music/maarten-schellekens/public-domain-1/little-ducklin/ |
| Stairwell Harmony - Amarent.mp3 (inspirational) | "Stairwell Harmony" by Amarent | PUBLIC DOMAIN | CC0 | https://freemusicarchive.org/music/amarent/public-domain/stairwell-harmony/ |
| Sax and Piano (free track) - Maarten Schellekens.mp3 (storytelling) | "Sax and Piano (free track)" by Maarten Schellekens | PUBLIC DOMAIN | CC0 | https://freemusicarchive.org/music/maarten-schellekens/public-domain-1/sax-and-piano-free-track/ |
| Deep Dive - Rafael Archangel.mp3 (educational) | "Deep Dive" by Rafael Archangel | Library Music Vol1 | CC0 | https://freemusicarchive.org/music/Rafael_Archangel/Library_Music_Vol1/Rafael_Archangel_-_Library_Music_Vol1_-_11_Deep_Dive/ |
| Freeway Fumes - Zane Little.mp3 (educational) | "Freeway Fumes" by Zane Little | new-peach-radio | CC0 | https://freemusicarchive.org/music/zane-little/new-peach-radio/freeway-fumes/ |
| Variatio 16 a 1 Clav Ouverture - Kimiko Ishizaka.mp3 (educational) | "Variatio 16 a 1 Clav Ouverture" by Kimiko Ishizaka | The Open Goldberg Variations | CC0 | https://freemusicarchive.org/music/Kimiko_Ishizaka/The_Open_Goldberg_Variations/KIMIKO_ISHIZAKA_-_Goldberg_Variations_BWV_988_-_17_-_Variatio_16_a_1_Clav_Ouverture__44k-24b/ |
| Seen from the Unseen - Ondrosik.mp3 (emotional) | "Seen from the Unseen" by Ondrosik | no-words | CC0 | https://freemusicarchive.org/music/Ondrosik/no-words/seen-from-the-unseen/ |
| Mystical song - Dorfi.mp3 (educational) | "Mystical song" by Dorfi | ambient-songs | CC0 | https://freemusicarchive.org/music/dorfi/ambient-songs/mystical-song/ |
| For Ivanka 2 full orchestral version - Ondrosik.mp3 (emotional) | "For Ivanka 2 full orchestral version" by Ondrosik | burnout | CC0 | https://freemusicarchive.org/music/Ondrosik/burnout/for-ivanka-2-full-orchestral-versionmp3/ |
| Abyss - Rafael Archangel.mp3 (emotional) | "Abyss" by Rafael Archangel | Library Music Vol1 | CC0 | https://freemusicarchive.org/music/Rafael_Archangel/Library_Music_Vol1/Rafael_Archangel_-_Library_Music_Vol1_-_05_Abyss/ |
| Entering the centre of the self - Soft and Furious.mp3 (emotional) | "Entering the centre of the self" by Soft and Furious | Middle of infinite things | CC0 | https://freemusicarchive.org/music/Soft_and_Furious/Middle_of_infinite_things/Soft_and_Furious_-_Middle_of_infinite_things_-_05_Entering_the_centre_of_the_self/ |
| Variatio 13 a 2 Clav - Kimiko Ishizaka.mp3 (emotional) | "Variatio 13 a 2 Clav" by Kimiko Ishizaka | The Open Goldberg Variations | CC0 | https://freemusicarchive.org/music/Kimiko_Ishizaka/The_Open_Goldberg_Variations/KIMIKO_ISHIZAKA_-_Goldberg_Variations_BWV_988_-_14_-_Variatio_13_a_2_Clav__44k-24b/ |
| Coast - TRG Banks.mp3 (inspirational) | "Coast" by TRG Banks | Kevelin and Chestnuts Adventures | CC0 | https://freemusicarchive.org/music/TRG_Banks/Kevelin_and_Chestnuts_Adventures/Coast/ |
| Burnout - Ondrosik.mp3 (inspirational) | "Burnout" by Ondrosik | burnout | CC0 | https://freemusicarchive.org/music/Ondrosik/burnout/burnout/ |
| Lonely Journey - Art Flower.mp3 (inspirational) | "Lonely Journey" by Art Flower | new-road | CC0 | https://freemusicarchive.org/music/art-flower/new-road/art-flower-lonely-journey/ |
| Interstellar Space - John Bartmann.mp3 (inspirational) | "Interstellar Space" by John Bartmann | Public Domain Soundtrack Music Album One | CC0 | https://freemusicarchive.org/music/John_Bartmann/Public_Domain_Soundtrack_Music_Album_One/interstellar-space/ |
| Ride with the moon - TRG Banks.mp3 (inspirational) | "Ride with the moon" by TRG Banks | Kevelin and Chestnuts Adventures | CC0 | https://freemusicarchive.org/music/TRG_Banks/Kevelin_and_Chestnuts_Adventures/Ride_with_the_moon/ |
| Midnight Cruiser - Zane Little.mp3 (inspirational) | "Midnight Cruiser" by Zane Little | new-peach-radio | CC0 | https://freemusicarchive.org/music/zane-little/new-peach-radio/midnight-cruiser/ |
| Distant - Rafael Archangel.mp3 (storytelling) | "Distant" by Rafael Archangel | Library Music Vol1 | CC0 | https://freemusicarchive.org/music/Rafael_Archangel/Library_Music_Vol1/Rafael_Archangel_-_Library_Music_Vol1_-_09_Distant/ |
| Horace Westons Old Time Jig March 3 2010 - Lucas Gonze.mp3 (storytelling) | "Horace Weston's Old Time Jig, March 3 2010" by Lucas Gonze | Ghost Solos | CC0 | https://freemusicarchive.org/music/Lucas_Gonze/Ghost_Solos/LGonze-GhostSolos-Horace_Westons_Old_Time_Jig_March_3_2010/ |
| West in Africa - John Bartmann.mp3 (storytelling) | "West in Africa" by John Bartmann | Public Domain Soundtrack Music Album One | CC0 | https://freemusicarchive.org/music/John_Bartmann/Public_Domain_Soundtrack_Music_Album_One/west-in-africa/ |
| Dans la piscine - Frederic Lardon feat Laura Palmee.mp3 (storytelling) | "Dans la piscine" by Frederic Lardon feat Laura Palmee | Jazz  la cool pour les vacances sur la plage ou  la montagne 1678 | CC0 | https://freemusicarchive.org/music/Frederic_Lardon_feat_Laura_Palme/Jazz__la_cool_pour_les_vacances_sur_la_plage_ou__la_montagne_1678/Frederic_Lardon_feat_Laura_Palme_-_Jazz__la_cool_pour_les_vacances_sur_la_plage_ou__la_montagne_-_01_Dans_la_piscine_1244/ |
| Lullabies For The End Of The World No. 2 - HoliznaCC0.mp3 (emotional) | "Lullabies For The End Of The World No. 2" by HoliznaCC0 | Lullabies For The End Of The World | CC0 | https://freemusicarchive.org/music/holiznacc0/lullabies-for-the-end-of-the-world/lullabies-for-the-end-of-the-world-2/ |
| Lullabies For The End Of The World No. 4 - HoliznaCC0.mp3 (educational) | "Lullabies For The End Of The World No. 4" by HoliznaCC0 | Lullabies For The End Of The World | CC0 | https://freemusicarchive.org/music/holiznacc0/lullabies-for-the-end-of-the-world/lullabies-for-the-end-of-the-world-4/ |
| Lullabies For The End Of The World No. 5 - HoliznaCC0.mp3 (emotional) | "Lullabies For The End Of The World No. 5" by HoliznaCC0 | Lullabies For The End Of The World | CC0 | https://freemusicarchive.org/music/holiznacc0/lullabies-for-the-end-of-the-world/lullabies-for-the-end-of-the-world-5/ |
| The Budding of Consciousness - Yoiyami.mp3 (emotional) | "The Budding of Consciousness" by Yoiyami | Yoiyami Blue Series No.4 | CC0 | https://opengameart.org/content/the-budding-of-consciousness-%E2%80%93-cc0-ambient-minimalist-theme-yoiyami-blue-series-%E2%80%93-no4 |
| Sector - SRG774.mp3 (educational) | "Sector" by SRG774 | Dark Sci-Fi Audio Pack | CC0 | https://opengameart.org/content/dark-sci-fi-audio-pack |
| Title - SRG774.mp3 (educational) | "Title" by SRG774 | Dark Sci-Fi Audio Pack | CC0 | https://opengameart.org/content/dark-sci-fi-audio-pack |
| Transmission - SRG774.mp3 (storytelling) | "Transmission" by SRG774 | Dark Sci-Fi Audio Pack | CC0 | https://opengameart.org/content/dark-sci-fi-audio-pack |
| Airy - SRG774.mp3 (storytelling) | "Airy" by SRG774 | Dark Sci-Fi Audio Pack | CC0 | https://opengameart.org/content/dark-sci-fi-audio-pack |
| Urgent - SRG774.mp3 (inspirational) | "Urgent" by SRG774 | Dark Sci-Fi Audio Pack | CC0 | https://opengameart.org/content/dark-sci-fi-audio-pack |

## Repository snapshots (library/repos/)

Each folder keeps the licence file of the project it came from. These are reference material read by the director and the beat builders; they are not run or installed.

| Folder | Author / copyright | Licence | Licence text | Upstream |
| --- | --- | --- | --- | --- |
| 3brown1blue | Copyright (c) 2026 Amit T Subhash | MIT | library/repos/3brown1blue/LICENSE | https://github.com/AmitSubhash/3brown1blue |
| KimiK3Manim | Copyright (c) 2026 HarleyCoops | MIT | library/repos/KimiK3Manim/LICENSE | https://github.com/HarleyCoops/KimiK3Manim |
| anatomy | Copyright (c) 2026 Ryan | MIT | library/repos/anatomy/LICENSE | https://github.com/wheresryan22/anatomy |
| animate | Copyright (c) 2026 cth9191 | MIT | library/repos/animate/LICENSE | https://github.com/cth9191/animate |
| awesome-ai-motion | Copyright (c) 2026 gongnyang; also bundles GSAP 3.14.2 (GreenSock Standard licence) and Bodoni Moda, IBM Plex Mono (OFL-1.1) | MIT | library/repos/awesome-ai-motion/LICENSE and ATTRIBUTIONS.md | https://github.com/gongnyang/awesome-ai-motion |
| buildfast-skills | Copyright (c) 2026 Build Fast with AI; bundles 17 OFL-1.1 font families | MIT | library/repos/buildfast-skills/LICENSE and motion-studio-skill/engine/fonts/LICENSE-*.txt | https://github.com/buildfastwithai/buildfast-skills |
| cinetic | Copyright (c) 2026 Leonxlnx | MIT | library/repos/cinetic/LICENSE and skills/cinetic/LICENSE.txt | https://github.com/Leonxlnx/cinetic |
| claude-content-skills | Copyright (c) 2026 Ootto | MIT | library/repos/claude-content-skills/LICENSE | https://github.com/Ootto-AI/claude-content-skills |
| claude-launchvideo | Copyright (c) 2026 Leonxlnx | MIT | library/repos/claude-launchvideo/LICENSE | https://github.com/Leonxlnx/claude-launchvideo |
| gsap-skills | Copyright (c) 2026 GreenSock | MIT | library/repos/gsap-skills/LICENSE | https://github.com/greensock/gsap-skills |
| html-anime | Copyright (c) 2026 blixvip; Shippori Mincho Copyright 2020 The Shippori Mincho Project Authors (OFL-1.1) | MIT | library/repos/html-anime/LICENSE and films/roof/fonts/NOTICE.txt | https://github.com/blixvip/html-anime |
| hyperframes-community-skills | HeyGen community (heygen-com/hyperframes-community-skills); session-story kit adapted from ClaudeAnimationBase, Copyright (c) 2026 John Heibel, MIT | Apache-2.0 | library/repos/hyperframes-community-skills/LICENSE and library/repos/hyperframes-community-skills/skills/session-story/assets/engine/LICENSE-ClaudeAnimationBase | https://github.com/heygen-com/hyperframes-community-skills |
| hyperframes | HeyGen (heygen-com/hyperframes) | Apache-2.0 | library/repos/hyperframes/LICENSE | https://github.com/heygen-com/hyperframes |
| lemo-opuscar | Copyright (c) 2026 LemoLab; demo CREDITS name CC BY / CC0 / OFL / Apache-2.0 third-party material | MIT | library/repos/lemo-opuscar/LICENSE and each styles/*/demo/CREDITS | https://github.com/lemomo-ai/lemo-opuscar |
| liquid-glass-js | Copyright (c) 2025 Armagan Amcalar | MIT | library/repos/liquid-glass-js/LICENSE | https://github.com/dashersw/liquid-glass-js |
| motion-canvas | Copyright (c) 2022 motion-canvas | MIT | library/repos/motion-canvas/LICENSE | https://github.com/motion-canvas/motion-canvas |
| motion-graphics | Copyright (c) 2026 Bart; icon paths adapted from Lucide (ISC) | MIT | library/repos/motion-graphics/LICENSE | https://github.com/Barty-Bart/motion-graphics |
| paper-shaders | Paper Design (paper-design/shaders). NOTICE: "Powered by Paper Shaders: https://shaders.paper.design" | Apache-2.0 | library/repos/paper-shaders/LICENSE and library/repos/paper-shaders/NOTICE | https://github.com/paper-design/shaders |
| pdoom-video | Copyright (c) 2026 Giacomo Magnanini (code, docs and plate stills) | MIT (not in the store: each machine makes it from its GitHub archive at a pinned commit, leaving out the song's lyrics and audio data, which are not MIT) | library/repos/pdoom-video/LICENSE | https://github.com/mexicat/pdoom-video |
| product-film-skill | Copyright (c) 2026 Rieranthony | MIT | library/repos/product-film-skill/LICENSE | https://github.com/Rieranthony/product-film-skill |
| react-three-fiber | Copyright (c) 2019-2025 Poimandres | MIT | library/repos/react-three-fiber/LICENSE | https://github.com/pmndrs/react-three-fiber |
| shadergradient | Copyright (c) ruucm | MIT (declared in the package's package.json) | library/repos/shadergradient/LICENSE | https://github.com/ruucm/shadergradient |

## Films (library/videos/)

| Film | Author / copyright | Licence | Licence text |
| --- | --- | --- | --- |
| tessel-launch | Copyright (c) 2026 Leonxlnx (github.com/Leonxlnx/claude-launchvideo) | MIT | library/repos/claude-launchvideo/LICENSE |
| pm-tsukikage-html-anime | Copyright (c) 2026 blixvip (github.com/blixvip/html-anime, media/film.mp4) | MIT | library/repos/html-anime/LICENSE |

## Library films (library/videos/, other than the gold reels)

The films the director and the beat builders learn from. What ships of each is ours, under the product's licence (LICENSE): its catalog entry (meta.json) and our timing measurements (motion.json). The films, their frames and their prompts are their makers' work and are not included: each machine fetches a film itself from its public source, for study on that machine only (library/recipes.json). With the studio's "Download reference films for study" setting on (the default) it downloads the film; off, it views the film at its public page in the user's own Chrome (for the eight films whose gallery page is gone, at the video file their maker publishes) and keeps still frames of it (lib/filmView.js).

| Film | Its maker | Original |
| --- | --- | --- |
| hm-airliner-brakes-animagraffs | Animagraffs | https://www.youtube.com/shorts/tNLV1n2-vCM |
| hm-can-earth-run-out-of-water-kurzgesagt | Kurzgesagt | https://www.youtube.com/shorts/tZ8i1RxGSYM |
| hm-dust-is-not-what-you-think-kurzgesagt | Kurzgesagt | https://www.youtube.com/shorts/YqAI0oqtt7w |
| hm-gpus-printed-with-light-branch | Branch Education | https://www.youtube.com/shorts/_gbDFq5h9KI |
| hm-how-antidepressants-work-kurzgesagt | Kurzgesagt | https://www.youtube.com/shorts/w5RZfxQHxyY |
| hm-how-scroll-wheels-work-branch | Branch Education | https://www.youtube.com/shorts/VwY3YoJnkCQ |
| hm-posting-randomly-motionbylade | @motionbylade | https://www.instagram.com/reel/DXpQrrFCP-6/ |
| hm-power-of-one-percent-kurzgesagt | Kurzgesagt | https://www.youtube.com/shorts/XUStGNx45wQ |
| hm-tilted-laptops-mere-touch-decoy | The Decoy Report | https://www.instagram.com/reel/DefpY3hou6y/ |
| hm-why-being-poor-is-expensive-kurzgesagt | Kurzgesagt | https://www.youtube.com/shorts/VYhUa3WC4nU |
| hm-why-redis-is-fast-bytebytego | ByteByteGo | https://www.youtube.com/shorts/x8lcdDbKZto |
| hm-zooming-into-a-cpu-branch | Branch Education | https://www.youtube.com/shorts/Bez-2cvYja0 |
| mpg-15-second-motion-designer-showreel-by | motionpromptgallery.com | https://motionpromptgallery.com/p/15-second-motion-designer-showreel-by-leonabboud-leonabboud/ |
| mpg-15-second-motion-showreel-rendered-with | motionpromptgallery.com | https://motionpromptgallery.com/p/15-second-motion-showreel-rendered-with-remotion-ajith-io/ |
| mpg-15-second-persuasive-explainer-on-ending | motionpromptgallery.com | https://motionpromptgallery.com/p/15-second-persuasive-explainer-on-ending-the-fed-cboyack/ |
| mpg-20-second-kinetic-identity-bumper-for | motionpromptgallery.com | https://motionpromptgallery.com/p/20-second-kinetic-identity-bumper-for-techhalla-techhalla/ |
| mpg-30-camera-compositions-reference-sheet | motionpromptgallery.com | https://motionpromptgallery.com/p/30-camera-compositions-reference-sheet/ |
| mpg-30-second-motion-promo-for-kody | motionpromptgallery.com | https://motionpromptgallery.com/p/30-second-motion-promo-for-kody-kentcdodds/ |
| mpg-38-second-game-trailer-built-in-code | motionpromptgallery.com | https://motionpromptgallery.com/p/38-second-game-trailer-built-in-code-theparuchh/ |
| mpg-abiogenesis-and-evolution-in-raw-webgl | motionpromptgallery.com | https://motionpromptgallery.com/p/abiogenesis-and-evolution-in-raw-webgl-yume-arasaki/ |
| mpg-ai-edited-talking-head-video-sab8a | motionpromptgallery.com | https://motionpromptgallery.com/p/ai-edited-talking-head-video-sab8a/ |
| mpg-ai-inference-startup-launch-video | motionpromptgallery.com | https://motionpromptgallery.com/p/ai-inference-startup-launch-video-deedydas/ |
| mpg-animated-personal-site-nicky-sap | motionpromptgallery.com | https://motionpromptgallery.com/p/animated-personal-site-nicky-sap/ |
| mpg-animated-pixel-art-wizard-casting-a | motionpromptgallery.com | https://motionpromptgallery.com/p/animated-pixel-art-wizard-casting-a-spell-majidmanzarpour/ |
| mpg-animated-train-window-seasons-short-film | motionpromptgallery.com | https://motionpromptgallery.com/p/animated-train-window-seasons-short-film-itsolelehmann/ |
| mpg-build-an-art-project-which-is-a-fractal | motionpromptgallery.com | https://motionpromptgallery.com/p/build-an-art-project-which-is-a-fractal-visulizer-mandelbrot/ |
| mpg-cinematic-3d-human-scalp-explorer-miaai | motionpromptgallery.com | https://motionpromptgallery.com/p/cinematic-3d-human-scalp-explorer-miaai-lab/ |
| mpg-create-a-professional-product-launch | motionpromptgallery.com | https://motionpromptgallery.com/p/create-a-professional-product-launch-video-with-motion-graph/ |
| mpg-create-and-render-a-15-second-motion | motionpromptgallery.com | https://motionpromptgallery.com/p/create-and-render-a-15-second-motion-graphics-video-introduc/ |
| mpg-create-best-motion-graphics-explainer-of | motionpromptgallery.com | https://motionpromptgallery.com/p/create-best-motion-graphics-explainer-of-the-your-product-su/ |
| mpg-dieline-folding-carton-animation | motionpromptgallery.com | https://motionpromptgallery.com/p/dieline-folding-carton-animation-salmaaboukarr/ |
| mpg-drowned-spires-neo-gothic-storm-shader | motionpromptgallery.com | https://motionpromptgallery.com/p/drowned-spires-neo-gothic-storm-shader-emollick/ |
| mpg-exploded-view-japanese-flower-shop | motionpromptgallery.com | https://motionpromptgallery.com/p/exploded-view-japanese-flower-shop-kanaworks-ai/ |
| mpg-galaxy-from-real-orbital-physics | motionpromptgallery.com | https://motionpromptgallery.com/p/galaxy-from-real-orbital-physics-argona0x/ |
| mpg-game-of-thrones-s1-map-animation-wshuyi | motionpromptgallery.com | https://motionpromptgallery.com/p/game-of-thrones-s1-map-animation-wshuyi/ |
| mpg-gargantua-black-hole-raytracer-kimi | motionpromptgallery.com | https://motionpromptgallery.com/p/gargantua-black-hole-raytracer-kimi-showcase/ |
| mpg-high-speed-parkour-motion-previz | motionpromptgallery.com | https://motionpromptgallery.com/p/high-speed-parkour-motion-previz/ |
| mpg-house-of-the-dragon-map-animation-wshuyi | motionpromptgallery.com | https://motionpromptgallery.com/p/house-of-the-dragon-map-animation-wshuyi/ |
| mpg-interactive-gravitational-lensing-black | motionpromptgallery.com | https://motionpromptgallery.com/p/interactive-gravitational-lensing-black-hole-lab-voxyz-ai/ |
| mpg-interactive-raptor-3-rocket-engine | motionpromptgallery.com | https://motionpromptgallery.com/p/interactive-raptor-3-rocket-engine-explainer-konstantinsaifo/ |
| mpg-iphone-17-pro-commercial-recreation | motionpromptgallery.com | https://motionpromptgallery.com/p/iphone-17-pro-commercial-recreation-chatcutapp/ |
| mpg-kimi-k3-launch-site-enter-the-k-jumperz | motionpromptgallery.com | https://motionpromptgallery.com/p/kimi-k3-launch-site-enter-the-k-jumperz/ |
| mpg-launch-motion-video-for-mounis-app | motionpromptgallery.com | https://motionpromptgallery.com/p/launch-motion-video-for-mounis-app-mustaphafenzar/ |
| mpg-linear-algebra-fear-music-video | motionpromptgallery.com | https://motionpromptgallery.com/p/linear-algebra-fear-music-video-doubleunplussed/ |
| mpg-little-ritual-openai | motionpromptgallery.com | https://motionpromptgallery.com/p/little-ritual-openai/ |
| mpg-live-generative-code-art-from-a-typed | motionpromptgallery.com | https://motionpromptgallery.com/p/live-generative-code-art-from-a-typed-word-miaai-lab/ |
| mpg-make-an-80-second-square-animated-film | motionpromptgallery.com | https://motionpromptgallery.com/p/make-an-80-second-square-animated-film-as-a-single-html-file/ |
| mpg-melting-space-ricci-flow-kimik3manim | motionpromptgallery.com | https://motionpromptgallery.com/p/melting-space-ricci-flow-kimik3manim/ |
| mpg-motion-graphics-video-made-within-a | motionpromptgallery.com | https://motionpromptgallery.com/p/motion-graphics-video-made-within-a-usage-limit-yarhmm/ |
| mpg-motion-piece-by-aistocksavvy | motionpromptgallery.com | https://motionpromptgallery.com/p/motion-piece-by-aistocksavvy-aistocksavvy/ |
| mpg-motion-piece-by-alexwtlf-alexwtlf | motionpromptgallery.com | https://motionpromptgallery.com/p/motion-piece-by-alexwtlf-alexwtlf/ |
| mpg-motion-piece-by-andre-lucaxxs-andre | motionpromptgallery.com | https://motionpromptgallery.com/p/motion-piece-by-andre-lucaxxs-andre-lucaxxs/ |
| mpg-motion-piece-by-astrothewizard | motionpromptgallery.com | https://motionpromptgallery.com/p/motion-piece-by-astrothewizard-astrothewizard/ |
| mpg-motion-piece-by-charlesmendez | motionpromptgallery.com | https://motionpromptgallery.com/p/motion-piece-by-charlesmendez-charlesmendez/ |
| mpg-motion-piece-by-chrisjdimarco | motionpromptgallery.com | https://motionpromptgallery.com/p/motion-piece-by-chrisjdimarco-chrisjdimarco/ |
| mpg-motion-piece-by-daniel-mac8-daniel-mac8 | motionpromptgallery.com | https://motionpromptgallery.com/p/motion-piece-by-daniel-mac8-daniel-mac8/ |
| mpg-motion-piece-by-eric-khun-eric-khun | motionpromptgallery.com | https://motionpromptgallery.com/p/motion-piece-by-eric-khun-eric-khun/ |
| mpg-motion-piece-by-felipemoller | motionpromptgallery.com | https://motionpromptgallery.com/p/motion-piece-by-felipemoller-felipemoller/ |
| mpg-motion-piece-by-fornyapayzeka-fornyapayzeka-2 | motionpromptgallery.com | https://motionpromptgallery.com/p/motion-piece-by-fornyapayzeka-fornyapayzeka-2/ |
| mpg-motion-piece-by-gouthamjay8-gouthamjay8 | motionpromptgallery.com | https://motionpromptgallery.com/p/motion-piece-by-gouthamjay8-gouthamjay8/ |
| mpg-motion-piece-by-groundcontrol | motionpromptgallery.com | https://motionpromptgallery.com/p/motion-piece-by-groundcontrol-groundcontrol/ |
| mpg-motion-piece-by-heyiammallik | motionpromptgallery.com | https://motionpromptgallery.com/p/motion-piece-by-heyiammallik-heyiammallik/ |
| mpg-motion-piece-by-iammxfschr-iammxfschr | motionpromptgallery.com | https://motionpromptgallery.com/p/motion-piece-by-iammxfschr-iammxfschr/ |
| mpg-motion-piece-by-jake11moran-jake11moran | motionpromptgallery.com | https://motionpromptgallery.com/p/motion-piece-by-jake11moran-jake11moran/ |
| mpg-motion-piece-by-jhylee95-jhylee95 | motionpromptgallery.com | https://motionpromptgallery.com/p/motion-piece-by-jhylee95-jhylee95/ |
| mpg-motion-piece-by-pound75423-pound75423 | motionpromptgallery.com | https://motionpromptgallery.com/p/motion-piece-by-pound75423-pound75423/ |
| mpg-motion-piece-by-songkeys-songkeys | motionpromptgallery.com | https://motionpromptgallery.com/p/motion-piece-by-songkeys-songkeys/ |
| mpg-motion-piece-by-techtactician | motionpromptgallery.com | https://motionpromptgallery.com/p/motion-piece-by-techtactician-techtactician/ |
| mpg-motion-piece-by-thegrootdev-thegrootdev | motionpromptgallery.com | https://motionpromptgallery.com/p/motion-piece-by-thegrootdev-thegrootdev/ |
| mpg-motion-piece-by-verbove-verbove | motionpromptgallery.com | https://motionpromptgallery.com/p/motion-piece-by-verbove-verbove/ |
| mpg-motion-showreel-with-a-fully-code | motionpromptgallery.com | https://motionpromptgallery.com/p/motion-showreel-with-a-fully-code-synthesized-soundtrack-pra/ |
| mpg-motionsites-ai-launch-video-viktoroddy | motionpromptgallery.com | https://motionpromptgallery.com/p/motionsites-ai-launch-video-viktoroddy/ |
| mpg-neon-void-liquid-metal-text-studio-site | motionpromptgallery.com | https://motionpromptgallery.com/p/neon-void-liquid-metal-text-studio-site-kimi-k3-commandcode/ |
| mpg-northbound-viking-longship-journey | motionpromptgallery.com | https://motionpromptgallery.com/p/northbound-viking-longship-journey-vib3coded/ |
| mpg-one-shot-30-second-game-promo-video | motionpromptgallery.com | https://motionpromptgallery.com/p/one-shot-30-second-game-promo-video-therohanvarma/ |
| mpg-paybox-logo-brand-sting-animation | motionpromptgallery.com | https://motionpromptgallery.com/p/paybox-logo-brand-sting-animation-0xvalure/ |
| mpg-pig-love-notes-an-animated-app-promo | motionpromptgallery.com | https://motionpromptgallery.com/p/pig-love-notes-an-animated-app-promo-jackfriks/ |
| mpg-recursive-pelican-bicycle-loop | motionpromptgallery.com | https://motionpromptgallery.com/p/recursive-pelican-bicycle-loop-1littlecoder/ |
| mpg-render-a-fun-motion-graphic-animation | motionpromptgallery.com | https://motionpromptgallery.com/p/render-a-fun-motion-graphic-animation-using-the-gsap-animati/ |
| mpg-render-a-recipe-motion-graphic-animation | motionpromptgallery.com | https://motionpromptgallery.com/p/render-a-recipe-motion-graphic-animation-using-javascript-or/ |
| mpg-reusable-prompt-template-for-a-product | motionpromptgallery.com | https://motionpromptgallery.com/p/reusable-prompt-template-for-a-product-motion-video-ann-nnng/ |
| mpg-t-cells-a-5-minute-explainer-from-one | motionpromptgallery.com | https://motionpromptgallery.com/p/t-cells-a-5-minute-explainer-from-one-line/ |
| mpg-tokyo-tower-day-and-night-3d-film | motionpromptgallery.com | https://motionpromptgallery.com/p/tokyo-tower-day-and-night-3d-film-wafffle-dev/ |
| mpg-ultra-high-speed-sprint-control-mp4 | motionpromptgallery.com | https://motionpromptgallery.com/p/ultra-high-speed-sprint-control-mp4/ |
| mpg-ux-decision-explainer-animation | motionpromptgallery.com | https://motionpromptgallery.com/p/ux-decision-explainer-animation-moguzbulbul/ |
| mpg-velocity-loop-openai | motionpromptgallery.com | https://motionpromptgallery.com/p/velocity-loop-openai/ |
| mpg-video-built-with-remotion-and-three-js | motionpromptgallery.com | https://motionpromptgallery.com/p/video-built-with-remotion-and-three-js-lnkiai/ |
| mpg-wordless-3d-cat-short-one-treat-button | motionpromptgallery.com | https://motionpromptgallery.com/p/wordless-3d-cat-short-one-treat-button-boboga777/ |
| mpg-zen-temple-64-second-build-video | motionpromptgallery.com | https://motionpromptgallery.com/p/zen-temple-64-second-build-video-huoshan007/ |
| pdoom-music-video | Giacomo Magnanini (github.com/mexicat/pdoom-video) | https://github.com/mexicat/pdoom-video |
| pm-3d-motion-design-showreel | prompt-motion.com | https://prompt-motion.com/sahildesigner23-ee3155 |
| pm-abstract-motion-design-reel | prompt-motion.com | https://prompt-motion.com/ajith-io-b5626e |
| pm-agenthud-project-motion-video | prompt-motion.com | https://prompt-motion.com/jazzen-chen-4542ae |
| pm-ai-data-centre-3d-mdaman010 | prompt-motion.com | https://prompt-motion.com/mdaman010-e7226a |
| pm-aisa-api-key-promo | prompt-motion.com | https://prompt-motion.com/0xfemyn-e114d3 |
| pm-ajustacv-pro-pricing-promo | prompt-motion.com | https://prompt-motion.com/thayto-dev-44b911 |
| pm-allinvestview-product-promo | prompt-motion.com | https://prompt-motion.com/rammanq-f5a90f |
| pm-amazon-wholesale-pitch-video | prompt-motion.com | https://prompt-motion.com/ceowinkz-7c776b |
| pm-animated-agent-session-story | prompt-motion.com | https://prompt-motion.com/jake11moran-a269c4 |
| pm-animated-business-explainer | prompt-motion.com | https://prompt-motion.com/alex-prompter-1ea044 |
| pm-animated-short-about-bug | prompt-motion.com | https://prompt-motion.com/kamstudiolabs-c9bb28 |
| pm-animated-space-cartoon-episode | prompt-motion.com | https://prompt-motion.com/ryzoft-4f85bd |
| pm-anime-maid-dance-showreel | prompt-motion.com | https://prompt-motion.com/topi-003-b0e12c |
| pm-anime-robot-combining-sequence | prompt-motion.com | https://prompt-motion.com/allforbigfire-86ff3c |
| pm-backlink-audit-data-promo | prompt-motion.com | https://prompt-motion.com/palashbagchi11-0a4b6b |
| pm-ball-escaping-twelve-rings | prompt-motion.com | https://prompt-motion.com/kantamk-61f410 |
| pm-beat-synced-bouncing-3d | prompt-motion.com | https://prompt-motion.com/gorden-sun-041f56 |
| pm-bento-surf-product-video | prompt-motion.com | https://prompt-motion.com/bizibeast-10f264 |
| pm-black-hole-time-story | prompt-motion.com | https://prompt-motion.com/rebutonepress-810f78 |
| pm-blue-editorial-motion-showreel | prompt-motion.com | https://prompt-motion.com/fionntobin-97b7af |
| pm-bold-pilot-seo-promo | prompt-motion.com | https://prompt-motion.com/utopyaszx-1b2f94 |
| pm-bold-typographic-motion-showreel | prompt-motion.com | https://prompt-motion.com/motiondsgnr-9dcfa6 |
| pm-browser-automation-skill-launch | prompt-motion.com | https://prompt-motion.com/hqmank-7c61f1 |
| pm-celld-job-ownership-explainer | prompt-motion.com | https://prompt-motion.com/0xnfrith-5be616 |
| pm-chain-wtf-pitch-video | prompt-motion.com | https://prompt-motion.com/spearwtf-3c1fd1 |
| pm-chaotic-claude-pov-video | prompt-motion.com | https://prompt-motion.com/kloss-xyz-15182a |
| pm-chunku-product-promo | prompt-motion.com | https://prompt-motion.com/reyzostyle-b55864 |
| pm-chuseok-pixel-night-scene | prompt-motion.com | https://prompt-motion.com/hoyoyoda-3a5c08 |
| pm-cinetic-skill-launch-film | prompt-motion.com | https://prompt-motion.com/lexnlin-6161a6 |
| pm-claude-motion-design-reel-ghinaiya-nirmal | prompt-motion.com | https://prompt-motion.com/ghinaiya-nirmal-5d8fec |
| pm-claude-motion-design-reel-tequilafunks | prompt-motion.com | https://prompt-motion.com/tequilafunks-97f6c9 |
| pm-claude-motion-design-showreel-ayushunleashed | prompt-motion.com | https://prompt-motion.com/ayushunleashed-ece3e3 |
| pm-claude-motion-design-showreel-sudo-kiran | prompt-motion.com | https://prompt-motion.com/sudo-kiran-49176d |
| pm-claude-motion-designer-showreel-3xtihor | prompt-motion.com | https://prompt-motion.com/3xtihor-0f6911 |
| pm-claude-motion-designer-showreel-mrtanviir | prompt-motion.com | https://prompt-motion.com/mrtanviir-132457 |
| pm-claude-motion-designer-showreel-stephanlivera | prompt-motion.com | https://prompt-motion.com/stephanlivera-df17a2 |
| pm-claude-motion-reel-codestackr | prompt-motion.com | https://prompt-motion.com/codestackr-c071bf |
| pm-claude-self-intro-motion | prompt-motion.com | https://prompt-motion.com/1littlecoder-9fef89 |
| pm-claude-self-promo-spot | prompt-motion.com | https://prompt-motion.com/slvdev-64c45a |
| pm-cloudjoi-search-showcase | prompt-motion.com | https://prompt-motion.com/lester-tyy-f897f7 |
| pm-code-only-motion-design | prompt-motion.com | https://prompt-motion.com/johnsavage-ai-b091c0 |
| pm-collision-driven-music-machine | prompt-motion.com | https://prompt-motion.com/kamstudiolabs-447565 |
| pm-commotion-app-showreel | prompt-motion.com | https://prompt-motion.com/amol909s-27533e |
| pm-crux-motion-design-showreel | prompt-motion.com | https://prompt-motion.com/marouanegazouzi-6071d5 |
| pm-cycle-life-animation | prompt-motion.com | https://prompt-motion.com/loicrambo-ad6830 |
| pm-defi-saver-stop-motion | prompt-motion.com | https://prompt-motion.com/nikolajankovic-ce4ff4 |
| pm-deliberately-terrible-motion-showreel | prompt-motion.com | https://prompt-motion.com/henkpoley-3d3407 |
| pm-derivative-concept-explainer | prompt-motion.com | https://prompt-motion.com/linearuncle-5d2bae |
| pm-design-portfolio-video-reel | prompt-motion.com | https://prompt-motion.com/kikelopezdesign-7cc9e8 |
| pm-developer-portfolio-site-showreel | prompt-motion.com | https://prompt-motion.com/wani-shola-16ca7a |
| pm-distilbook-motion-explainer | prompt-motion.com | https://prompt-motion.com/sudo-kiran-b055de |
| pm-distilbook-motion-showreel-ajith-io | prompt-motion.com | https://prompt-motion.com/ajith-io-ea7f2d |
| pm-distilbook-motion-showreel-itisrazak | prompt-motion.com | https://prompt-motion.com/itisrazak-3ad902 |
| pm-distilbook-product-explainer-sudo-kiran | prompt-motion.com | https://prompt-motion.com/sudo-kiran-6609ed |
| pm-distilbook-product-video | prompt-motion.com | https://prompt-motion.com/ajith-io-c52e09 |
| pm-distilbook-promo-showreel | prompt-motion.com | https://prompt-motion.com/ajith-io-4c248f |
| pm-drone-emprit-showreel | prompt-motion.com | https://prompt-motion.com/ismailfahmi-557268 |
| pm-dub-promo-video | prompt-motion.com | https://prompt-motion.com/steventey-0d20e4 |
| pm-dubz-up-motion-showreel | prompt-motion.com | https://prompt-motion.com/devius-maximus-beab45 |
| pm-easing-morphing-showreel | prompt-motion.com | https://prompt-motion.com/roundtablespace-d3a1be |
| pm-email-tool-promo-reel | prompt-motion.com | https://prompt-motion.com/melvynx-6cde6c |
| pm-engraving-style-claude-ad | prompt-motion.com | https://prompt-motion.com/lexnlin-038035 |
| pm-enxovaly-baby-app-promo | prompt-motion.com | https://prompt-motion.com/gabrielbuzziv-4ff0c6 |
| pm-eyezon-100-users-thank | prompt-motion.com | https://prompt-motion.com/sudiyasa-f48ac9 |
| pm-fiery-samurai-kata | prompt-motion.com | https://prompt-motion.com/chrisjdimarco-f068db |
| pm-first-10-yellow-line | prompt-motion.com | https://prompt-motion.com/blueoctopusai-dd17bd |
| pm-fitters-bible-app-promo | prompt-motion.com | https://prompt-motion.com/adamdesgns-478d6d |
| pm-five-scroll-based-sections | prompt-motion.com | https://prompt-motion.com/ercankeskinx-ec2568 |
| pm-flexprice-motion-showreel | prompt-motion.com | https://prompt-motion.com/sudeepsd-1a3485 |
| pm-flowdrive-motion-showreel | prompt-motion.com | https://prompt-motion.com/manuelogomigo-f33ca9 |
| pm-four-seasons-train-window | prompt-motion.com | https://prompt-motion.com/itsolelehmann-e47532 |
| pm-frame-frame-launch-video | prompt-motion.com | https://prompt-motion.com/notdwd-7de38a |
| pm-full-stop-figure-sequence | prompt-motion.com | https://prompt-motion.com/hbcoop-de365c |
| pm-fundmycompute-platform-overview | prompt-motion.com | https://prompt-motion.com/jayscambler-3f8889 |
| pm-gene-spectra-promo | prompt-motion.com | https://prompt-motion.com/madebyjmayala-b9204d |
| pm-genvizu-product-launch | prompt-motion.com | https://prompt-motion.com/listudio-820c7b |
| pm-geometric-motion-designer-showreel | prompt-motion.com | https://prompt-motion.com/leonkohli-6dc01b |
| pm-gravitydex-anime-hype-edit | prompt-motion.com | https://prompt-motion.com/micheleharmonic-77628e |
| pm-history-ai-timeline | prompt-motion.com | https://prompt-motion.com/kloss-xyz-fe0c31 |
| pm-indian-civilisation-history-film | prompt-motion.com | https://prompt-motion.com/buildfastwithai-53234e |
| pm-jev-engineering-showreel | prompt-motion.com | https://prompt-motion.com/polydao-7a572b |
| pm-keyframe-motion-design-reel | prompt-motion.com | https://prompt-motion.com/grace-sunnyy-29bc61 |
| pm-kinetic-type-motion-showreel | prompt-motion.com | https://prompt-motion.com/topi-003-9ca6b5 |
| pm-kinetic-type-particle-showreel | prompt-motion.com | https://prompt-motion.com/m1n9-k7-ff9ab9 |
| pm-kinetic-type-self-portrait | prompt-motion.com | https://prompt-motion.com/souravbhar871-61f424 |
| pm-kinetic-type-showreel-itsuki-dev | prompt-motion.com | https://prompt-motion.com/itsuki-dev-10942d |
| pm-kinetic-type-showreel-zheke | prompt-motion.com | https://prompt-motion.com/zheke-38deff |
| pm-last-light-animated-short | prompt-motion.com | https://prompt-motion.com/faroukzy-9ff23e |
| pm-lead-notifi-product-ad | prompt-motion.com | https://prompt-motion.com/leadnotifi-e83f94 |
| pm-lidlezz-app-promo | prompt-motion.com | https://prompt-motion.com/cansincengiz-me-cf68dd |
| pm-lighthouse-keeper-silent-short | prompt-motion.com | https://prompt-motion.com/kamstudiolabs-0b0824 |
| pm-lightspark-social-promo-video | prompt-motion.com | https://prompt-motion.com/davidmarcus-a28a60 |
| pm-lism-css-1-0 | prompt-motion.com | https://prompt-motion.com/ddryo-loos-300829 |
| pm-litellm-promo-reel | prompt-motion.com | https://prompt-motion.com/misbahsy-80eaec |
| pm-mascot-referral-program-promo | prompt-motion.com | https://prompt-motion.com/paulo-kombucha-96431c |
| pm-mathematics-motion-showreel | prompt-motion.com | https://prompt-motion.com/math-files-39c9d0 |
| pm-matra-caption-app-promo | prompt-motion.com | https://prompt-motion.com/gautam-mer1-2ae354 |
| pm-moroccan-political-history-timeline | prompt-motion.com | https://prompt-motion.com/triglyceee-bd5b08 |
| pm-morphing-ui-states-loop | prompt-motion.com | https://prompt-motion.com/demonugc-4c5753 |
| pm-motion-design-showreel-safarkhanshuvo | prompt-motion.com | https://prompt-motion.com/safarkhanshuvo-ffd52d |
| pm-motion-design-showreel-samuel-spitz | prompt-motion.com | https://prompt-motion.com/samuel-spitz-974923 |
| pm-motion-designer-portrait-showreel | prompt-motion.com | https://prompt-motion.com/ndhabarde11-f155b4 |
| pm-motion-designer-resume-reel | prompt-motion.com | https://prompt-motion.com/raphaelaubryy-4b137e |
| pm-motion-designer-showreel-danilowm | prompt-motion.com | https://prompt-motion.com/danilowm-d3720d |
| pm-motion-designer-showreel-eyishazyer | prompt-motion.com | https://prompt-motion.com/eyishazyer-af035b |
| pm-motion-designer-showreel-hanifproduktif | prompt-motion.com | https://prompt-motion.com/hanifproduktif-54bdee |
| pm-motion-designer-showreel-himanshutwtxs | prompt-motion.com | https://prompt-motion.com/himanshutwtxs-5f4b43 |
| pm-motion-designer-showreel-kangaroohere | prompt-motion.com | https://prompt-motion.com/kangaroohere-b10f8d |
| pm-motion-designer-showreel-teslachartz | prompt-motion.com | https://prompt-motion.com/teslachartz-c58b32 |
| pm-motion-designer-showreel-vanshwtfff | prompt-motion.com | https://prompt-motion.com/vanshwtfff-db0466 |
| pm-motion-designer-showreel-zaqailo | prompt-motion.com | https://prompt-motion.com/zaqailo-212ad3 |
| pm-motion-techniques-showreel | prompt-motion.com | https://prompt-motion.com/lukasersil-0ed38e |
| pm-motionsites-one-million-visitors | prompt-motion.com | https://prompt-motion.com/viktoroddy-98c1d8 |
| pm-negroni-recipe-animation | prompt-motion.com | https://prompt-motion.com/ror-fly-9950f1 |
| pm-nohandslabs-brand-promo | prompt-motion.com | https://prompt-motion.com/robvjourney-ce3e1a |
| pm-ocrx-app-launch-video | prompt-motion.com | https://prompt-motion.com/mehul4795-4a7007 |
| pm-ondefica-app-motion-reel | prompt-motion.com | https://prompt-motion.com/jesscaroline7-1ff7cb |
| pm-ora-2-image-model | prompt-motion.com | https://prompt-motion.com/rossaxbt-3085b7 |
| pm-orange-dot-motion-system | prompt-motion.com | https://prompt-motion.com/ultimaxbt-bbebf5 |
| pm-org2html-product-showreel | prompt-motion.com | https://prompt-motion.com/kyonax-on-tech-aabc1d |
| pm-oscilloscope-style-studio-motion | prompt-motion.com | https://prompt-motion.com/rneayan-ea6129 |
| pm-overthinking-motion-study | prompt-motion.com | https://prompt-motion.com/gizakdag-cf4ae6 |
| pm-paper-style-product-launch | prompt-motion.com | https://prompt-motion.com/ik-builds-b8bdcf |
| pm-parenting-app-hype-video | prompt-motion.com | https://prompt-motion.com/francoxavier33-d2dfd2 |
| pm-particle-sphere-motion-reel | prompt-motion.com | https://prompt-motion.com/blue-clarity-ef56d0 |
| pm-pelican-riding-bicycle | prompt-motion.com | https://prompt-motion.com/axtonliu-0b861d |
| pm-personal-research-intro-reel | prompt-motion.com | https://prompt-motion.com/madhav-xo-f97f20 |
| pm-personal-skills-showreel | prompt-motion.com | https://prompt-motion.com/ibrahimwasim240-809370 |
| pm-photo-print-app-launch | prompt-motion.com | https://prompt-motion.com/twoclipping-221cab |
| pm-photo-retouch-app-promo | prompt-motion.com | https://prompt-motion.com/oliahmed205-3e31c4 |
| pm-photon-journey-from-sun | prompt-motion.com | https://prompt-motion.com/apoorvjain25-d24184 |
| pm-pixel-art-llm-history | prompt-motion.com | https://prompt-motion.com/pluginplay-3d4006 |
| pm-pixel-wizard-crypto-animation | prompt-motion.com | https://prompt-motion.com/0xevinho-3777d8 |
| pm-pixelup-labs-studio-showreel | prompt-motion.com | https://prompt-motion.com/arjunsh1607-93005d |
| pm-porco-rosso-sunset-dogfight | prompt-motion.com | https://prompt-motion.com/nft-chen-5f8bb0 |
| pm-portfolio-motion-reel | prompt-motion.com | https://prompt-motion.com/heyiammallik-e72d17 |
| pm-poster-breaking-its-frame | prompt-motion.com | https://prompt-motion.com/pankajkumar-dev-0bee87 |
| pm-product-intro-synced-music | prompt-motion.com | https://prompt-motion.com/bogdandragomir-35e024 |
| pm-prompt-motion-site-promo | prompt-motion.com | https://prompt-motion.com/antonio-kodheli-490109 |
| pm-prompting-mistakes-video-tutorial | prompt-motion.com | https://prompt-motion.com/henkvaness-0e06af |
| pm-psychedelic-hypnotic-eye-showreel | prompt-motion.com | https://prompt-motion.com/monokern-ade5b6 |
| pm-quetzal-social-app-reel | prompt-motion.com | https://prompt-motion.com/miskinho-443898 |
| pm-quickdesign-brand-promo | prompt-motion.com | https://prompt-motion.com/quickdesignio-dd93d0 |
| pm-recruiter-self-intro-reel | prompt-motion.com | https://prompt-motion.com/blushpetal795-0c85c2 |
| pm-recursion-explained-genres | prompt-motion.com | https://prompt-motion.com/emollick-8661a8 |
| pm-reddit-marketing-tool-launch | prompt-motion.com | https://prompt-motion.com/anthonyriera-9b1b2a |
| pm-reflex-brand-motion-reel | prompt-motion.com | https://prompt-motion.com/reflex-cloud-72ffe5 |
| pm-ren-app-launch-video | prompt-motion.com | https://prompt-motion.com/macrohou-33959d |
| pm-replica-symmetry-breaking-whiteboard | prompt-motion.com | https://prompt-motion.com/tak3sh8-be5012 |
| pm-risograph-studio-intro | prompt-motion.com | https://prompt-motion.com/rneayan-474bcf |
| pm-saas-launch-video | prompt-motion.com | https://prompt-motion.com/aschapmann-131210 |
| pm-saas-product-launch-video | prompt-motion.com | https://prompt-motion.com/xelandre-363f00 |
| pm-sahi-trading-terminal-reveal | prompt-motion.com | https://prompt-motion.com/dale-vaz-cc612a |
| pm-scrabble-tile-character-story | prompt-motion.com | https://prompt-motion.com/anilraok-eff262 |
| pm-second-brain-service-promo | prompt-motion.com | https://prompt-motion.com/theviableedge-9065be |
| pm-shadow-theatre-home-story | prompt-motion.com | https://prompt-motion.com/x4b47x-9cc84f |
| pm-shape-dot-motion-showreel | prompt-motion.com | https://prompt-motion.com/umangratani-57f86a |
| pm-shape-morphing-through-ui | prompt-motion.com | https://prompt-motion.com/twoclipping-5cba86 |
| pm-shin-majin-shiki-promo | prompt-motion.com | https://prompt-motion.com/majin-appsheet-2d3c1a |
| pm-shop-chatbot-mascot-promo | prompt-motion.com | https://prompt-motion.com/anas0ra-e57aea |
| pm-sketchbook-animals-come-alive | prompt-motion.com | https://prompt-motion.com/abderrahmen-g-9e8ed0 |
| pm-sotto-reading-app-explainer | prompt-motion.com | https://prompt-motion.com/1stnoel-c20a89 |
| pm-speech-built-as-architecture | prompt-motion.com | https://prompt-motion.com/gdgtify-287ddf |
| pm-spotify-product-film | prompt-motion.com | https://prompt-motion.com/brainextends-e19ac3 |
| pm-starry-night-cat-spotting | prompt-motion.com | https://prompt-motion.com/mandelduck-95fd08 |
| pm-steam-new-releases-news | prompt-motion.com | https://prompt-motion.com/gigabit-million-16b3a0 |
| pm-step-race-app-promo | prompt-motion.com | https://prompt-motion.com/marklaunches-3b9492 |
| pm-stock-analysis-app-promo | prompt-motion.com | https://prompt-motion.com/aistocksavvy-3fb9f5 |
| pm-studio-website-showreel | prompt-motion.com | https://prompt-motion.com/andginja-333d32 |
| pm-studio1-intro-showreel | prompt-motion.com | https://prompt-motion.com/astrodevil-3f2054 |
| pm-supademo-launch-video | prompt-motion.com | https://prompt-motion.com/jhylee95-e1152f |
| pm-supasito-launch-video | prompt-motion.com | https://prompt-motion.com/wozu-co-242285 |
| pm-superx-feature-release-teaser | prompt-motion.com | https://prompt-motion.com/robj3d3-b18fad |
| pm-sweetregret-app-update-reel | prompt-motion.com | https://prompt-motion.com/thilina-a-891c09 |
| pm-swiss-style-motion-showreel | prompt-motion.com | https://prompt-motion.com/levabashidze-2d713a |
| pm-synced-lyrics-motion-video | prompt-motion.com | https://prompt-motion.com/samaote-5e2fc2 |
| pm-talking-head-clip-edit | prompt-motion.com | https://prompt-motion.com/sab8a-364a5a |
| pm-tally-product-demo | prompt-motion.com | https://prompt-motion.com/visheshbaghell-3aba37 |
| pm-taxtello-bookkeeping-app-film | prompt-motion.com | https://prompt-motion.com/daniel-haida-8691d4 |
| pm-tengwang-pavilion-moonlit-river | prompt-motion.com | https://prompt-motion.com/demitiyageekzen-7770ad |
| pm-tennis-game-launch-video | prompt-motion.com | https://prompt-motion.com/deifosv-04e4d3 |
| pm-tented-image-gen-product | prompt-motion.com | https://prompt-motion.com/justincooperman-e7bbc4 |
| pm-three-js-skyraider-aircraft | prompt-motion.com | https://prompt-motion.com/buildfastwithai-ed9447 |
| pm-token-bucket-rate-limiter | prompt-motion.com | https://prompt-motion.com/parkerrex-1a54fe |
| pm-trezio-app-motion-reel | prompt-motion.com | https://prompt-motion.com/agonaliu-466a8f |
| pm-type-form-space-showreel | prompt-motion.com | https://prompt-motion.com/web3wesley-7bb108 |
| pm-typingmind-logo-reveal | prompt-motion.com | https://prompt-motion.com/tdinh-me-815acb |
| pm-ugc-ad-generator-promo | prompt-motion.com | https://prompt-motion.com/twoclipping-6dd14e |
| pm-uk-dubstep-track-ascii | prompt-motion.com | https://prompt-motion.com/rames-jusso-589f80 |
| pm-visual-guides-library-launch | prompt-motion.com | https://prompt-motion.com/techyoutbe-945b56 |
| pm-voice-agent-saas-launch | prompt-motion.com | https://prompt-motion.com/fractadev-149adc |
| pm-website-analyzer-product-promo | prompt-motion.com | https://prompt-motion.com/en-ra-81c6dd |
| pm-what-day-is-it | prompt-motion.com | https://prompt-motion.com/tankazunori0914-0fc886 |
| pm-what-happens-one-second | prompt-motion.com | https://prompt-motion.com/nolkeeg-bf062e |
| pm-what-is-git-explainer | prompt-motion.com | https://prompt-motion.com/yunn260414-60d996 |
| pm-white-russian-recipe-animation | prompt-motion.com | https://prompt-motion.com/sarut0bisasuke-cefa43 |
| pm-whiteboard-skill-tutorial | prompt-motion.com | https://prompt-motion.com/lemomo-ai-0d9cff |
| pm-youtube-transcript-product-ad | prompt-motion.com | https://prompt-motion.com/tstfully-0aa6b4 |
| vox-paper-collage-study | Ori Silver (MaxFusion) | https://x.com/OriSilver |

## Gold reel studies (library/videos/gold-*/)

The reels the factory is measured against. What ships of each is ours, under the product's licence (LICENSE): its catalog entry (meta.json) and our timing measurements (motion.json). Our beat-by-beat study of each reel (study.md) ships too: it is in our own words, with the narration reduced to each beat's gist and at most one short hook line quoted. The owner's raw notes (prompt.md), which quote the reels' voiceovers and captions, are not included. The reels themselves, their videos, hook strips and frames, are their creators' work and are not included: each machine fetches a reel itself from its public address, for study on that machine only (library/recipes.json): downloaded with the "Download reference films for study" setting on (the default), else viewed in the user's own Chrome for still frames (lib/filmView.js).

| Study | The reel's creator | Original |
| --- | --- | --- |
| gold-advice-pileup-into-calm-scan | Maryanne Alhallak (@malhalla06) | https://x.com/malhalla06/status/2088003399690420314 |
| gold-agent-game-walkthrough | Mahyad (@MahyadGhassemi) | https://x.com/MahyadGhassemi/status/2098086756054933755 |
| gold-antique-collage-lime-words | human___academy (@human___academy) | https://www.instagram.com/p/DbTxeqsBWST/ |
| gold-archival-noun-cover | HTX Studio (@htx_studio) | https://www.instagram.com/p/Dcv-DcDtZkV/ |
| gold-backstory-becomes-agent-context | Sahil Seth (@sahil_seth) | https://x.com/sahil_seth/status/2077793233653158168 |
| gold-before-after-editorial-panels | earn.edits (@earn.edits) | https://www.instagram.com/p/Deqg324ADME/ |
| gold-blaa-wall-to-overflow-meter | otso (@OtsoVeistera) | https://x.com/OtsoVeistera/status/2028908334657749332 |
| gold-blocked-strobe-quiet-proof | Will Hoppin (@willyhopps) | https://x.com/willyhopps/status/2085033689973711030 |
| gold-blur-masked-prop-cards | Kaloyan (@kaloyan.editor) | https://www.instagram.com/p/DekGW1-tCoi/ |
| gold-boiled-lettering-on-footage | jordans.archivess (@jordans.archivess) | https://www.instagram.com/p/DZsVuGdx2cE/ |
| gold-borrowed-voices-grid-tiles | Iza (@izadoesdev) | https://x.com/izadoesdev/status/2108216140610543810 |
| gold-boxed-type-world-flips | vinay.mp4 (@vinay_visuals.mp4) | https://www.instagram.com/p/DaRtIXwRkoE/ |
| gold-brief-to-marble-run | HyperFrames (@HyperFrames_) | https://x.com/HyperFrames_/status/2107149824189698558 |
| gold-but-therefore-cards | Kallaway (@kallawaymarketing) | https://www.instagram.com/p/DYXFMXYuqxH/ |
| gold-camera-never-stops | S_Tier-Content (@s_tiercontent) | https://www.instagram.com/p/DebvOZiMDmo/ |
| gold-center-coin-orbits | VeduBoi (@vedu_boi) | https://x.com/vedu_boi/status/2113927267558859147 |
| gold-chat-payoff-proof-cascade | Aiden (@aidenframes) | https://www.instagram.com/p/Dd7LoTKSsbT/ |
| gold-chore-panes-then-calm-cards | Aly Moursy (@alymoursy) | https://x.com/alymoursy/status/2112227566362992893 |
| gold-cinema-hook-capture-proof | Adish Jain ☕️ (@_adishj) | https://x.com/_adishj/status/1973432845436854418 |
| gold-claim-then-flight-to-dusk | Naman Pushp (@TheRealNamzoo) | https://x.com/TheRealNamzoo/status/2092232636270055650 |
| gold-collage-per-word-ideas | Marck Lund-Nielsen (@fakeplasticbrands) | https://www.instagram.com/p/DY5Wd1xu_44/ |
| gold-counter-to-dot-matrix-tease | Kailash S R (@kail.designs) | https://www.instagram.com/p/DbvxMwghtkA/ |
| gold-countup-to-flying-tasks | Building Kai (@buildingkai_) | https://www.instagram.com/p/DewCHBRgt5g/ |
| gold-deadpan-sketch-card-answers | CodeRabbit (@coderabbitai) | https://x.com/coderabbitai/status/2087525329132814524 |
| gold-each-feature-own-trick | dudu (@dudufolio) | https://x.com/dudufolio/status/2092337179607572694 |
| gold-edit-ab-handheld-drift | Metro Media House Edits (@editbymmh) | https://www.instagram.com/p/DcbRA_hhCVE/ |
| gold-error-named-live-coach | Sue (@suekhim) | https://x.com/suekhim/status/2060378988606878147 |
| gold-every-noun-gets-image | Chaitanya Bhati (@bhati_creates) | https://www.instagram.com/p/Dew79MWtAbb/ |
| gold-every-word-new-type-treatment | Entrepreneurs First (@join_ef) | https://www.instagram.com/reel/De9jibQsB-W/ |
| gold-fixed-window-chapter-demos | Bohdan Motion (@bohdanmotion) | https://x.com/bohdanmotion/status/2113801762687549743 |
| gold-framed-proof-diagram-claims | Varun Mayya (@thevarunmayya) | https://www.instagram.com/p/DePZYzRzsoh/ |
| gold-game-twist-then-career-proof | Attention Compound (@attentioncompound) | https://www.instagram.com/reel/De9yb6rMm2s/ |
| gold-giant-type-over-face | Soly (@solycreates) | https://www.instagram.com/p/Dew0mQstwLe/ |
| gold-gift-box-pipeline-tease | EarnEdits.com (@earn.edits) | https://www.instagram.com/p/DezENZFuBDN/ |
| gold-glass-ui-word-states | RENDER WITH ME (@render_with_me) | https://www.instagram.com/p/Deo7ayjiFVh/ |
| gold-glow-bar-type-stat-breakouts | Josue Javier Gil Barrios (@josue_edicion) | https://www.instagram.com/reel/De-DecTqaa0/ |
| gold-hand-made-look-in-code | repo.creative (@repo.creative) | https://www.instagram.com/p/DejU9heCtNh/ |
| gold-hold-base-swap-one-detail | Reve (@reve) | https://x.com/reve/status/2062260665121919101 |
| gold-hold-name-demo-offer | Mark™ (@thinkwithmark) | https://x.com/thinkwithmark/status/2054970441035354562 |
| gold-hosts-inside-synthetic-worlds | reactor (@reactorworld) | https://x.com/reactorworld/status/2060015607928819876 |
| gold-in-world-type-push | Edmund Tian (@edmund.tian) | https://www.instagram.com/p/DeSdtcKjR9I/ |
| gold-inserts-act-out-words | Zache Seno (@imzache) | https://www.instagram.com/p/DaLPOAxxltZ/ |
| gold-insult-into-proof-stack | Siddhanth Vengali (@thesiddvengali) | https://www.instagram.com/p/DXlkudREZLe/ |
| gold-lit-screens-carry-thesis | Prime Intellect (@PrimeIntellect) | https://x.com/PrimeIntellect/status/2074899489190785419 |
| gold-live-sketch-jargon-payoff | mrs. robot (@keyserfaty) | https://x.com/keyserfaty/status/2092679276168638954 |
| gold-locked-anchor-swapping-collage | Johannes Forseth (@forseth.ai) | https://www.instagram.com/p/DeDmBybCIqb/ |
| gold-locked-face-morphing-worlds | Joon Sung Park (@joon_s_pk) | https://x.com/joon_s_pk/status/2022023097017421874 |
| gold-locked-frame-clip-collage | Amiri (@amiri.vp) | https://www.instagram.com/p/DemTsp1tLCa/ |
| gold-log-flood-to-live-page | Michael Makarov (@micmakarov) | https://x.com/micmakarov/status/2113007033872167322 |
| gold-lowpoly-3d-sitcom | Poly (@agentpoly) | https://www.instagram.com/p/DekBhg6y3x1/ |
| gold-manifesto-word-per-image | Roy Rayfer (@royrayfer) | https://www.instagram.com/p/DdCmsxptRdM/ |
| gold-maze-wall-to-shortcut | Advaiyt Sane (@advaiytsane) | https://x.com/advaiytsane/status/2100668011673731441 |
| gold-medium-flips-shape-match | Sayantan Saha (@sayantan_visuals) | https://www.instagram.com/p/DdEXKX7ICIG/ |
| gold-memory-frame-opens-to-now | Shreyas Bhardwaj (@shreyasbhardwj) | https://x.com/shreyasbhardwj/status/2110069013384773741 |
| gold-metaphor-object-per-sentence | Tenbo Labs (@tenbolabs) | https://www.instagram.com/p/DbIJUv4I3P0/ |
| gold-mock-crime-victim-tags | Akash Anand (@realAkashAnand) | https://x.com/realAkashAnand/status/2110007145639072128 |
| gold-money-flipbook-chronology | Kon Abhinav (@konabhinav) | https://www.instagram.com/p/Da2tCdfxI-r/ |
| gold-mystery-box-three-loops | Zain Javaid (@zainmfj) | https://x.com/zainmfj/status/2107146556176798081 |
| gold-node-code-product-flash | QuiverAI (@QuiverAI) | https://x.com/QuiverAI/status/2100295136261349802 |
| gold-noise-pileup-calm-product | Alok Bishoyi (@alokbishoyi97) | https://x.com/alokbishoyi97/status/2110022808092967160 |
| gold-noun-matched-real-assets | mediatech.gtm (@mediatech.gtm) | https://www.instagram.com/p/Detj5GoPZpr/ |
| gold-numbers-as-objects | Tenbō Labs (@tenbolabs) | https://www.instagram.com/p/DerOn9PoOcl/ |
| gold-one-field-swapping-cutouts | RITURAJ DAS (@rit2raj_das) | https://www.instagram.com/p/DcTmMYVzWlP/ |
| gold-one-real-evidence-per-claim | Money Mind (@moneymindnews) | https://www.instagram.com/p/DbXMfkLFRnS/ |
| gold-outer-holds-inner-swaps | Nikhil Kumar (@finish.edits) | https://www.instagram.com/p/DeyegA0I0MR/ |
| gold-paddle-handoff-stat-callouts | Lamb Labs (YC S26) (@LambLabs) | https://x.com/LambLabs/status/2084692794388418746 |
| gold-papercraft-dioramas | Alex AI (@nocodealex) | https://www.instagram.com/p/DeqBxOIkfq0/ |
| gold-parallax-from-one-photo | Pratham (@prathm_edition) | https://www.instagram.com/p/DbvL7jFxG4x/ |
| gold-past-glory-empty-cabs | Noah Schochet (@noah_schochet) | https://x.com/noah_schochet/status/2077044441978737104 |
| gold-path-drawn-camera-flights | World Labs (@theworldlabs) | https://x.com/theworldlabs/status/2094839756329041984 |
| gold-pinned-button-restyle-flurry | Mosy / Motion Designer (@mosycreate) | https://www.instagram.com/reel/Dbk_ON0AjWD/ |
| gold-pinned-caption-film-cuts | Hackyard (@the.hackyard) | https://www.instagram.com/reel/De7GHYYS6CW/ |
| gold-pixel-avatar-word-sync | Hamed Tavakoli (@hamedtavakoliht) | https://www.instagram.com/p/DdUBJI6MqJn/ |
| gold-pixel-objects-perform-thesis | Pick Us (@pick_us_1) | https://www.instagram.com/p/DeyEjtwyySy/ |
| gold-planet-metaphor-under-ui | Kendel.jpg (@kendel4204) | https://www.instagram.com/reel/DetjTlwtBCj/ |
| gold-press-stack-click-demo | Aida Baradari (@aidaxbaradari) | https://x.com/aidaxbaradari/status/2028864606568067491 |
| gold-progress-bar-proof-hold | Matija Milenovic (@mat_milenovic) | https://x.com/mat_milenovic/status/2082155786994962489 |
| gold-question-three-symbols | delltoro (@delltoro) | https://www.instagram.com/p/DerAsHjNlUg/ |
| gold-real-app-capture-proof | Austin Marchese (@austin.marchese) | https://www.instagram.com/p/DeAne_MjMoi/ |
| gold-ritual-bookend-lived-demos | Ato AI (@heyato_ai) | https://x.com/heyato_ai/status/2095167624229626164 |
| gold-same-number-two-outcomes | Evan Thompson (@officialevanthompson) | https://www.instagram.com/p/DepuIDpRNjn/ |
| gold-scatter-collapses-to-order | Anmol (@anmoldoesmotion) | https://www.instagram.com/p/Dcn6EINyzaa/ |
| gold-scramble-nouns-wire-into-graph | AB Babaei (@ab.workss) | https://www.instagram.com/reel/De9z-7LN1H_/ |
| gold-selfie-cut-to-monitor | Roy Rayfer (@royrayfer) | https://www.instagram.com/p/DdMzTkmtbmD/ |
| gold-silent-film-builds-itself | Marcos Rico Peng (@Marcos12345rico) | https://x.com/Marcos12345rico/status/2067264877463261400 |
| gold-sky-home-base-tour | Miftahul Islam (@miftahul_islam_efaz) | https://www.instagram.com/p/DePX9XMgDXx/ |
| gold-sound-off-feels-dead | sam.john.creates (@sam.john.creates) | https://www.instagram.com/p/DeelG70o731/ |
| gold-story-lens-diagrams | Kallaway (@kallawaymarketing) | https://www.instagram.com/p/DcdtT_tuip2/ |
| gold-strobe-and-hold-cut-rhythm | Sayantan Saha (@sayantan_visuals) | https://www.instagram.com/p/Dd_n-DjoF8J/ |
| gold-timer-ring-race-payoff | Yousef (@yousefhll) | https://x.com/yousefhll/status/2079620440038002750 |
| gold-trash-then-task-trace | jun (@hyojun_at) | https://x.com/hyojun_at/status/2069497198879048131 |
| gold-type-roles-and-stickers | Shebbaz Chhabra (@shebbazchhabra81) | https://www.instagram.com/p/Dc8LCIuRyMN/ |
| gold-ui-job-to-count-lock | Sam Blond (@samdblond) | https://x.com/samdblond/status/2092279738396201023 |
| gold-villain-numbers-on-paper | Vidiotics (@vidiotics) | https://www.instagram.com/p/Ddl0eBbN4d5/ |
| gold-voice-point-home-demo | Matic Robots (@maticrobots) | https://x.com/maticrobots/status/2087962897267990915 |
| gold-wall-of-real-reels | peter.visuals (@peter.visuals) | https://www.instagram.com/p/DeHfg98vhjh/ |
| gold-word-synced-editorial-collage | Asylum Decoded (@asylum_decoded) | https://www.instagram.com/p/Dd1ZisSMjoZ/ |

## Source frames (library/sources/)

Stills of the projects named below, used as reference images. Each shows work licensed as stated; licence texts are in the folders listed.

| Folder | Project | Licence | Licence text |
| --- | --- | --- | --- |
| sources/anatomy/ | wheresryan22/anatomy | MIT | library/repos/anatomy/LICENSE |
| sources/animate/ | cth9191/animate | MIT | library/repos/animate/LICENSE |
| sources/awesome-ai-motion/ | gongnyang/awesome-ai-motion; its clips are original and MIT per ATTRIBUTIONS.md | MIT | library/repos/awesome-ai-motion/LICENSE |
| sources/html-anime/ | blixvip/html-anime | MIT | library/repos/html-anime/LICENSE |
| sources/hyperframes/ | heygen-com/hyperframes (HeyGen), frames we rendered from its registry examples vignelli, stagger-lattice, us-map-bubble (map data: us-atlas, ISC, from US Census Bureau shapes), apple-money-count (by Stronkter), conic-progress-ring, bar-chart-race, data-chart and ai-chat-reveal (by Miao Yang) at commit 53e1dfc | Apache-2.0 | library/licences/Apache-2.0.txt |
| sources/lucide/ | lucide-icons/lucide, icon set image | ISC | library/licences/ISC-lucide.txt |
| sources/motion-graphics/ | Barty-Bart/motion-graphics | MIT | library/repos/motion-graphics/LICENSE |
| sources/pdoom-video/ | mexicat/pdoom-video, stills of its code-rendered film | MIT | library/licences/MIT-pdoom-video.txt |
| sources/perfect-freehand/ | steveruizok/perfect-freehand | MIT | engine/src/engine/vendor/perfect-freehand/LICENSE |
| sources/remocn/ | Remocn/remocn | MIT | library/licences/MIT-remocn.txt |
| sources/roughjs/ | rough-stuff/rough | MIT | engine/src/engine/vendor/roughjs/LICENSE |
| sources/three-edge-projection/ | gkjohnson/three-edge-projection | MIT | library/licences/MIT-three-edge-projection.txt |
| sources/video-shotcraft/ | Vincentwei1021/video-shotcraft | Apache-2.0 | library/licences/Apache-2.0.txt |

## Fonts

| Font | Author / copyright | Licence | Licence text |
| --- | --- | --- | --- |
| Anybody (engine/fonts: Anybody-VF.ttf, AnybodyItalic-VF.ttf, Anybody-w1000-300.ttf, Anybody-w1000-500.ttf, Anybody-w1000-700.ttf, Anybody-w1000-900.ttf, Anybody-w1125-300.ttf, Anybody-w1125-500.ttf, Anybody-w1125-700.ttf,...) | Copyright 2020 The Anybody Project Authors (https://github.com/Etcetera-Type-Co/Anybody) | SIL OFL-1.1 | engine/fonts/LICENSE-Anybody.txt |
| Anton (engine/fonts: Anton-Regular.ttf) | Copyright 2020 The Anton Project Authors (https://github.com/googlefonts/AntonFont.git) | SIL OFL-1.1 | engine/fonts/LICENSE-Anton.txt |
| Bodoni Moda (engine/fonts: BodoniModa-500.ttf, BodoniModa-700.ttf, BodoniModaItalic-500.ttf, BodoniModaItalic-700.ttf) | Copyright 2020 The Bodoni Moda Project Authors (https://github.com/indestructible-type/Bodoni) | SIL OFL-1.1 | engine/fonts/LICENSE-BodoniModa.txt |
| Gloock (engine/fonts: Gloock-Regular.ttf) | Copyright 2022 The Gloock Project Authors (https://github.com/duartp/gloock) | SIL OFL-1.1 | engine/fonts/LICENSE-Gloock.txt |
| Basteleur (engine/fonts: Basteleur-Bold.ttf, Basteleur-Moonlight.ttf) | Copyright (c) 2021, Keussel (www.keussel.studio), with Reserved Font Name Basteleur | SIL OFL-1.1 | engine/fonts/LICENSE-Basteleur.txt |
| Caprasimo (engine/fonts: Caprasimo-Regular.ttf) | Copyright 2023 The Caprasimo Project Authors (https://github.com/docrepair-fonts/caprasimo-fonts) | SIL OFL-1.1 | engine/fonts/LICENSE-Caprasimo.txt |
| Bagel Fat One (engine/fonts: BagelFatOne-Regular.ttf) | Copyright 2022 The Bagel Fat Project Authors (https://github.com/JAMO-TYPEFACE/BagelFat) | SIL OFL-1.1 | engine/fonts/LICENSE-BagelFatOne.txt |
| Carattere (engine/fonts: Carattere-Regular.ttf) | Copyright 2020 The Carattere Project Authors (https://github.com/googlefonts/carattere) | SIL OFL-1.1 | engine/fonts/LICENSE-Carattere.txt |
| Yellowtail (engine/fonts: Yellowtail-Regular.ttf) | Copyright (c) 2011 by Brian J. Bonislawsky DBA Astigmatic (AOETI) | Apache-2.0 | engine/fonts/LICENSE-Yellowtail.txt |
| Permanent Marker (engine/fonts: PermanentMarker-Regular.ttf) | Copyright (c) 2010 by Font Diner, Inc. | Apache-2.0 | engine/fonts/LICENSE-PermanentMarker.txt |
| Gaegu (engine/fonts: Gaegu-Bold.ttf, Gaegu-Regular.ttf) | Copyright 2018 The Gaegu Project Authors | SIL OFL-1.1 | engine/fonts/LICENSE-Gaegu.txt |
| Martian Mono (engine/fonts: MartianMono-300.ttf, MartianMono-400.ttf, MartianMono-500.ttf, MartianMono-600.ttf, MartianMono-700.ttf) | Copyright 2020 The Martian Mono Project Authors (https://github.com/evilmartians/mono) | SIL OFL-1.1 | engine/fonts/LICENSE-MartianMono.txt |
| CMU Serif (engine/fonts: CMUSerif-Roman.ttf, CMUSerif-Italic.ttf) | Copyright (C) 2003-2009, Andrey V. Panov, with Reserved Font Family Name "Computer Modern Unicode fonts"; after Donald E. Knuth's Computer Modern | SIL OFL-1.1 | engine/fonts/LICENSE-CMUSerif.txt |
| Courier Prime (engine/fonts: CourierPrime-Bold.ttf, CourierPrime-Italic.ttf, CourierPrime-Regular.ttf) | Copyright 2015 The Courier Prime Project Authors (https://github.com/quoteunquoteapps/CourierPrime) | SIL OFL-1.1 | engine/fonts/LICENSE-CourierPrime.txt |
| Special Elite (engine/fonts: SpecialElite-Regular.ttf) | Copyright (c) 2010 Brian J. Bonislawsky DBA Astigmatic (AOETI) | Apache-2.0 | engine/fonts/LICENSE-SpecialElite.txt |
| Mona Sans (engine/fonts: MonaSans-VF.ttf, unmodified) | Copyright 2022 The Mona Sans Project Authors (https://github.com/github/mona-sans), with Reserved Font Name "Mona" | SIL OFL-1.1 | engine/fonts/LICENSE-MonaSans.txt |
| Schibsted Grotesk (engine/fonts: SchibstedGrotesk-VF.ttf, SchibstedGrotesk-700.ttf, its wght 700 instance) | Copyright 2023 The Schibsted-Grotesk Project Authors (https://github.com/schibsted/schibsted-grotesk) | SIL OFL-1.1 | engine/fonts/LICENSE-SchibstedGrotesk.txt |
| Atkinson Hyperlegible Next (engine/fonts: AtkinsonHyperlegibleNext-VF.ttf, AtkinsonHyperlegibleNext-700.ttf, its wght 700 instance) | Copyright 2020-2024 The Atkinson Hyperlegible Next Project Authors (https://github.com/googlefonts/atkinson-hyperlegible-next) | SIL OFL-1.1 | engine/fonts/LICENSE-AtkinsonHyperlegibleNext.txt |
| Source Serif 4 (engine/fonts: SourceSerif4-VF.ttf, unmodified) | Copyright 2014-2021 Adobe Systems Incorporated (http://www.adobe.com/), with Reserved Font Name 'Source' | SIL OFL-1.1 | engine/fonts/LICENSE-SourceSerif4.txt |
| League Gothic (engine/fonts: LeagueGothic-VF.ttf, unmodified) | Copyright 2020 The League Gothic Project Authors (https://github.com/theleagueof/league-gothic) | SIL OFL-1.1 | engine/fonts/LICENSE-LeagueGothic.txt |
| Commit Mono (engine/fonts: CommitMono-400.ttf, CommitMono-700.ttf, unmodified) | Copyright 2023 Commit Mono authors (https://github.com/eigilnikolajsen/commit-mono) | SIL OFL-1.1 | engine/fonts/LICENSE-CommitMono.txt |
| Noto Serif Display (engine/fonts: NotoSerifDisplay-VF.ttf, unmodified) | Copyright 2012 Google Inc. (the Noto Project Authors) | SIL OFL-1.1 | engine/fonts/LICENSE-NotoSerifDisplay.txt |
| Tektur (engine/fonts: Tektur-VF.ttf) | Copyright 2023 The Tektur Project Authors (https://www.github.com/hyvyys/Tektur) | SIL OFL-1.1 | engine/fonts/LICENSE-Tektur.txt |
| Sarpanch (engine/fonts: Sarpanch-Bold.ttf) | Copyright (c) 2014, Indian Type Foundry (info@indiantypefoundry.com) | SIL OFL-1.1 | engine/fonts/LICENSE-Sarpanch.txt |
| Reem Kufi (engine/fonts: ReemKufi-VF.ttf) | Copyright 2015-2022 The Reem Kufi Project Authors (https://github.com/aliftype/reem-kufi), with Reserved Font Name "Josefin Sans" | SIL OFL-1.1 | engine/fonts/LICENSE-ReemKufi.txt |
| Secular One (engine/fonts: SecularOne-Regular.ttf) | Copyright 2016 The Secular One Project Authors (https://github.com/googlefonts/secular) | SIL OFL-1.1 | engine/fonts/LICENSE-SecularOne.txt |
| Chakra Petch (engine/fonts: ChakraPetch-Bold.ttf) | Copyright 2018 The Chakra Petch Project Authors (https://github.com/m4rc1e/Chakra-Petch.git) | SIL OFL-1.1 | engine/fonts/LICENSE-ChakraPetch.txt |
| Dela Gothic One (engine/fonts: DelaGothicOne-Regular.ttf) | Copyright 2020 The Dela Gothic Project Authors (https://github.com/syakuzen/DelaGothic) | SIL OFL-1.1 | engine/fonts/LICENSE-DelaGothicOne.txt |
| ZCOOL QingKe HuangYou (engine/fonts: ZCOOLQingKeHuangYou-Han.ttf) | Copyright 2018 The ZCOOL QingKe HuangYou Project Authors (https://www.github.com/googlefonts/zcool-qingke-huangyou) | SIL OFL-1.1 | engine/fonts/LICENSE-ZCOOLQingKeHuangYou.txt |
| Black Han Sans (engine/fonts: BlackHanSans-Regular.ttf) | Copyright 2015 The Black Han Sans Project Authors (https://github.com/zesstype/Black-Han-Sans) | SIL OFL-1.1 | engine/fonts/LICENSE-BlackHanSans.txt |
| Big Shoulders Display (engine/fonts: BigShouldersDisplay-VF.ttf, unmodified) | Copyright 2019 The Big Shoulders Project Authors (https://github.com/xotypeco/big_shoulders) | SIL OFL-1.1 | engine/fonts/LICENSE-BigShouldersDisplay.txt |
| Unbounded (engine/fonts: Unbounded-VF.ttf, unmodified) | Copyright 2022 The Unbounded Project Authors (https://github.com/googlefonts/unbounded) | SIL OFL-1.1 | engine/fonts/LICENSE-Unbounded.txt |
| Sofia Sans Extra Condensed (engine/fonts: SofiaSansExtraCondensed-VF.ttf, SofiaSansExtraCondensedItalic-VF.ttf, unmodified) | Copyright 2019 The Sofia Sans Project Authors (https://github.com/lettersoup/Sofia-Sans) | SIL OFL-1.1 | engine/fonts/LICENSE-SofiaSansExtraCondensed.txt |
| Antonio (engine/fonts: Antonio-VF.ttf, unmodified) | Copyright 2013 The Antonio Project Authors (https://github.com/googlefonts/antonioFont) | SIL OFL-1.1 | engine/fonts/LICENSE-Antonio.txt |
| Gasoek One (engine/fonts: GasoekOne-Regular.ttf, unmodified) | Copyright 2022 The Gasoek Project Authors (https://github.com/JAMO-TYPEFACE/Gasoek) | SIL OFL-1.1 | engine/fonts/LICENSE-GasoekOne.txt |
| Newsreader (engine/fonts: Newsreader-VF.ttf, NewsreaderItalic-VF.ttf, unmodified) | Copyright 2020 The Newsreader Project Authors (http://github.com/productiontype/Newsreader) | SIL OFL-1.1 | engine/fonts/LICENSE-Newsreader.txt |
| Besley (engine/fonts: Besley-VF.ttf, BesleyItalic-VF.ttf, unmodified) | Copyright 2020 The Besley Project Authors (https://github.com/indestructible-type/Besley) | SIL OFL-1.1 | engine/fonts/LICENSE-Besley.txt |
| Young Serif (engine/fonts: YoungSerif-Regular.ttf, unmodified) | Copyright 2023 The Young Serif Project Authors (https://github.com/noirblancrouge/YoungSerif) | SIL OFL-1.1 | engine/fonts/LICENSE-YoungSerif.txt |
| Libre Caslon Display (engine/fonts: LibreCaslonDisplay-Regular.ttf, unmodified) | Copyright 2012 The Libre Caslon Display Authors (https://github.com/impallari/Libre-Caslon-Display) | SIL OFL-1.1 | engine/fonts/LICENSE-LibreCaslonDisplay.txt |
| Wittgenstein (engine/fonts: Wittgenstein-VF.ttf, WittgensteinItalic-VF.ttf, unmodified) | Copyright 2023 The Wittgenstein Project Authors (https://github.com/jrgdrs/Wittgenstein) | SIL OFL-1.1 | engine/fonts/LICENSE-Wittgenstein.txt |
| Hanken Grotesk (engine/fonts: HankenGrotesk-VF.ttf, HankenGroteskItalic-VF.ttf, unmodified) | Copyright 2021 The Hanken Grotesk Project Authors (https://github.com/marcologous/hanken-grotesk) | SIL OFL-1.1 | engine/fonts/LICENSE-HankenGrotesk.txt |
| Host Grotesk (engine/fonts: HostGrotesk-VF.ttf, HostGroteskItalic-VF.ttf, unmodified) | Copyright 2023 The Host Grotesk Project Authors (https://github.com/Element-Type/HostGrotesk) | SIL OFL-1.1 | engine/fonts/LICENSE-HostGrotesk.txt |
| Funnel Display (engine/fonts: FunnelDisplay-VF.ttf, unmodified) | Copyright 2024 The Funnel Project Authors (https://github.com/Dicotype/Funnel) | SIL OFL-1.1 | engine/fonts/LICENSE-FunnelDisplay.txt |
| Onest (engine/fonts: Onest-VF.ttf, unmodified) | Copyright 2021 The Onest Project Authors (https://github.com/googlefonts/onest) | SIL OFL-1.1 | engine/fonts/LICENSE-Onest.txt |
| Rethink Sans (engine/fonts: RethinkSans-VF.ttf, RethinkSansItalic-VF.ttf, unmodified) | Copyright 2022 The Rethink Sans Project Authors (https://github.com/hans-thiessen/Rethink-Sans) | SIL OFL-1.1 | engine/fonts/LICENSE-RethinkSans.txt |
| Spline Sans Mono (engine/fonts: SplineSansMono-VF.ttf, SplineSansMonoItalic-VF.ttf, unmodified) | Copyright 2022 The Spline Sans Mono Project Authors (https://github.com/SorkinType/SplineSansMono) | SIL OFL-1.1 | engine/fonts/LICENSE-SplineSansMono.txt |
| Fragment Mono (engine/fonts: FragmentMono-Regular.ttf, FragmentMono-Italic.ttf, unmodified) | Copyright 2022 The Fragment-Mono Project Authors (https://github.com/weiweihuanghuang/fragment-mono) | SIL OFL-1.1 | engine/fonts/LICENSE-FragmentMono.txt |
| STIX Two Text (engine/fonts: STIXTwoText-VF.ttf, STIXTwoTextItalic-VF.ttf, unmodified) | Copyright 2001-2021 The STIX Fonts Project Authors (https://github.com/stipub/stixfonts), with Reserved Font Name "TM Math"; STIX Fonts is a trademark of The Institute of Electrical and Electronics Engineers, Inc. | SIL OFL-1.1 | engine/fonts/LICENSE-STIXTwoText.txt |
| Jost (engine/fonts: Jost-VF.ttf, JostItalic-VF.ttf, unmodified) | Copyright 2020 The Jost Project Authors (https://github.com/indestructible-type) | SIL OFL-1.1 | engine/fonts/LICENSE-Jost.txt |
| Rubik (engine/fonts: Rubik-VF.ttf, RubikItalic-VF.ttf, unmodified) | Copyright 2015 The Rubik Project Authors (https://github.com/googlefonts/rubik) | SIL OFL-1.1 | engine/fonts/LICENSE-Rubik.txt |
| Caveat (engine/fonts: Caveat-VF.ttf, unmodified) | Copyright 2014 The Caveat Project Authors (https://github.com/googlefonts/caveat) | SIL OFL-1.1 | engine/fonts/LICENSE-Caveat.txt |
| Reenie Beanie (engine/fonts: ReenieBeanie-Regular.ttf, unmodified) | Copyright (c) 2010, James Grieshaber (james@typeco.com) | SIL OFL-1.1 | engine/fonts/LICENSE-ReenieBeanie.txt |
| Geologica (engine/fonts: Geologica-VF.ttf, unmodified) | Copyright 2020 The Geologisk Project Authors (https://github.com/monokromskriftforlag/geologisk) | SIL OFL-1.1 | engine/fonts/LICENSE-Geologica.txt |
| Doto (engine/fonts: Doto-VF.ttf, unmodified) | Copyright 2024 The Doto Project Authors (https://github.com/oliverlalan/Doto) | SIL OFL-1.1 | engine/fonts/LICENSE-Doto.txt |
| Workbench (engine/fonts: Workbench-VF.ttf, unmodified) | Copyright 2021 The Workbench Project Authors (https://github.com/jenskutilek/homecomputer-fonts) | SIL OFL-1.1 | engine/fonts/LICENSE-Workbench.txt |
| Pixelify Sans (engine/fonts: PixelifySans-VF.ttf, unmodified) | Copyright 2021 The Pixelify Sans Project Authors (https://github.com/eifetx/Pixelify-Sans) | SIL OFL-1.1 | engine/fonts/LICENSE-PixelifySans.txt |
| Grenze Gotisch (engine/fonts: GrenzeGotisch-VF.ttf, unmodified) | Copyright 2020 The Grenze Gotisch Project Authors (https://github.com/Omnibus-Type/Grenze-Gotisch) | SIL OFL-1.1 | engine/fonts/LICENSE-GrenzeGotisch.txt |
| EMS Allure, Felix, Osmotron, Readability, Tech (engine/fonts/stroke) | Sheldon B. Michaels; SVG conversion Windell H. Oskay (Evil Mad Scientist); derivatives of Google fonts (Architects Daughter, Felipa and others) named in each file | SIL OFL-1.1 | notice in each SVG's metadata; OFL text in library/licences/OFL-1.1.txt |
| Hershey Sans 1, Script 1, Serif Med (engine/fonts/stroke) | Dr. A. V. Hershey (U.S. National Bureau of Standards); format by James Hurt, Cognition, Inc.; SVG by Windell H. Oskay | Hershey Fonts licence (any purpose if these acknowledgements stay with the font data) | notice in each SVG's metadata |

## Code vendored into the engine

| Part | Author / copyright | Licence | Licence text |
| --- | --- | --- | --- |
| perfect-freehand (vendored; its getStroke with its own options and its simulated pressure, run on a hand's timeline, is engine/src/engine/graphics/ink.ts's 'freehand' pen and 'pen' look) | Copyright (c) 2021 Stephen Ruiz Ltd | MIT | engine/src/engine/vendor/perfect-freehand/LICENSE |
| rough.js (vendored; its generator's outlines, second pass and hachure and cross-hatch fills at its page scale are engine/src/engine/graphics/ink.ts's 'rough' pen and look) | Copyright (c) 2019 Preet Shihn | MIT | engine/src/engine/vendor/roughjs/LICENSE |
| drawn-by-code (ported into engine/src/engine/graphics/ink.ts: line weight and taper, hand hatch, contour hand, boil, charcoal tooth, marker fill, misregistration) | Copyright (c) 2026 illodev | MIT | engine/src/engine/vendor/drawn-by-code/LICENSE |
| claude-drawing-skill (ported into engine/src/engine/graphics/ink.ts: watercolor.py's glaze, wet edge, granulation and blooms; drybrush.py's brush frame, lanes, tines and scumble; linocut.py's block, salt, halo and V-gouge cuts; editorial.py's grain, misregistration and halftone shade; lib/core.py's paper tooth; cyanotype.py's coat and pale prints; and into engine/src/scenes/example-ink.ts: drybrush.py's head, glasses, beard, hand, jacket, bowl, bottle and cup, editorial_ideas.py's walking figure) | Copyright (c) 2026 cloveric | MIT | engine/src/engine/vendor/claude-drawing-skill/LICENSE |
| paint-mv-skills (ported into engine/src/engine/graphics/ink.ts: the stage-by-stage reveal (masses, shapes, detail, texture) and the paper grain over the frame, from its techniques.md) | Copyright (c) 2026 lintsinghua | MIT | engine/src/engine/vendor/paint-mv-skills/LICENSE |
| ascii.rest (github.com/bas3line/ascii; ported into engine/src/engine/graphics/ascii.ts from src/kit/image.ts (2x4 block sampling, shade and logo styles, k-means palette, lift), glyphs.ts (the glyph table), field.ts (field geometry and shading), fx.ts (glint, scan, glitch, dissolve, typeIn), core.ts (hash, value noise, Bayer dither, ramps), math.ts (scatter, twinkle) and examples/kit (field-plasma, field-sea, field-storm, math-starfield, fx-custom-reflection)) | Copyright (c) 2026 bas3line | MIT | engine/src/engine/vendor/ascii-rest/LICENSE |
| Remocn (github.com/Remocn/remocn; ported into engine/src/engine/graphics/agent.ts and code.ts: agent-run's timeline, token bursts, spinner and scroll (16 frames ahead, 24 to move); into engine/src/engine/graphics/statement.ts glyphFlight: kinetic-morph-text's glyph pairing, bezier(.65, 0, .25, 1), stagger and echoes; into engine/src/scenes/example-letters.ts: kinetic-morph-text's phrase timeline, one flight a phrase) | Copyright (c) 2026 Remocn | MIT | library/licences/MIT-remocn.txt |
| video-shotcraft's freeze-annotate (github.com/Vincentwei1021/video-shotcraft, demos/rhythm/speed-ramp-freeze/FreezeAnnotateReal.tsx; ported into engine/src/scenes/example-freeze.ts: the porcelain stage and cobalt marker of demos/_fixtures/Look.tsx, the card rail's 600 px card and 52 px gap (at 1.27x), its flow at 26 px a frame, the freeze, lift and drain, the ring (around the held card at 1.2 x 1.03 by 1.22 x 1.03 when its picture is not read), the arrow, note and underline timings, the comment pin and the 22-frame smootherstep thaw; and into engine/src/engine/graphics/source.ts: SHOT (its Polish EASE), ringPoints, markerNote, heldFrame, liveChip, timecode, commentPin) | Copyright 2026 Wei Yihao | Apache-2.0 (no NOTICE file) | library/licences/Apache-2.0.txt |
| video-shotcraft's voice-waveform-live (github.com/Vincentwei1021/video-shotcraft, demos/interaction/voice-waveform-live/VoiceWaveformLive.tsx; ported into engine/src/engine/graphics/voice.ts and engine/src/scenes/example-voice.ts: the 'sand' look and stage of demos/_fixtures/Look.tsx, the 64-bar wave (1.6 frames a sample, the talk envelope, value noise, sin^0.8 weight, jitter, 6 px dots), the capsule, mic rings and send button, the transcript's blur-in and terracotta-to-ink words, the caret, the bubble and the sent line, with Polish.tsx's EASE) | Copyright 2026 Wei Yihao | Apache-2.0 (no NOTICE file) | library/licences/Apache-2.0.txt |
| three-gpu-pathtracer 0.0.27 (vendored as its ES module build: engine/src/engine/stage.ts's traced hero shots, Tracer) | Copyright (c) 2021 Garrett Johnson | MIT | engine/src/engine/vendor/three-gpu-pathtracer/LICENSE |
| Spark 2.4.0 (@sparkjsdev/spark, vendored as its ES module build with its three/addons import pointed at three/examples/jsm: engine/src/engine/splat.ts's Gaussian splats) | Copyright (c) 2025 World Labs Technologies, Inc. | MIT | engine/src/engine/vendor/spark/LICENSE |
| three.js's HalftonePass and Paper Shaders' halftone-dots (the method only, rewritten on the particle core: engine/src/engine/particles.ts dotScreen, a dot's radius from its source's light on a rotated grid; no code copied) | three.js authors; Paper Design | MIT; Apache-2.0 | engine/node_modules/three/LICENSE; library/repos/paper-shaders/LICENSE |
| HyperFrames (ported into lib/util/hf-kit/hfkit.js and hfkit.css, the HyperFrames beats' house kit: the figure counting as it grows from rules/counting-dynamic-scale.md, the bars, ring fill and dot fill from stat-bars-and-fills.md, the measured line draw from svg-path-draw.md, the golden-angle cloud the stippled figure assembles from depth-scatter-assemble.md, the breathing loops from sine-wave-loop.md; modified) | Copyright 2026 HeyGen, Inc. | Apache-2.0 (no NOTICE file in the repository) | library/licences/Apache-2.0.txt |
| HyperFrames' shader transitions (github.com/heygen-com/hyperframes, packages/cli engine/src/utils/shaderTransitions.ts; ported into engine/src/engine/seams.ts KERNEL_FRAG: flash-through-white, chromatic-split, sdf-iris, glitch, light-leak, domain-warp, whip-pan, cinematic-zoom, gravitational-lens, ripple-waves, swirl-vortex, thermal-distortion, cross-warp-morph, ridged-burn, with its value noise, fbm and ridged fbm; modified: the accent made the film's, thresholds equalised, light kept in HDR) | Copyright 2026 HeyGen, Inc. | Apache-2.0 (no NOTICE file in the repository) | library/licences/Apache-2.0.txt |
| awesome-ai-motion's noise-dissolve and shader-wipe (github.com/gongnyang/awesome-ai-motion; ported into engine/src/engine/seams.ts KERNEL_FRAG; modified: thresholds equalised, edge glow in the film's accent) | Copyright (c) 2026 gongnyang | MIT | library/repos/awesome-ai-motion/LICENSE |
| awesome-ai-motion's coverflow (Nº 560, effects/coverflow/index.html; its pose ported into engine/src/engine/mograph.ts `coverflow`: x 0.95 of a card's width a step, pushed back 0.52 of it, turned 45 degrees, 0.1 smaller a step to 0.7) | Copyright (c) 2026 gongnyang | MIT | library/repos/awesome-ai-motion/LICENSE |
| awesome-ai-motion's text-scramble (Nº 092; its method ported into engine/src/engine/graphics/typecraft.ts on the text animator: decodeText's seeded scramble held to each glyph's own place, its glyph about to settle lit and the rest dim) | Copyright (c) 2026 gongnyang | MIT | library/repos/awesome-ai-motion/LICENSE |
| HyperFrames' split-tilt-cards (registry/components/split-tilt-cards; its envelope ported into engine/src/engine/mograph.ts `splitTilt`: the mirrored 18 degree tilts, the wings 26% out at 0.85 their size, power3.out over 1.1 s, the second 0.2 s later, the phase-opposed idle float) | HeyGen (heygen-com/hyperframes) | Apache-2.0 | library/repos/hyperframes/LICENSE |
| motion-graphics' motion-kit (github.com/Barty-Bart/motion-graphics; ported into engine/src/engine/vendor/motion-graphics/motion.ts from skills/motion-broll/engine/motion.js: its ease, its closed-form spring and its camera spring, its blur-in content swap, as engine/src/engine/graphics/board.ts moves its camera and swaps its cards, tags and steps) | Copyright (c) 2026 Bart | MIT | engine/src/engine/vendor/motion-graphics/LICENSE |
| pdoom-video (ported into engine/src/engine/engrave.ts: the engraved ground's plates, `voro` and `scaleShade` from app/src/scenes/ascent-eye.ts) | Copyright (c) 2026 Giacomo Magnanini | MIT | library/licences/MIT-pdoom-video.txt |
| pdoom-video (ported into engine/src/scenes: example-plotter.ts from app/src/scenes/open.ts and open-geo.ts, the hot pen's sheet, strokes and sparks; example-plot's chart mode from loss.ts, its axes, trail colours and the line riding the curve; engine/src/engine/scratchboard.ts, the engraved look, from shoggoth-glsl.ts's scratchboard lines) | Copyright (c) 2026 Giacomo Magnanini | MIT | library/licences/MIT-pdoom-video.txt |
| vocaloid-style-mv-pipeline with its JIZURA 字面 lyric motion (ported into engine/src/engine/graphics/statement.ts: per-glyph reveal from template/engine/core/draw.js D.htext, hold-then-snap from core/util.js Z.ease.snap, the entrances and exits of references/effect-cookbook.md T01, T02, T09, T13 and T15 and references/06-jizura.md; the text-behind-the-subject layering in scenes/example-type.ts) | Copyright (c) 2026 NikusonP (github.com/EGSECDA/vocaloid-style-mv-pipeline); JIZURA Copyright (c) 2026 hakoniwa (github.com/852wa/JIZURA) | MIT | library/licences/MIT-vocaloid-style-mv-pipeline.txt and library/licences/MIT-JIZURA.txt |
| animate's styles/math (github.com/cth9191/animate; ported into engine/src/engine/graphics/formula.ts: texLayout, writeTex, transformTex and piHero from kit.js; and into engine/src/scenes/example-formula.ts: its palette (one manim colour a quantity, kept everywhere), smoothM, numberPlane in blueD, flashAt, mBrace, angle arcs, the tracker's dot, drop lines and coordinate tag from kit.js and demo/src/scenes.js, and STYLE.md's rule that no label sits on a stroke or another label) | Copyright (c) 2026 cth9191 | MIT | engine/LICENSE |
| html-anime (github.com/blixvip/html-anime; ported into engine/src/engine/graphics/cel.ts and engine/src/scenes/example-cel.ts: the cel skill's closed colour script, flat paint plus one hard shadow and line, rain as seeded straight strokes on ones; the timing skill's twos, anticipation, smear drawings and hold; the camera skill's hold push and closer by cutting (the cut-in after the break); Kokuyō's impact frames, strobe, cracked light and hanging shards, measured from media/film.mp4; and into engine/src/engine/graphics/celFigure.ts, the cel figures and key drawings on twos, and seams.ts dip(), the colour dip) | Copyright (c) 2026 blixvip | MIT | library/licences/MIT-html-anime.txt and engine/LICENSE |
| Motion-Track's fun-isometric sticker runtime (github.com/zayyid123/motion-track src/lib/funIsometric/fun.ts, adapting github.com/kelvinkn17/skills fun-isometric; ported into engine/src/engine/graphics/sticker.ts: the leaned face, the slab swept under a doubled outline, the crease test, the rounded polygon and its primitives; not its sticker designs or keyframe tables) | Copyright (c) 2026 Motion-Track contributors; Copyright (c) 2026 kelvinkn17 | MIT | engine/LICENSE |
| Anatomy's craft recipes (github.com/wheresryan22/anatomy; ported into engine/src/engine/graphics/rig.ts from references/craft.md and kit/iso.css: the dial gauge's bezel ring, 50 ticks with a major every fifth, needle, hub and knurled bezel band; the knurled knob's pointer; vents as closed slot outlines; the base plate's bevel in world units; the hairline outline weight; a vessel drawn as glass over what it holds, as its cavities are; and its parts vocabulary in the mechanism scenes' headers; and engine/src/engine/graphics/anatomy/lathe.js and tube.js, verbatim from kit/lathe.mjs and kit/tube.mjs @689dcf9) | Copyright (c) 2026 Ryan | MIT | engine/LICENSE |
| Film engine (from I'm Upping My P(doom), github.com/mexicat/pdoom-video); iso kit (iso.ts, rig.ts, anatomy/lathe.js, anatomy/tube.js) from Anatomy; formula kit from animate; read check from lemo-opuscar; cel kit from html-anime. The engine's other files, and our changes to these, are the product's, under its LICENSE | Giacomo Magnanini; Ryan; cth9191; LemoLab; blixvip (Copyright (c) 2026 each) | MIT | engine/LICENSE |
| webgl-noise (github.com/stegu/webgl-noise; the 2D and 3D simplex noise in engine/src/engine/glsl/common.ts, through pdoom-video) | Copyright (C) 2011 by Ashima Arts (Simplex noise); Copyright (C) 2011-2016 by Stefan Gustavson (Classic noise and others) | MIT | library/licences/MIT-webgl-noise.txt; notice in common.ts |
| Hash without Sine (shadertoy.com/view/4djSRW; hash11, hash12, hash22, hash13 and hash33 in engine/src/engine/glsl/common.ts) | Copyright (c)2014 David Hoskins (shadertoy refused our fetch again on 2026-10-21; the header is the one in library/licences) | MIT | library/licences/MIT-hash-without-sine.txt; notice in common.ts |
| Distance functions after Inigo Quilez (iquilezles.org/articles/distfunctions; sdCircle, sdBox, sdSegment, sdBox3, sdCapsule, sdTorus and the polynomial smin and smax in engine/src/engine/glsl/common.ts) | Inigo Quilez | MIT (as published with his shaders, among them "Raymarching - Primitives", shadertoy.com/view/Xds3zN) | library/licences/MIT-iq.txt; notice in common.ts |
| Lucide icons (engine/src/engine/graphics/lucide.ts: the icon nodes of lucide-static 1.59.0) | Copyright (c) 2026 Lucide Icons and Contributors; parts Copyright (c) 2013-present Cole Bemis (Feather) | ISC and MIT | in the file's header; library/licences/ISC-lucide.txt |
| Phosphor icons 2.1.1 (engine/src/engine/graphics/phosphor.ts: 211 UI icons in light, regular and bold as path data on 256, drawn by graphics/icons.ts at the weight of the film's type) | Copyright (c) 2023 Phosphor Icons | MIT | in the file's header; the licence text of github.com/phosphor-icons/core |
| lottie-web 5.13.0's light canvas player (engine/src/engine/vendor/lottie/lottie_light_canvas.min.js, unmodified: the film engine's LottieLayer draws a brand's Lottie for the film's time onto a plane in space) | Copyright (c) 2015 Bodymovin | MIT | engine/src/engine/vendor/lottie/LICENSE |
| claude-launchvideo's Act2Mark, Act3Prompt, Cursor, RackFocus and anim.ts (ported: lib/util/hf-kit/hfkit.js `HF.becomes` the two pieces of a mark growing into the sidebar and the main pane of the product, `HF.type` the keystroke rhythm, the newest letters in the accent and the chips, `HF.pointer`, `HF.rack`; engine/src/engine/motion.ts `hitPulse`, `springTime` and `drum`; modified) | Copyright (c) 2026 Leonxlnx | MIT | library/repos/claude-launchvideo/LICENSE |
| HyperFrames' blueprints logo-assemble-lockup, prompt-type-submit-generate, panel-edit-live-sync and zoom-out-workspace-reveal (their shot grammar ported into lib/util/hf-kit/hfkit.js as `HF.becomes`, `HF.type` with `HF.press`, `HF.theater` and `HF.stream`, `HF.scrub` with `HF.pointer`, and `HF.pullBack`, with the plates hyperframes-prompt and hyperframes-scrub; no code copied) | Copyright 2026 HeyGen, Inc. | Apache-2.0 | library/repos/hyperframes/LICENSE |
| Paper Shaders 0.0.81 (lib/studio/public/vendor/paper-shaders: the studio's mesh gradient) | Paper Design (github.com/paper-design/shaders). NOTICE: "Powered by Paper Shaders: https://shaders.paper.design" | Apache-2.0 | lib/studio/public/vendor/paper-shaders/LICENSE and NOTICE |
| ReelMimic's perception (github.com/edenfunf/reelmimic @d445b23; ported into lib/perception.js: rhythm.py's cut phase and circular statistics, tension.py's curve with its weights, just-noticeable floors, dead zones and peak description, distance.py's DTW and its peak and rhythm findings, analyze.py's peak_candidates and detect_crop; modified: flux floor set on our own soundOf, frames to land read at one frame, cuts held to the film's hits where no beat map is known, the crop is every sampled frame's picture together) | Copyright (c) 2026 ReelMimic contributors | MIT | library/licences/MIT-reelmimic.txt |
| rossark-motion-skill (github.com/rossark0/rossark-motion-skill; its method, no code copied: SKILL.md section 10's measuring of motion too small to see, done by lib/breakdown.js `fineOf` with corners in place of its track_edges.py colour edges and shown by lib/watch.js as FINE MOTION; its `flow` through key poses, which the engine's `keys` already was, given to pages as lib/util/hf-kit/hfkit.js `HF.keys`) | Copyright (c) 2026 rossark0 | MIT | library/licences/MIT-rossark-motion.txt |
| Code2Video's anchor grid (github.com/showlab/Code2Video): the idea behind lib/grid.js, rebuilt in JavaScript, no code copied | Copyright (c) 2025 Anno Yanzhe Chen | MIT | credit only |
| impeccable's design rules (github.com/pbakaus/impeccable): several tells in library/judge/tells.md, in our own words, no text copied | pbakaus/impeccable | Apache-2.0 | credit only |

## Fonts of the studio app (lib/studio/public/fonts)

| Font | Author / copyright | Licence | Licence text |
| --- | --- | --- | --- |
| Inter (inter.woff2) | Copyright 2016 The Inter Project Authors (https://github.com/rsms/inter) | SIL OFL-1.1 | lib/studio/public/fonts/OFL-Inter.txt |
| Geist Mono (geist-mono.woff2) | Copyright 2024 The Geist Project Authors (https://github.com/vercel/geist-font.git) | SIL OFL-1.1 | lib/studio/public/fonts/OFL-GeistMono.txt |

## Pictures and 3D models in the plates (bench/plates/media, and the stills drawn from them in engine/plates and docs/assets)

Each picture's source is also in its plate's `source` field in bench/plates/plates.json. Cut-outs (.cut.png), depth maps (.depth.png) and the plates drawn from a picture are adaptations of it, under the same licence. Each Creative Commons licence text is at the address given. The other stills in docs/assets (the gallery's agent-run, assembly, blueprint, board, cel-eclipse, code, heatmap-password, hotink, mechanism, parts, screens, section, sketch and stream, and the rest of engine-plates.jpg) are drawn by the engines from no third-party picture.

| File | Title and author | Licence |
| --- | --- | --- |
| plaster-albedo.jpg, plaster-normal.jpg (plates light-neon and count; the texture ground) | "Clay Plaster" by Amal Kumar, Poly Haven (https://polyhaven.com/a/clay_plaster), its 1k diffuse and OpenGL normal maps scaled to 512 px | CC0 1.0, https://creativecommons.org/publicdomain/zero/1.0/ |
| cheetah.jpg, cheetah.cut.png (plate morph) | "Cheetah Run" by Mark Dumont, Wikimedia Commons | CC BY 2.0, https://creativecommons.org/licenses/by/2.0/ |
| hands.cut.png, hands.depth.png (plate capability-particles) | "Cupped Hands monochrome photo" by Glen Bledsoe, Wikimedia Commons, https://commons.wikimedia.org/wiki/File:Cupped_Hands_monochrome_photo.jpg (cropped, cut out and its depth read by the lift gate) | CC BY 2.0, https://creativecommons.org/licenses/by/2.0/ |
| bernina.jpg, .cut.png, .depth.png (plates parallax, ink-scrawl, shot, shot-grade, looks-tracker) | "Berninabahn Lej Pitschen im Winter" by Kabelleger / David Gubler, Wikimedia Commons, https://commons.wikimedia.org/wiki/File:Berninabahn_Lej_Pitschen_im_Winter.jpg | public domain (the author's own release, PD-self) |
| bernina-pass.jpg, .cut.png, .depth.png (plate extrude) | "Berninabahn on Berninapass Pontresina 2022-09-27 06" by Leonhard Lenz, Wikimedia Commons, https://commons.wikimedia.org/wiki/File:Berninabahn_on_Berninapass_Pontresina_2022-09-27_06.jpg | CC0 1.0, https://creativecommons.org/publicdomain/zero/1.0/ |
| pet.jpg, pet.cut.png (plates plane, ransom and dust) | "Commodore PET 2001" by Jean-Christophe BENOIST, Wikimedia Commons | CC BY 3.0, https://creativecommons.org/licenses/by/3.0/ |
| count-bundle.png (plates count and charts, and docs/assets/gallery/plate-count.jpg and plate-charts.jpg) | "Money - Flickr - AMagill" by Andrew Magill, Wikimedia Commons, https://commons.wikimedia.org/wiki/File:Money_-_Flickr_-_AMagill.jpg; cut out, trimmed and scaled (the US bill design is a US government work) | CC BY 2.0, https://creativecommons.org/licenses/by/2.0/ |
| word-card.jpg (plate props-plates) | "Woman holding credit card closeup" by Shixart1985, Wikimedia Commons | CC BY 2.0, https://creativecommons.org/licenses/by/2.0/ |
| word-cash, word-dollar, word-floor, word-floor2, word-coin, prop-clock, prop-megaphone (and docs/assets/parts-example.jpg; prop-clock in docs/assets/engine-plates.jpg and docs/assets/gallery/plate-props.jpg) | Wikimedia Commons, each named in plates.json | public domain |
| word-vault, word-servers, word-phone, word-phone2, prop-tv | Wikimedia Commons, each named in plates.json | CC0 |
| fed-fomc.jpg (plate homing-apart) | The Federal Reserve Board's press release of September 17, 2025 | US government work, public domain |
| tower-day.jpg (plates compare and the tower transitions) | "Tokyo Tower 20060211.JPG" by Eckhard Pecher, Wikimedia Commons, https://commons.wikimedia.org/wiki/File:Tokyo_Tower_20060211.JPG; cropped and scaled | CC BY 2.5, https://creativecommons.org/licenses/by/2.5/ |
| tower-night.jpg, .cut.png, .plate.png, .depth.png (plates type, type-photo, type-jizura, parts-photo, collage, ascii-relook and the tower transitions; docs/assets/gallery/plate-collage.jpg) | "Tokyo Tower (2864461033).jpg" by alisdair, Wikimedia Commons, https://commons.wikimedia.org/wiki/File:Tokyo_Tower_(2864461033).jpg; cropped and scaled | CC BY 2.0, https://creativecommons.org/licenses/by/2.0/ |
| tower-night-near.jpg (plate compare) | "Tokyo tower by night (6155655611).jpg" by Maarten Heerlien, Wikimedia Commons, https://commons.wikimedia.org/wiki/File:Tokyo_tower_by_night_(6155655611).jpg; cropped and scaled | CC BY 2.0, https://creativecommons.org/licenses/by/2.0/ |
| tower-lattice.jpg (plates letters, collage and the tower transitions; docs/assets/gallery/plate-letters.jpg) | "Tokyo Tower, Tokyo, 20240821 1724 5273.jpg" by Jakub Hałun, Wikimedia Commons, https://commons.wikimedia.org/wiki/File:Tokyo_Tower,_Tokyo,_20240821_1724_5273.jpg; cropped and scaled | CC BY 4.0, https://creativecommons.org/licenses/by/4.0/ |
| talk/ and its matte (plate matte; made on first need from bench/plates/clips.json, never tracked by git) | "I Am CDC - Kimberly Nguyen" by the Centers for Disease Control and Prevention, Wikimedia Commons, https://commons.wikimedia.org/wiki/File:I_Am_CDC_-_Kimberly_Nguyen.webm; 2 s cut and cropped | US government work, public domain |
| laptop/, its matte, its screen's track and a followed key (plates matte-object, track, capability-track; made on first need from bench/plates/clips.json, never tracked by git) | "Lenovo ThinkPad X13 *360 degrees*" by LaptopMedia, Wikimedia Commons, https://commons.wikimedia.org/wiki/File:Lenovo_ThinkPad_X13_*360_degrees*.webm; 2 s cut and scaled | CC BY 3.0, https://creativecommons.org/licenses/by/3.0/ |
| court/ and its solved camera (plate capability-track-camera; made on first need from bench/plates/clips.json, never tracked by git) | "Jerusalem Old City - Pan and Zoom from Tower of David High Points 4K" by YeshuaAgapao, Wikimedia Commons, https://commons.wikimedia.org/wiki/File:Jerusalem_Old_City_-_Pan_and_Zoom_from_Tower_of_David_High_Points_4K.webm; its 480p transcode, 3 s cut | CC BY 3.0, https://creativecommons.org/licenses/by/3.0/ |
| walk/ (plate freeze) and the clip of engine/plates/footage.jpg (docs/assets/gallery/plate-footage.jpg) | "Sights and Sounds- Tokyo Tower (951524).webm" by Senior Airman Marcus Taylor, U.S. Navy AFN-T, Wikimedia Commons, https://commons.wikimedia.org/wiki/File:Sights_and_Sounds-_Tokyo_Tower_(951524).webm; shots cut outside its captions and cropped | US government work, public domain |
| tokyo-1945.jpg (bench/plates/media: the map of plate annotate) | "Map by the US Army Map Service - Tokyo - central honshu" (AMS L774, sheet 6054 III, 1945), Wikimedia Commons via the Perry-Castañeda Library, https://commons.wikimedia.org/wiki/File:Map_by_the_US_Army_Map_Service_-_Tokyo_-_central_honshu_-_txu-pclmaps-oclc-6615273-tokyo-6054-3-1945.jpg; cropped | US government work, public domain |
| usagov-passport.jpg (bench/plates/media: the page shown in plates capability-ribbon, uispace-wall and capability-mograph-cards) | USA.gov's page "Renew an adult passport" (www.usa.gov/renew-adult-passport, GSA), captured 2026-10-26 by lib/captureBrowser.js | US government work, public domain |
| model-gearbox.glb (plate cutaway-model-gearbox) | "Mini Gearbox" by fasteng, Sketchfab, https://sketchfab.com/3d-models/923e143af03b4db5bb34c9aeb551acf8; compressed (meshopt) | CC BY 4.0, https://creativecommons.org/licenses/by/4.0/ |
| model-engine.glb (plate cutaway-model-engine, and engine/plates/cutaway-model-engine.jpg) | "Opposed Piston Engine Mechanism" by trinityscsp, Sketchfab, https://sketchfab.com/3d-models/5457fd510d54454085a548776397666d; compressed (meshopt) | CC BY 4.0, https://creativecommons.org/licenses/by/4.0/ |
| model-heart.glb (plate cutaway-model-heart) | "Human Heart." by Ricardo Joel Arana, Sketchfab, https://sketchfab.com/3d-models/d0c176d08c884d5d8a4657c200a0c9bf; compressed (meshopt), its texture re-encoded as JPEG | CC BY 4.0, https://creativecommons.org/licenses/by/4.0/ |
| count-logo.png, count-owner.jpg (plates ascii-logo, capability-particles-sphere), stage-mark.png, thread.png | ours: fictional marks, a drawn portrait and a made-up thread, drawn as HTML or SVG for the plates | the product's |
| concrete_floor_worn_001_diff_512.jpg, _nor_gl_512.jpg (bench/plates/media: the steps and floor of plate capability-ribbon) | Poly Haven "Concrete Floor Worn 001" by Dimitrios Savva and Rico Cilliers, https://polyhaven.com/a/concrete_floor_worn_001; its 1k maps scaled to 512 px | CC0 |

## Pictures in the tests (tests/fixtures)

| File | Title and author | Licence |
| --- | --- | --- |
| brand/figma-motion-dev-mode.json (the brand motion export test: a real Figma Motion Dev Mode export) | example/assets/motions/workout_onboarding_motion.json of github.com/bear2u/flutter_figma_motion, Copyright (c) 2026 bear2u, verbatim | MIT (library/licences/MIT-flutter-figma-motion.txt) |
| person-kitchen.jpg (the person mask's real-photo test) | "A woman in the kitchen 1970" by the Texas State Archives, Wikimedia Commons, https://commons.wikimedia.org/wiki/File:A_woman_in_the_kitchen_1970_(22799845280).jpg; scaled | No known copyright restrictions (Flickr Commons, https://www.flickr.com/commons/usage/) |

## Emoji (in the library store, never in the repository)

Noto Emoji's vector pictures (2D/svg and third_party/region-flags/svg of https://github.com/googlefonts/noto-emoji at the tag v2026-09-24-unicode18_0, commit e20cbc2bbec1926686be9f9bee7d1d2cfa1fea0e, each folder with its LICENSE) are one repository bundle of the library store, `repos/noto-emoji`, which our backend serves with the core pack at setup and at each run's start; lib/emoji.js reads them from library/repos/noto-emoji, with no network at render. Nothing of them is in the repository. The licence texts are those of the repository, kept in the bundle: 2D/svg/LICENSE (Apache-2.0, the same text as library/licences/Apache-2.0.txt) and third_party/region-flags/LICENSE (the flags: public domain or otherwise exempt from copyright, with the country flags it names taken from Wikipedia).

| Part | Author / copyright | Licence | Licence text |
| --- | --- | --- | --- |
| Noto Emoji's images (2D/svg/emoji_u*.svg of github.com/googlefonts/noto-emoji; engine/src/engine/graphics/screens.ts emoji and loadEmoji draw them) | Copyright 2013 Google, Inc. | Apache-2.0 | library/licences/Apache-2.0.txt; 2D/svg/LICENSE in the repository |
| Noto Emoji's flags (third_party/region-flags/svg/<country>.svg of the same repository) | public domain or otherwise exempt from copyright, as that folder's LICENSE says | public domain | third_party/region-flags/LICENSE in the repository |

## 3D models fetched on demand (never in the repository, the library or a release)

The 3D model finder (lib/models3d.js) searches Sketchfab's public search and downloads a chosen model from the Objaverse mirror on Hugging Face (huggingface.co/datasets/allenai/objaverse, ODC-By 1.0 as a collection) on the user's machine, into the reel's workspace. Each model keeps its own licence, and a posted reel credits it by title, author and licence in its caption. With the studio's "Web material from any site" setting on (the default), CC0 and CC BY models are listed first and others may be taken too, never an editorial-only or no-derivatives one; off, only CC0 and CC BY models are taken.

## Libraries installed by npm (not included in the repository)

`npm install` (and `npm run engine:install`, which runs `bun install` in engine/) fetches these from the npm registry under their own licences, with the packages they depend on; none of them is in the repository or the library store. The versions are pinned in package-lock.json and engine/bun.lock.

| Package | Used for | Licence |
| --- | --- | --- |
| @huggingface/transformers 4.3.1 | the CLIP text model of the vault search | Apache-2.0 |
| cheerio 1.2.0 | reading web pages' HTML | MIT |
| dotenv 17 | reading .env | BSD-2-Clause |
| gsap 3.14.2 | the HyperFrames beats' timelines | GreenSock Standard "no charge" licence, https://gsap.com/standard-license (also copied unmodified in library/repos/awesome-ai-motion/lib/gsap.min.js) |
| hyperframes 0.9.13 | the second render engine | Apache-2.0 (HeyGen) |
| esbuild 0.25.12 | builds three.js as a classic script for a HyperFrames beat's page (lib/util/hfguard.js) | MIT |
| kokoro-js 1.2.1 | the local voice | Apache-2.0 |
| lottie-web 5.13.0 | plays a Lottie animation inside a HyperFrames beat (the gate stages it into the beat's vendor/) | MIT |
| onnxruntime-node 1.30.0 | running the ONNX models on the CPU | MIT |
| @rive-app/canvas-advanced 2.49.0 | plays a Rive file inside a HyperFrames beat, its wasm staged beside it (the gate's vendor/) | MIT |
| puppeteer-core 25 | printing the guide's PDF (scripts/make-guide.js; the same copy hyperframes installs) | Apache-2.0 |
| sharp 0.35.5 | pictures | Apache-2.0; its libvips binary LGPL-3.0-or-later |
| winston 3 | logs | MIT |
| d3-contour, d3-delaunay, d3-force, d3-geo, d3-interpolate (engine) | charts, maps and layouts | ISC |
| d3-sankey (engine) | flow diagrams | BSD-3-Clause |
| @dimforge/rapier3d-compat 0.12 (engine) | rigid-body physics, baked at a scene's init (engine/src/engine/physics.ts) | Apache-2.0 |
| opentype.js 2 (engine) | reading fonts | MIT |
| three 0.186, three-bvh-csg, three-mesh-bvh (engine) | 3D | MIT; the Draco and Basis Universal decoders three carries (examples/jsm/libs/draco, basis), which load compressed models, Apache-2.0 |
| topojson-client (engine) | maps | ISC |
| us-atlas, world-atlas (engine) | map outlines, built from the US Census Bureau's and Natural Earth's public-domain data | ISC |
| playwright-core, typescript (engine, development) | the engine's browser and its build | Apache-2.0 |
| vite (engine, development) | the engine's build | MIT; it installs lightningcss (MPL-2.0) |
| @types/* (engine, development) | type definitions | MIT |

One dependency carries GPL code: kokoro-js depends on phonemizer 1.2.1, which is declared Apache-2.0 but embeds eSpeak NG compiled to WebAssembly, and eSpeak NG is GPL-3.0-or-later (source: https://github.com/espeak-ng/espeak-ng). npm installs it on your machine from the npm registry; this product does not distribute it.

## Programs the setup installs (not included in the repository)

Setup installs these with your system's package manager (winget, Homebrew, npm), each from its maker under its own licence, only when you say yes: Node.js (MIT), Bun (MIT), ffmpeg (its builds with libx264 are GPL; the factory runs it as a separate program), Google Chrome (Google's terms) and Claude Code (Anthropic's terms, used with your own Claude account). On macOS, Homebrew's own installer (BSD-2-Clause) comes first.

Setup and the doctor also offer yt-dlp (The Unlicense; installed with pip, or Homebrew on macOS) while a download setting is on: the factory runs it as a separate program for the downloads the studio's reel-quality settings allow (reference films, trending tracks and web clips).
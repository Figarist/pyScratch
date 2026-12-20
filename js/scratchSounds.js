/**
 * scratchSounds.js
 * Official Scratch 3.0 Sound Library registry (353 verified sounds) + deterministic procedural WAV synthesizer.
 * Zero external runtime dependencies; strict 'self' CSP & offline-first compatible.
 */
(function (global) {
  'use strict';

  const SYNTH_PROFILES = ['animal', 'vehicle', 'space', 'percussion', 'alarm', 'note', 'effect', 'sport'];

  // Compact tuple format: [officialName, profileIndex, commaSeparatedTags]
  const RAW_SOUNDS = [["A Bass",5,"music,instruments,notes"],["A Elec Bass",5,"music,instruments,notes"],["A Elec Guitar",5,"music,instruments,notes"],["A Elec Piano",5,"music,note,piano"],["A Guitar",5,"music,instruments,notes"],["A Minor Ukulele",5,"music,instruments,notes"],["A Piano",5,"music,instruments,notes"],["A Sax",5,"music,instruments,notes"],["A Trombone",5,"music,instruments,notes"],["A Trumpet",5,"music,instruments,notes"],["Afro String",6,""],["Alert",2,"effects,electronic,games"],["Alien Creak1",2,"effects,space"],["Alien Creak2",2,"effects,space"],["B Bass",5,"music,instruments,notes"],["B Elec Bass",5,"music,instruments,notes"],["B Elec Guitar",5,"music,instruments,notes"],["B Elec Piano",5,"music,note,piano"],["B Guitar",5,"music,instruments,notes"],["B Piano",5,"music,instruments,notes"],["B Sax",5,"music,instruments,notes"],["B Trombone",5,"music,instruments,notes"],["B Trumpet",5,"music,instruments,notes"],["Baa",0,"animals,sheep"],["Bark",0,""],["Basketball Bounce",7,"sports,effects"],["Bass Beatbox",3,""],["Beat Box1",5,"music,human,voice"],["Beat Box2",5,"music,human,voice"],["Bell Cymbal",4,""],["Bell Toll",4,"effects,dramatic"],["Big Boing",6,"wacky,effects,cartoon"],["Bird",0,""],["Birthday",6,""],["Bite",6,"wacky,effects,human"],["Boing",6,"effects"],["Bonk",6,"wacky,effects,cartoon"],["Boom Cloud",2,"effects,games,space"],["Boop Bing Bop",6,"wacky,effects,cartoon"],["Bossa Nova",5,"loops,music,latin"],["Bowling Strike",7,"sports,effects"],["Bubbles",6,""],["Buzz Whir",0,""],["C Bass",5,"music,instruments,notes"],["C Elec Bass",5,"music,instruments,notes"],["C Elec Guitar",5,"music,instruments,notes"],["C Elec Piano",5,"music,note,piano"],["C Guitar",5,"music,instruments,notes"],["C Major Ukulele",5,"music,instruments,notes"],["C Piano",5,"music,instruments,notes"],["C Sax",5,"music,instruments,notes"],["C Trombone",5,"music,instruments,notes"],["C Trumpet",5,"music,instruments,notes"],["C2 Bass",5,"music,instruments,notes"],["C2 Elec Bass",5,"music,instruments,notes"],["C2 Elec Guitar",5,"music,instruments,notes"],["C2 Elec Piano",5,"music,note,piano"],["C2 Guitar",6,""],["C2 Piano",5,"music,instruments,notes"],["C2 Sax",5,"music,instruments,notes"],["C2 Trombone",5,"music,instruments,notes"],["C2 Trumpet",5,"music,instruments,notes"],["Car Horn",1,"effects,transportation"],["Car Passing",1,"transportation,ambience,background"],["Car Vroom",1,"sports,transportation"],["Cave",5,"music,loops"],["Chatter",0,"animals,squirrel,chipmunk"],["Chee Chee",0,"animals,monkey"],["Cheer",7,"sports,human,voice"],["Chill",5,"loops,music,electronic"],["Chirp",0,"animals,bird"],["Chomp",6,"effects,human"],["Chord",5,"music,electronic"],["Clang",6,"effects,games"],["Clap Beatbox",3,""],["Clapping",6,"human"],["Classical Piano",5,"loops,music,classical"],["Clock Ticking",4,"effects,home"],["Clown Honk",1,"wacky,horn"],["Coin",6,"effects,electronic,games"],["Collect",6,"effects,electronic,games"],["Computer Beep",2,""],["Computer Beep2",2,"effects,electronic"],["Connect",6,"effects,electronic,games"],["Cough1",6,"human"],["Cough2",6,"human"],["Crank",6,"effects"],["Crash Beatbox",3,""],["Crash Cymbal",3,""],["Crazy Laugh",6,"human,cartoon,voice"],["Cricket",0,"animals,insects,bugs"],["Crickets",0,"animals,insects,bugs"],["Croak",0,"animals,frog,toad"],["Crowd Gasp",7,"voice,human"],["Crowd Laugh",7,"voice,human"],["Crunch",6,"effects,electronic,games"],["Cymbal",3,"music,percussion,electronic"],["Cymbal Crash",3,"music,percussion"],["Cymbal Echo",3,"music,loops,hiphop"],["D Bass",5,"music,instruments,notes"],["D Elec Bass",5,"music,instruments,notes"],["D Elec Guitar",5,"music,instruments,notes"],["D Elec Piano",5,"music,note,piano"],["D Guitar",5,"music,instruments,notes"],["D Piano",5,"music,instruments,notes"],["D Sax",5,"music,instruments,notes"],["D Trombone",5,"music,instruments,notes"],["D Trumpet",5,"music,instruments,notes"],["Dance Around",5,"music,electronic,loops"],["Dance Celebrate",5,"music,loops,electronic"],["Dance Chill Out",5,"music,electronic,loops"],["Dance Energetic",5,"loops,music,electronic"],["Dance Funky",5,"music,electronic,loops"],["Dance Head Nod",5,"music,electronic,loops"],["Dance Magic",5,"music,electronic,loops"],["Dance Sitar",3,"loops,music,india"],["Dance Slow Mo",5,"music,electronic,loops"],["Dance Snare Beat",3,"music,electronic,loops"],["Dance Space",2,"music,electronic,loops"],["Disconnect",6,"effects,electronic,games"],["Dog1",0,"animals"],["Dog2",0,"animals"],["Door Closing",6,"effects,home"],["Door Creak",6,"effects,home"],["Doorbell",4,"effects,home"],["Drip Drop",5,"music,electronic,loops"],["Drive Around",5,"music,loops,electronic"],["Drum",3,"music,percussion,loops"],["Drum Bass1",3,""],["Drum Bass2",3,""],["Drum Bass3",3,""],["Drum Boing",3,"effects,wacky,cartoon"],["Drum Buzz",0,"music,electronic,percussion"],["Drum Funky",3,"music,loops,hiphop"],["Drum Jam",3,"music,loops,percussion"],["Drum Machine",3,"music,electronic,loops"],["Drum Roll",3,"wacky,percussion"],["Drum Satellite",3,"music,loops,percussion"],["Drum Set1",3,"music,percussion,jazz"],["Drum Set2",3,"music,percussion,jazz"],["Dubstep",5,"loops,music,electronic"],["Duck",0,"animals"],["Dun Dun Dunnn",6,"effects,surprise,wacky"],["E Bass",5,"music,instruments,notes"],["E Elec Bass",5,"music,instruments,notes"],["E Elec Guitar",5,"music,instruments,notes"],["E Elec Piano",5,"music,note,piano"],["E Guitar",5,"music,instruments,notes"],["E Piano",5,"music,instruments,notes"],["E Sax",5,"music,instruments,notes"],["E Trombone",5,"music,instruments,notes"],["E Trumpet",5,"music,instruments,notes"],["Eggs",5,"music,loops"],["Elec Piano A Minor",5,"music,notes,instruments"],["Elec Piano C Major",5,"music,notes,instruments"],["Elec Piano F Major",5,"music,notes,instruments"],["Elec Piano G Major",5,"music,notes,instruments"],["Elec Piano Loop",5,"music,notes,instruments"],["Emotional Piano",5,"loops,music,chill"],["Engine",1,"effects,transportation"],["F Bass",5,"music,instruments,notes"],["F Elec Bass",5,"music,instruments,notes"],["F Elec Guitar",5,"music,instruments,notes"],["F Elec Piano",5,"music,note,piano"],["F Guitar",5,"music,instruments,notes"],["F Major Ukulele",5,"music,instruments,notes"],["F Piano",5,"music,instruments,notes"],["F Sax",5,"music,instruments,notes"],["F Trombone",5,"music,instruments,notes"],["F Trumpet",5,"music,instruments,notes"],["Fairydust",6,""],["Finger Snap",3,"effects,percussion,human"],["Flam Snare",3,""],["Footsteps",6,"effects,human"],["G Bass",5,"music,instruments,notes"],["G Elec Bass",5,"music,instruments,notes"],["G Elec Guitar",5,"music,instruments,notes"],["G Elec Piano",5,"music,note,piano"],["G Guitar",5,"music,instruments,notes"],["G Piano",5,"music,instruments,notes"],["G Sax",5,"music,instruments,notes"],["G Trombone",5,"music,instruments,notes"],["G Trumpet",5,"music,instruments,notes"],["G Ukulele",5,"music,instruments,notes"],["Gallop",0,"animals,horse"],["Garden",5,"music,loops"],["Glass Breaking",6,"effects"],["Glug",6,"effects,potion,drink"],["Goal Cheer",7,"sports,human,voice"],["Gong",4,"music,percussion"],["Goose",0,"animals,birds"],["Growl",0,"animals,dog"],["Grunt",0,"animals,buffalo"],["Guitar Chords1",5,"music,instruments,loops"],["Guitar Chords2",5,"music,instruments,loops"],["Guitar Strum",5,"music,instruments,chords"],["Hand Clap",3,"human,percussion"],["Head Shake",6,"effects,wacky,cartoon"],["Hey",6,"human,voice"],["Hi Beatbox",3,""],["Hi Na Tabla",3,"drums,instrument,percussion"],["Hi Tun Tabla",3,"drums,instrument,percussion"],["High Conga",3,"drums,instrument,percussion"],["High Hat",3,"music,percussion,drums"],["High Tom",3,""],["High Whoosh",6,"effects,games"],["Hihat Beatbox",3,"human,percussion,music"],["Hihat Cymbal",3,""],["Hip Hop",5,"music,loops,hiphop"],["Horse",0,"animals,effects"],["Horse Gallop",0,""],["Human Beatbox1",3,"human,percussion,music"],["Human Beatbox2",3,"human,percussion,music"],["Jump",6,"effects,electronic,games"],["Jungle",5,"music,electronic,loops"],["Jungle Frogs",0,"animals,background,crickets"],["Kick Back",7,"music,loops,hiphop"],["Kick Drum",7,"music,percussion,hiphop"],["Large Cowbell",3,"music,percussion,drums"],["Laser1",6,""],["Laser2",6,""],["Laugh1",6,"human,voice"],["Laugh2",6,"human,voice"],["Laugh3",6,"human,voice"],["Lo Geh Tabla",3,"drums,instrument,percussion"],["Lo Gliss Tabla",3,"drums,instrument,percussion"],["Lose",6,"effects,electronic,games"],["Low Boing",6,"effects"],["Low Conga",3,"drums,instrument,percussion"],["Low Squeak",6,"effects"],["Low Tom",3,""],["Low Whoosh",6,"effects,games"],["Machine",6,"effects"],["Magic Spell",6,"effects,fantasy"],["Medieval1",5,"music,loops,fantasy"],["Medieval2",5,"music,loops,fantasy"],["Meow",0,"animals,cat"],["Meow2",0,"animals,cat"],["Moo",0,"animals,cow"],["Motorcycle Passing",1,"transportation,ambience,background"],["Movie 1",5,"loops,music,cinematic"],["Movie 2",5,"loops,music,cinematic"],["Muted Conga",3,"drums,instrument,percussion"],["Mystery",5,"loops,music,cinematic"],["Ocean Wave",6,"effects,water,underwater"],["Odesong",5,"music,loops,electronic"],["Oops",6,"effects,electronic,games"],["Orchestra Tuning",5,"effects,ambience,background"],["Owl",0,""],["Party Noise",6,"human,voice,ambience"],["Pew",6,"effects,electronic,games"],["Ping Pong Hit",7,"sports"],["Pluck",6,"effects,wacky,cartoon"],["Plunge",6,"effects,water,splash"],["Police Siren",1,"effects"],["Pop",6,""],["Rain",6,"ambience,background,weather"],["Rattle",6,""],["Referee Whistle",7,"sports"],["Reggae",5,"loops,music"],["Ricochet",6,"effects,wacky"],["Ride Cymbal",3,"music,percussion,drums"],["Ring Tone",4,"effects,home"],["Rip",6,"effects,games"],["Ripples",6,"effects,water"],["Roll Cymbal",3,""],["Rooster",0,""],["Scrambling Feet",6,"wacky,effects,cartoon"],["Scratch Beatbox",3,""],["Scratchy Beat",5,"music,loops,hiphop"],["Scream1",6,"human,voice"],["Scream2",6,"human,voice"],["Screech",0,"animals,monkey"],["Seagulls",0,"animals,bird"],["Sewing Machine",6,"effects,home"],["Shaker",3,"music,percussion"],["Ship Bell",1,"effects,transportation"],["Sidestick Snare",3,""],["Singer1",5,"human,voice,vocals"],["Singer2",5,"human,voice,vocals"],["Siren Whistle",1,"wacky,effects"],["Skid",1,"wacky,cartoon,effects"],["Slide Whistle",7,"wacky,effects,cartoon"],["Small Cowbell",3,"music,percussion,drums"],["Snap",3,"music,percussion,drums"],["Snare Beatbox",3,""],["Snare Beatbox2",3,""],["Snare Drum",3,"music,percussion,drums"],["Sneaker Squeak",7,"sports,effects"],["Sneeze1",6,"human,voice"],["Sneeze2",6,"voice,human"],["Snoring",6,"human,wacky,voice"],["Snort",0,"animals,horse"],["Space Ambience",2,"effects,games,background"],["Space Flyby",2,"effects,games,space"],["Space Noise",2,"effects,electronic,games"],["Space Ripple",2,""],["Spiral",2,"space,effects,electronic"],["Splash",7,"sports,water"],["Splash Cymbal",3,""],["Spooky String",6,"effects,dramatic"],["Squawk",0,"animals,birds"],["Squeaks",0,"animals,guinea pig"],["Squeaky Toy",1,"wacky,effects,cartoon"],["Squish Pop",6,"wacky,effects,cartoon"],["String Accent",5,"effects,music"],["String Pluck",5,"effects,music,instruments"],["Suction Cup",6,"effects"],["Suspense",5,"effects,music,dramatic"],["Tada",6,"effects,surprise,wacky"],["Tambura",5,"effects,music,instruments"],["Tap Conga",3,"drums,instrument,percussion"],["Tap Snare",3,""],["Techno",5,"loops,music,electronic"],["Techno2",5,"loops,music,electronic"],["Telephone Ring",4,"effects,home"],["Telephone Ring2",4,"effects,home"],["Teleport",2,"effects,electronic,games"],["Teleport2",2,"effects,electronic,games"],["Teleport3",2,"effects,electronic,games"],["Tennis Hit",7,"sports,effects"],["Thunder Storm",6,"weather,rain,ambience"],["Tom Drum",3,"percussion,drums,music"],["Toy Honk",1,"wacky,effects,transportation"],["Toy Zing",6,"effects"],["Traffic",1,"effects,transportation,ambience"],["Train Whistle",1,"effects,transportation"],["Trap Beat",5,"loops,music,electronic"],["Triumph",5,"loops,music,dramatic"],["Tropical Birds",0,"animals,background,ambience"],["Trumpet1",5,"notes,music,instruments"],["Trumpet2",5,"notes,music,instruments"],["Video Game 1",5,"loops,music,8bit"],["Video Game 2",5,"loops,music,games"],["Wah Beatbox",3,""],["Wand",6,"effects,fantasy"],["Water Drop",6,"effects"],["Whinny",0,"animals,horse"],["Whistle Thump",7,"wacky,effects,cartoon"],["Whiz",6,"wacky,effects,cartoon"],["Whoop",2,"effects,electronic,space"],["Win",6,"effects,electronic,games"],["Wobble",6,"wacky,effects,cartoon"],["Wolf Howl",0,""],["Wood Tap",6,"effects"],["Wub Beatbox",3,""],["Xylo1",5,"music,loops"],["Xylo2",5,"music,loops"],["Xylo3",5,"music,loops"],["Xylo4",5,"music,loops"],["Ya",5,"voice,hiphop"],["Zip",6,"wacky,human"],["Zoop",2,"effects,electronic,space"]];

  const SCRATCH_SOUNDS = RAW_SOUNDS.map((r) => ({
    name: r[0],
    profile: SYNTH_PROFILES[r[1]] || 'effect',
    tags: r[2] ? r[2].split(',') : []
  }));

  const SOUND_NAME_SET = new Set();
  const SOUND_PROFILE_MAP = Object.create(null);
  const SOUND_PROFILE_LOWER = Object.create(null);

  for (let i = 0; i < SCRATCH_SOUNDS.length; i++) {
    const s = SCRATCH_SOUNDS[i];
    SOUND_NAME_SET.add(s.name);
    SOUND_PROFILE_MAP[s.name] = s.profile;
    SOUND_PROFILE_LOWER[s.name.toLowerCase()] = s.profile;
  }

  function isOfficialScratchSound(name) {
    return typeof name === 'string' && SOUND_NAME_SET.has(name);
  }

  function getSoundSynthProfile(name) {
    if (typeof name !== 'string' || !name) return 'effect';
    if (SOUND_PROFILE_MAP[name]) return SOUND_PROFILE_MAP[name];
    const low = name.toLowerCase();
    if (SOUND_PROFILE_LOWER[low]) return SOUND_PROFILE_LOWER[low];
    if (/(meow|bark|dog|cat|bird|duck|owl|cow|moo|horse|frog|lion|roar|chirp|quack|cricket|animal)/.test(low)) return 'animal';
    if (/(alien|space|laser|robot|teleport|beam|ufo|warp|zapper|computer|sci)/.test(low)) return 'space';
    if (/(car|horn|engine|motor|train|plane|truck|siren|skid|vroom|honk|vehicle)/.test(low)) return 'vehicle';
    if (/(whistle|cheer|referee|goal|basketball|tennis|crowd|sport|bounce)/.test(low)) return 'sport';
    if (/(alarm|alert|bell|buzzer|ring|chime|gong|warning|beep|timer|clock|ping)/.test(low)) return 'alarm';
    if (/(drum|snare|cymbal|hihat|clap|bongo|conga|tom|beat|kick|percussion)/.test(low)) return 'percussion';
    if (/(piano|guitar|bass|sax|trumpet|trombone|flute|violin|chord|note|music|ukulele|synth)/.test(low)) return 'note';
    return 'effect';
  }

  const WAV_CACHE = Object.create(null);

  /**
   * Generates a deterministic, valid RIFF/WAVE PCM mono 16-bit 22050 Hz audio asset (<20 KB)
   * tailored to the requested synth profile so exported .sb3 archives open and play cleanly in Scratch 3.0.
   */
  function generateProceduralWav(profile) {
    const key = SYNTH_PROFILES.includes(profile) ? profile : 'effect';
    if (WAV_CACHE[key]) {
      return new Uint8Array(WAV_CACHE[key]);
    }

    const sampleRate = 22050;
    const durations = {
      animal: 0.32,
      vehicle: 0.35,
      space: 0.36,
      percussion: 0.25,
      alarm: 0.34,
      note: 0.35,
      effect: 0.28,
      sport: 0.30
    };
    const durationSec = durations[key] || 0.28;
    const numSamples = Math.floor(sampleRate * durationSec);
    const buf = new Uint8Array(44 + numSamples * 2);
    const view = new DataView(buf.buffer);

    function writeStr(offset, str) {
      for (let i = 0; i < str.length; i++) buf[offset + i] = str.charCodeAt(i);
    }

    writeStr(0, 'RIFF');
    view.setUint32(4, 36 + numSamples * 2, true);
    writeStr(8, 'WAVE');
    writeStr(12, 'fmt ');
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true); // PCM
    view.setUint16(22, 1, true); // Mono
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, sampleRate * 2, true);
    view.setUint16(32, 2, true);
    view.setUint16(34, 16, true);
    writeStr(36, 'data');
    view.setUint32(40, numSamples * 2, true);

    // Deterministic LCG PRNG for noise-based profiles
    let seed = 0x12345678;
    for (let i = 0; i < key.length; i++) {
      seed = (Math.imul(seed, 31) + key.charCodeAt(i)) >>> 0;
    }
    function nextNoise() {
      seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
      return (seed / 0xffffffff) * 2 - 1;
    }

    let phase = 0;
    let phase2 = 0;
    const twoPi = 2 * Math.PI;

    for (let i = 0; i < numSamples; i++) {
      const t = i / sampleRate;
      const u = i / numSamples;
      const attack = Math.min(1, i / (sampleRate * 0.012));
      const release = Math.min(1, (numSamples - i) / (sampleRate * 0.035));
      let sample = 0;

      if (key === 'animal') {
        const freq = 420 + 280 * Math.sin(Math.PI * Math.pow(u, 0.75)) - 120 * u;
        phase += (twoPi * freq) / sampleRate;
        const env = attack * release * (0.85 + 0.15 * Math.sin(twoPi * 6 * t));
        sample = (0.65 * Math.sin(phase) + 0.28 * Math.sin(2 * phase) + 0.12 * Math.sin(3 * phase)) * 0.36 * env;
      } else if (key === 'vehicle') {
        phase += (twoPi * 340) / sampleRate;
        phase2 += (twoPi * 428) / sampleRate;
        const saw1 = 2 * ((phase / twoPi) % 1) - 1;
        const saw2 = 2 * ((phase2 / twoPi) % 1) - 1;
        const env = attack * release;
        sample = (0.45 * Math.sin(phase) + 0.2 * saw1 + 0.35 * Math.sin(phase2) + 0.15 * saw2) * 0.32 * env;
      } else if (key === 'space') {
        const freq = 1040 * Math.pow(0.22, u) + 45 * Math.sin(twoPi * 18 * t);
        phase += (twoPi * Math.max(90, freq)) / sampleRate;
        const env = attack * Math.pow(1 - u, 0.55);
        sample = (0.7 * Math.sin(phase) + 0.3 * Math.sin(2.5 * phase)) * 0.36 * env;
      } else if (key === 'percussion') {
        const freq = 190 * Math.pow(0.28, Math.min(1, u * 2.2));
        phase += (twoPi * freq) / sampleRate;
        const bodyEnv = Math.exp(-u * 6.5);
        const noiseEnv = Math.exp(-u * 14);
        sample = (0.75 * Math.sin(phase) * bodyEnv + 0.35 * nextNoise() * noiseEnv) * 0.42;
      } else if (key === 'alarm') {
        const pulse = (u < 0.44 || u > 0.54) ? 1 : 0;
        const freq = u < 0.5 ? 880 : 1174.66;
        phase += (twoPi * freq) / sampleRate;
        const sq = Math.sin(phase) >= 0 ? 1 : -1;
        const env = pulse * attack * release;
        sample = (0.65 * Math.sin(phase) + 0.25 * sq) * 0.32 * env;
      } else if (key === 'note') {
        phase += (twoPi * 523.25) / sampleRate;
        const env = attack * Math.exp(-u * 3.8) * release;
        sample = (0.68 * Math.sin(phase) + 0.24 * Math.sin(2 * phase) + 0.1 * Math.sin(3 * phase)) * 0.38 * env;
      } else if (key === 'sport') {
        const freq = 2350 + 180 * Math.sin(twoPi * 32 * t);
        phase += (twoPi * freq) / sampleRate;
        const env = attack * release * (0.8 + 0.2 * Math.sin(twoPi * 28 * t));
        sample = (0.85 * Math.sin(phase) + 0.12 * nextNoise()) * 0.30 * env;
      } else {
        const freq = 440 + 480 * Math.sin(Math.PI * Math.pow(u, 0.8));
        phase += (twoPi * freq) / sampleRate;
        const env = attack * Math.pow(1 - u, 0.65) * release;
        sample = (0.78 * Math.sin(phase) + 0.22 * Math.sin(2 * phase)) * 0.36 * env;
      }

      view.setInt16(44 + i * 2, Math.max(-32768, Math.min(32767, Math.floor(sample * 32767))), true);
    }

    WAV_CACHE[key] = buf;
    return new Uint8Array(buf);
  }

  const api = {
    SCRATCH_SOUNDS,
    SYNTH_PROFILES,
    isOfficialScratchSound,
    getSoundSynthProfile,
    generateProceduralWav
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  } else {
    global.SCRATCH_SOUNDS = SCRATCH_SOUNDS;
    global.isOfficialScratchSound = isOfficialScratchSound;
    global.getSoundSynthProfile = getSoundSynthProfile;
    global.generateProceduralWav = generateProceduralWav;
    global.ScratchSounds = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);

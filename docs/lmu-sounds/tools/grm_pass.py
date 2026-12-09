import sys
sys.path.insert(0, r"C:\tmp\__DEV__\_LMU_V3 - Copie\docs\lmu-sounds\tools")
import transcribe_vosk as T
import os
RD = r"C:\tmp\__DEV__\_LMU_V3 - Copie\docs\lmu-sounds\tools\out\RaceDirector"
model = T.v.vosk_model_new(T.MODEL.encode())
tests = [
 ("0_car.WAV", ["car","car number","number"]),
 ("0_GTE.WAV", ["gt e","g t e","gte"]),
 ("0_LMGT3.WAV", ["lm gt3","lm gt three","gt3"]),
 ("0_LMP2.WAV", ["lmp two","lmp 2","lmp"]),
 ("0_LMP3.WAV", ["lmp three","lmp 3","lmp"]),
 ("8_grid_racestart.WAV", ["all cars to your grid positions for the race start please","all cars","grid positions","race start","please"]),
 ("34_headlights.WAV", ["headlights on","turn on your headlights","headlights"]),
 ("1_track_wet_2.WAV", ["the track is now wet","track is now wet","the track is wet"]),
 ("31_last_lap.WAV", ["the leader has entered the last lap","leader has entered the last lap"]),
 ("32_checkered_flag.WAV", ["checkered flag the race has now been completed return safely to the pit lane","checkered flag"]),
 ("36_pitlane_closed_formation_lap.WAV", ["the pit lane is closed during the formation lap"]),
]
for f, grm in tests:
    p = os.path.join(RD, f)
    r = T.transcribe(model, p, None)  # free again for reference
    g = T.transcribe(model, p, grm)
    print(f"{f:38} free='{r.get('text')}' grm='{g.get('text')}'")
T.v.vosk_model_free(model)

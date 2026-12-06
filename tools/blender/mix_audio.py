# Хоёр бичлэгийг дунд нь чимээгүй завсартай нэг mp3 болгоно (Blender-ийн FFmpeg) — «Тан, Сүн улс» хичээлд.
#   "C:/Program Files/Blender Foundation/Blender 5.3/blender.exe" -b --factory-startup -P tools/blender/mix_audio.py -- lessons/tang/tang.mp3 song.mp3 lessons/tangsong/tangsong.mp3 178.2
#   (178.2 = хоёр дахь бичлэг эхлэх секунд; 1-р бичлэг 174.7 сек + 3.5 сек завсар — тэр хооронд газрын зураг солигдоно)
import bpy, sys, os
a = sys.argv[sys.argv.index("--") + 1:]
tang, song, out, start = os.path.abspath(a[0]), os.path.abspath(a[1]), os.path.abspath(a[2]), float(a[3])
sc = bpy.context.scene
sc.render.fps = 100; sc.render.fps_base = 1.0
sc.sequence_editor_create()
seqs = sc.sequence_editor.strips if hasattr(sc.sequence_editor, "strips") else sc.sequence_editor.sequences
s1 = seqs.new_sound("tang", tang, channel=1, frame_start=0)
s2 = seqs.new_sound("song", song, channel=2, frame_start=int(round(start * 100)))
for s_ in (s1, s2): s_.volume = 1.36   # холих үед буурсан түвшинг (0.32 -> 0.44) буцаана
sc.frame_start = 0
sc.frame_end = int(s2.frame_final_end) + 20
ff = sc.render.ffmpeg
ff.audio_channels = "MONO"; ff.audio_mixrate = 44100
print("tang frames", s1.frame_final_start, s1.frame_final_end, "song frames", s2.frame_final_start, s2.frame_final_end)
bpy.ops.sound.mixdown(filepath=out, container="MP3", codec="MP3", format="S16", bitrate=80, split_channels=False)
print("mix ok", out, os.path.getsize(out))

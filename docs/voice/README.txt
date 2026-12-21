FOREST SCHOOL EXPRESS voice assets - renamed
================================================
MP3 files: 98
Expected semantic voice lines: 99
Missing audio: 1

Naming:
  NN_character_normal_XX.mp3
  NN_character_prelaunch.mp3
  NN_character_newyear.mp3

Notes:
- MP3 audio bytes are unchanged. Only filenames were changed.
- Fish Audio tuning tags / long Japanese source text are removed from asset filenames.
- The display dialogue and TTS filename text are intentionally allowed to differ.
- voice_filename_mapping.csv maps old filenames to new filenames.
- voice_schedule_usage.csv maps each voice asset to train/ship schedule usages.
- voice_manifest.json is ready to use as an implementation reference.
- missing_audio.csv lists required dialogue for which no MP3 was found.

Detected app-side text issue (NOT modified here):
- Ship H-san 21:00-22:00 currently contains "散散歩から戻りました..." while Train has "散歩から戻りました...".
  One normal H-san audio asset is mapped semantically to both.


=== FINAL COMPLETION UPDATE ===
Audio files: 99
Missing audio: 0
Added final Rin line as voice/01_rin_normal_08.mp3

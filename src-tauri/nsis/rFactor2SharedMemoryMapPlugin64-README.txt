rFactor 2 Internals Shared Memory Plugin
========================================

(Copie du README officiel, exigee par la licence de redistribution du plugin :
https://github.com/TheIronWolfModding/rF2SharedMemoryMapPlugin)

This plugin mirrors exposed rFactor 2 internal state into shared memory buffers.
Essentially, this is direct memcpy of rFactor 2 internals (except for extended
stuff implemented to workaround API limitations/bugs). Plugin also allows some
level of input back into the rFactor 2 API.

Reading and writing shared memory allows creating external tools running outside
of rFactor 2 and written in languages other than C++ (C# sample is included). It
also allows keeping CPU time impact in rFactor 2 plugin threads to the minimum.

This plugin is carefully implemented with an intent of becoming a shared
component for reading rF2 internals. For read operations, it can handle any
number of clients without slowing down rF2 plugin thread. A lot of work was done
to ensure it is as efficient and reliable as possible.

Authors:
  Vytautas Leonavicius
With contributions by:
  Morten Roslev, Tony Whitley

Based on rF2 Internals Plugin sample #8 by ISI/S397.

Output refresh rates:
  Telemetry 50 FPS, Scoring 5 FPS, Rules 3 FPS, Multi Rules on callback,
  ForceFeedback 400 FPS, Graphics 400 FPS, Pit Info 100 FPS, Weather 1 FPS,
  Extended 5 FPS and on tracked callback.

UnsubscribedBuffersMask (CustomPluginVariables.json):
  Telemetry = 1, Scoring = 2, Rules = 4, MultiRules = 8, ForceFeedback = 16,
  Graphics = 32, PitInfo = 64, Weather = 128, All = 255.
  Extended cannot be unsubscribed.

EnableDirectMemoryAccess:
  Off by default. When on, the plugin exposes the message centre messages, the
  global status message and the pit lane speed values through the Extended
  buffer (reads game memory directly).

Limitations:
  Negative mID not supported; max(mID)-min(mID) cannot exceed 512; max mapped
  vehicles 128; telemetry delta time assumed <= 2 ms.

Distribution and reuse:
  You are allowed to include this .dll with your distribution, as long as it is:
  * Free
  * This Readme is included

Known clients: Crew Chief, SimHub, rFactor 2 Log Analyzer, Sim Racing Studio,
Second Monitor, Realistic Gearshift.

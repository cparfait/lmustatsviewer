$ErrorActionPreference='Stop'
$tools='C:\tmp\__DEV__\_LMU_V3 - Copie\docs\lmu-sounds\tools'
Add-Type -Path (Join-Path $tools 'mas_crack.cs')
[void][MasCrack]::Run2(
 'D:\SteamLibrary\steamapps\common\Le Mans Ultimate\Core\RaceDirector\RaceDirector.mas',
 (Join-Path $tools 'dl\rfactor2.bms'),
 (Join-Path $tools 'out\RaceDirector.mas.headerdec.bin'),
 (Join-Path $tools 'out\RaceDirector'))
